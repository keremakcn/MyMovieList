/* Shared interactions: the server owns library state; DOM state is disposable. */
(() => {
    'use strict';
    const {t} = window.MovieListI18n;
    // A missing/offline portrait leaves the local noir silhouette and name visible.
    function hideBrokenInitialImages() {
        document.querySelectorAll('img[data-person-portrait]').forEach(img => {
            if (img.complete && !img.naturalWidth) img.hidden = true;
        });
        document.querySelectorAll('.detail-backdrop img').forEach(img => {
            if (img.complete && !img.naturalWidth) img.closest('.detail-backdrop').hidden = true;
        });
    }
    hideBrokenInitialImages();
    const libraryScope = document.querySelector('meta[name="library-scope"]').content;
    window.MovieListHTTP = Object.freeze({
        fetch(url, options = {}) {
            const headers = new Headers(options.headers || {});
            headers.set('X-Library-Scope', libraryScope);
            return window.fetch(url, {...options, headers});
        }
    });
    const getCsrf = () => document.querySelector('meta[name="csrf-token"]')?.content || '';
    const invalidatePrefetch = () => document.dispatchEvent(new CustomEvent('mml-invalidate-prefetch'));
    const pendingMovies = new Set();
    const pendingForms = new WeakSet();
    const region = document.getElementById('toast-region');
    let lastUndo = null;
    let libraryVersion = 0;
    let libraryController;

    function foldTitle(value) {
        return (value || '').normalize('NFKD').toLowerCase()
            .replace(/ı/g, 'i').replace(/ß/g, 'ss').replace(/\p{M}/gu, '');
    }

    async function post(url, data) {
        const response = await window.MovieListHTTP.fetch(url, {
            method: 'POST',
            body: data,
            headers: {
                'Accept': 'application/json',
                'X-CSRF-Token': getCsrf()
            }
        });
        const result = await response.json().catch(() => ({
            error: t('Something went wrong. Please try again.')
        }));
        if (!response.ok) throw new Error(result.error || t('Something went wrong. Please try again.'));
        invalidatePrefetch();
        return result;
    }

    function toast(message, action, actionLabel = t('Undo'), persistent = false) {
        const box = document.createElement('div');
        box.className = 'toast';
        const text = document.createElement('span');
        text.textContent = message;
        box.append(text);
        if (action) {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = actionLabel;
            button.addEventListener('click', async () => {
                button.disabled = true;
                try {
                    await action();
                    dismiss();
                } catch (error) {
                    button.disabled = false;
                    toast(error.message, null, '', true);
                }
            });
            box.append(button);
            if (actionLabel === t('Undo')) lastUndo = button;
        }
        const close = document.createElement('button');
        close.type = 'button';
        close.textContent = '×';
        close.setAttribute('aria-label', t('Dismiss notification'));
        close.addEventListener('click', dismiss);
        box.append(close);

        if (!persistent) {
            const timerBar = document.createElement('i');
            timerBar.className = 'toast-timer-bar';
            timerBar.setAttribute('aria-hidden', 'true');
            box.append(timerBar);
        }

        region.append(box);
        let timer;
        let remaining = 10000;
        let startedAt = Date.now();

        function dismiss() {
            if (box.contains(lastUndo)) lastUndo = null;
            clearTimeout(timer);
            box.remove();
        }

        function pauseTimer() {
            if (persistent) return;
            clearTimeout(timer);
            remaining = Math.max(1200, remaining - (Date.now() - startedAt));
        }

        function startTimer() {
            if (!persistent) {
                startedAt = Date.now();
                timer = setTimeout(dismiss, remaining);
            }
        }
        box.addEventListener('mouseenter', pauseTimer);
        box.addEventListener('mouseleave', startTimer);
        box.addEventListener('focusin', pauseTimer);
        box.addEventListener('focusout', startTimer);
        startTimer();
        return box;
    }
    region.addEventListener('click', event => event.target.closest('[data-dismiss]')?.closest('.toast')?.remove());

    function syncElementInPlace(current, fresh) {
        if (!current || !fresh) return false;
        const curLinks = [...current.querySelectorAll('a')];
        const freshLinks = [...fresh.querySelectorAll('a')];
        if (curLinks.length !== freshLinks.length) return false;
        curLinks.forEach((cur, idx) => {
            const nxt = freshLinks[idx];
            if (cur.getAttribute('href') !== nxt.getAttribute('href')) {
                cur.setAttribute('href', nxt.getAttribute('href') || '');
            }
            cur.className = nxt.className;
            if (nxt.hasAttribute('aria-current')) cur.setAttribute('aria-current', nxt.getAttribute('aria-current'));
            else cur.removeAttribute('aria-current');
        });
        return true;
    }

    function syncStatsGridInPlace(freshStats) {
        const curStats = document.querySelector('.stats-grid');
        if (!curStats || !freshStats) return;
        const curCards = [...curStats.querySelectorAll('.stat-card')];
        const freshCards = [...freshStats.querySelectorAll('.stat-card')];
        if (curCards.length !== freshCards.length) {
            curStats.replaceWith(freshStats);
            return;
        }
        curCards.forEach((cur, idx) => {
            const nxt = freshCards[idx];
            if (cur.getAttribute('href') !== nxt.getAttribute('href')) {
                cur.setAttribute('href', nxt.getAttribute('href') || '');
            }
            cur.className = nxt.className;
            const curVal = cur.querySelector('.stat-value');
            const nxtVal = nxt.querySelector('.stat-value');
            if (curVal && nxtVal && curVal.textContent !== nxtVal.textContent) {
                curVal.textContent = nxtVal.textContent;
            }
            const curProg = cur.querySelector('progress');
            const nxtProg = nxt.querySelector('progress');
            if (curProg && nxtProg) {
                curProg.value = nxtProg.value;
                curProg.max = nxtProg.max;
            }
        });
    }

    async function refreshLibrary(url = location.href, replace = true) {
        if (!document.getElementById('library-results')) return;
        const version = ++libraryVersion;
        libraryController?.abort();
        libraryController = new AbortController();
        const response = await window.MovieListHTTP.fetch(url, {
            signal: libraryController.signal
        });
        if (!response.ok) throw new Error(t('Could not refresh your library. Please try again.'));
        const html = new DOMParser().parseFromString(await response.text(), 'text/html');
        if (version !== libraryVersion) return false;
        if (replace) {
            const fresh = html.getElementById('library-results');
            if (!fresh) throw new Error(t('Could not refresh your library. Please try again.'));
            const current = document.getElementById('library-results');
            const curList = current?.querySelector('#movie-list');
            const freshList = fresh.querySelector('#movie-list');
            const curShelfBar = current?.querySelector('.custom-shelf-bar');
            const freshShelfBar = fresh.querySelector('.custom-shelf-bar');
            const sameChrome = Boolean(curList && freshList && Boolean(curShelfBar) === Boolean(freshShelfBar));
            if (sameChrome) {
                const curH2 = current.querySelector('.section-heading h2');
                const freshH2 = fresh.querySelector('.section-heading h2');
                if (curH2 && freshH2) curH2.textContent = freshH2.textContent;
                const curCount = current.querySelector('.section-heading-meta > span');
                const freshCount = fresh.querySelector('.section-heading-meta > span');
                if (curCount && freshCount) curCount.textContent = freshCount.textContent;
                if (curShelfBar && freshShelfBar) {
                    const curPills = [...curShelfBar.querySelectorAll('a.custom-shelf-pill')];
                    const freshPills = [...freshShelfBar.querySelectorAll('a.custom-shelf-pill')];
                    if (curPills.length === freshPills.length && Boolean(curShelfBar.querySelector('.custom-shelf-add')) === Boolean(freshShelfBar.querySelector('.custom-shelf-add'))) {
                        curPills.forEach((cur, idx) => {
                            const nxt = freshPills[idx];
                            cur.setAttribute('href', nxt.getAttribute('href') || '');
                            cur.className = nxt.className;
                            if (nxt.hasAttribute('aria-current')) cur.setAttribute('aria-current', nxt.getAttribute('aria-current'));
                            else cur.removeAttribute('aria-current');
                            const cSmall = cur.querySelector('small');
                            const nSmall = nxt.querySelector('small');
                            if (cSmall && nSmall) cSmall.textContent = nSmall.textContent;
                        });
                    } else {
                        curShelfBar.replaceWith(freshShelfBar);
                    }
                }
                const curData = current.querySelector('#custom-shelves-data');
                const freshData = fresh.querySelector('#custom-shelves-data');
                if (curData && freshData) curData.textContent = freshData.textContent;
                curList.replaceWith(freshList);
                const curPag = current.querySelector('.pagination');
                const freshPag = fresh.querySelector('.pagination');
                if (curPag && freshPag) curPag.replaceWith(freshPag);
                else if (curPag && !freshPag) curPag.remove();
                else if (!curPag && freshPag) current.appendChild(freshPag);
            } else {
                current.replaceWith(fresh);
            }
        }
        const freshStats = html.querySelector('.stats-grid');
        if (freshStats) syncStatsGridInPlace(freshStats);
        const freshGroup = html.querySelector('.filter-group');
        const curGroup = document.querySelector('.filter-group');
        if (freshGroup && curGroup) {
            if (!syncElementInPlace(curGroup, freshGroup)) {
                curGroup.replaceWith(freshGroup);
            }
        }
        const status = document.getElementById('library-update-status');
        if (status) status.textContent = html.querySelector('.section-heading-meta > span, .section-heading > span')?.textContent || t('Library updated.');
        applyLibraryView();
        const activeList = document.getElementById('movie-list');
        if (activeList && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            activeList.classList.remove('is-library-entering');
            void activeList.offsetWidth;
            activeList.classList.add('is-library-entering');
            activeList.addEventListener('animationend', () => activeList.classList.remove('is-library-entering'), {once: true});
        }
        window.MovieListCinema?.refreshSlidingPill?.();
        hydrateMetadata();
        return true;
    }

    let metadataEpoch = 0;
    const VALID_VIEWS = new Set(['shelf', 'posters', 'cards']);
    let shelfResizeObserver = null;
    let observedShelfList = null;
    let shelfLayoutRaf = 0;

    function unwrapDesktopShelfRows(list) {
        if (!list) return;
        list.querySelectorAll('[data-shelf-clone="1"]').forEach(el => el.remove());
        const containers = [...list.querySelectorAll(':scope > .shelf-row, :scope > .shelf-tier')];
        if (!containers.length) return;
        const cards = [...list.querySelectorAll('.movie-card')];
        cards.sort((a, b) => Number(a.dataset.origIndex || 0) - Number(b.dataset.origIndex || 0));
        const extras = [...list.children].filter(
            ch => !ch.classList.contains('shelf-row') && !ch.classList.contains('shelf-tier') && !ch.classList.contains('movie-card')
        );
        const frag = document.createDocumentFragment();
        for (const card of cards) frag.appendChild(card);
        for (const extra of extras) frag.appendChild(extra);
        list.replaceChildren(frag);
    }

    function readCustomShelves(root = document) {
        const el = root.querySelector('#custom-shelves-data, [data-mml-parked-id="custom-shelves-data"]');
        if (!el) return [];
        try {
            const parsed = JSON.parse(el.textContent || '[]');
            return Array.isArray(parsed) ? parsed : [];
        } catch (_) {
            return [];
        }
    }

    function buildShelfRows(cards, perRow) {
        const frag = document.createDocumentFragment();
        for (let i = 0; i < cards.length; i += perRow) {
            const row = document.createElement('div');
            row.className = 'shelf-row';
            const end = Math.min(i + perRow, cards.length);
            const sliceLen = end - i;
            if (sliceLen === perRow && sliceLen >= 4) {
                row.classList.add('is-full-row');
            }
            for (let j = i; j < end; j++) {
                row.appendChild(cards[j]);
            }
            frag.appendChild(row);
        }
        return frag;
    }

    function currentViewportWidthKey() {
        return `${window.innerWidth}|${document.body.classList.contains('sidebar-collapsed') ? '1' : '0'}`;
    }

    function attachShelfResizeObserver(list) {
        if (typeof ResizeObserver !== 'undefined' && observedShelfList !== list) {
            shelfResizeObserver?.disconnect();
            observedShelfList = list;
            shelfResizeObserver = new ResizeObserver(() => {
                if (shelfLayoutRaf) cancelAnimationFrame(shelfLayoutRaf);
                shelfLayoutRaf = requestAnimationFrame(() => {
                    shelfLayoutRaf = 0;
                    if (observedShelfList?.isConnected && observedShelfList.classList.contains('view-shelf')) {
                        layoutDesktopShelfRows(observedShelfList);
                    }
                });
            });
            shelfResizeObserver.observe(list);
        }
    }

    function layoutDesktopShelfRows(list, root = document, {observe = true, allowCachedWidth = false} = {}) {
        if (!list) return;
        if (!list.classList.contains('view-shelf')) {
            unwrapDesktopShelfRows(list);
            return;
        }
        const vpKey = currentViewportWidthKey();
        if (
            allowCachedWidth
            && list.dataset.shelfLayoutSig
            && list.dataset.shelfViewportKey === vpKey
            && list.querySelector(':scope > .shelf-row, :scope > .shelf-tier')
        ) {
            if (observe) attachShelfResizeObserver(list);
            return;
        }
        const cards = [...list.querySelectorAll('.movie-card')].filter(c => c.dataset.shelfClone !== '1');
        if (!cards.length) return;
        cards.forEach((card, idx) => {
            if (!card.dataset.origIndex) card.dataset.origIndex = String(idx);
        });
        cards.sort((a, b) => Number(a.dataset.origIndex || 0) - Number(b.dataset.origIndex || 0));

        const visible = cards.filter(c => !c.hidden);
        const hidden = cards.filter(c => c.hidden);
        const styles = getComputedStyle(list);
        const padX = (parseFloat(styles.paddingLeft) || 0) + (parseFloat(styles.paddingRight) || 0);
        const available = Math.max(260, (list.clientWidth || window.innerWidth) - padX - 4);
        const narrow = window.innerWidth <= 680;
        const collapsed = narrow ? 52 : 64;
        const gap = narrow ? 6 : 8;
        const perRow = Math.max(1, Math.floor((available + gap) / (collapsed + gap)));

        const customShelves = readCustomShelves(root);
        const activeShelf = (list.dataset.activeShelf || '').trim();
        let tiers = [];
        if (!activeShelf && !hidden.length && customShelves.length && visible.length) {
            const byId = new Map(visible.map(c => [Number(c.dataset.movieId), c]));
            const assigned = new Set();
            for (const sh of customShelves) {
                const tierCards = [];
                for (const mid of sh.movie_ids || []) {
                    const numId = Number(mid);
                    const baseCard = byId.get(numId);
                    if (!baseCard) continue;
                    if (!assigned.has(numId)) {
                        assigned.add(numId);
                        tierCards.push(baseCard);
                    } else {
                        const clone = baseCard.cloneNode(true);
                        clone.dataset.shelfClone = '1';
                        tierCards.push(clone);
                    }
                }
                if (tierCards.length) {
                    tiers.push({shelf: sh, cards: tierCards});
                }
            }
            if (tiers.length) {
                const rest = visible.filter(
                    c => !assigned.has(Number(c.dataset.movieId)) && c.dataset.shelfExtra !== '1'
                );
                if (rest.length) {
                    tiers.push({shelf: null, cards: rest});
                }
            }
        }
        const flatVisible = visible.filter(c => c.dataset.shelfExtra !== '1');

        const layoutSig = `${perRow}|${visible.length}|${hidden.length}|${tiers.map(x => `${x.shelf ? x.shelf.id : 'other'}:${x.cards.length}`).join(',')}`;
        if (list.dataset.shelfLayoutSig === layoutSig && list.querySelector(':scope > .shelf-row, :scope > .shelf-tier')) {
            list.dataset.shelfViewportKey = vpKey;
            if (observe) attachShelfResizeObserver(list);
            return;
        }
        list.dataset.shelfLayoutSig = layoutSig;
        list.dataset.shelfViewportKey = vpKey;

        const frag = document.createDocumentFragment();
        if (tiers.length) {
            for (const tier of tiers) {
                const sec = document.createElement('section');
                sec.className = 'shelf-tier';
                const head = document.createElement('header');
                head.className = 'shelf-tier-header';
                const titleWrap = document.createElement('div');
                titleWrap.className = 'shelf-tier-title-wrap';
                const plaque = document.createElement('span');
                plaque.className = 'shelf-tier-plaque';
                plaque.setAttribute('aria-hidden', 'true');
                plaque.textContent = '◈';
                const h3 = document.createElement('h3');
                h3.textContent = tier.shelf ? tier.shelf.name : t('Other films');
                const countBadge = document.createElement('span');
                countBadge.className = 'shelf-tier-count';
                countBadge.textContent = t(tier.cards.length === 1 ? '{count} film' : '{count} films', {count: tier.cards.length});
                titleWrap.append(plaque, h3, countBadge);
                head.append(titleWrap);
                if (tier.shelf) {
                    const editBtn = document.createElement('button');
                    editBtn.type = 'button';
                    editBtn.className = 'shelf-tier-edit';
                    editBtn.dataset.openShelfOrganizer = String(tier.shelf.id);
                    editBtn.textContent = t('Edit shelves');
                    head.append(editBtn);
                }
                sec.append(head, buildShelfRows(tier.cards, perRow));
                frag.appendChild(sec);
            }
        } else {
            frag.appendChild(buildShelfRows(flatVisible, perRow));
        }
        const keptExtras = visible.filter(c => c.dataset.shelfExtra === '1' && !c.isConnected && !frag.contains(c));
        for (const ex of keptExtras) { ex.hidden = false; frag.appendChild(ex); }
        for (const h of hidden) frag.appendChild(h);
        list.replaceChildren(frag);

        if (observe) attachShelfResizeObserver(list);
    }

    function syncViewCookie(view) {
        try {
            document.cookie = `mml_view=${encodeURIComponent(view)}; path=/; SameSite=Lax; max-age=31536000`;
        } catch (_) {}
    }

    function applyLibraryView(mode, root = document, {prewarm = false} = {}) {
        let active = mode;
        if (!active) {
            try { active = localStorage.getItem('mml-library-view') || 'cards'; } catch (_) { active = 'cards'; }
        }
        if (!VALID_VIEWS.has(active)) active = 'cards';
        if (!prewarm) syncViewCookie(active);
        const list = root.querySelector('#movie-list, [data-mml-parked-id="movie-list"]');
        if (list) {
            list.classList.toggle('view-posters', active === 'posters');
            list.classList.toggle('view-shelf', active === 'shelf');
            if (active === 'shelf') {
                layoutDesktopShelfRows(list, root, {observe: !prewarm, allowCachedWidth: !prewarm && !mode});
            } else {
                unwrapDesktopShelfRows(list);
            }
        }
        root.querySelectorAll('[data-library-view]').forEach(btn => {
            btn.setAttribute('aria-pressed', String(btn.dataset.libraryView === active));
        });
    }
    applyLibraryView();

    document.addEventListener('click', event => {
        const viewBtn = event.target.closest('[data-library-view]');
        if (viewBtn) {
            const requested = viewBtn.dataset.libraryView;
            const next = VALID_VIEWS.has(requested) ? requested : 'cards';
            try { localStorage.setItem('mml-library-view', next); } catch (_) {}
            const runSwitch = () => applyLibraryView(next);
            if (document.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                document.startViewTransition(runSwitch);
            } else {
                runSwitch();
            }
            return;
        }

        const shelfPillLink = event.target.closest('.custom-shelf-bar a');
        if (shelfPillLink && document.getElementById('library-results') && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
            event.preventDefault();
            const targetUrl = new URL(shelfPillLink.href, location.origin);
            const shelfParam = targetUrl.searchParams.get('shelf') || '';
            const statusParam = targetUrl.searchParams.get('status') || 'all';
            document.querySelectorAll('.custom-shelf-bar a.custom-shelf-pill').forEach(a => {
                const isTarget = a === shelfPillLink;
                a.classList.toggle('is-active', isTarget);
                if (isTarget) a.setAttribute('aria-current', 'page');
                else a.removeAttribute('aria-current');
            });
            document.querySelectorAll('.filter-group a').forEach(a => {
                const linkStatus = new URL(a.href, location.origin).searchParams.get('status') || 'all';
                const isTarget = linkStatus === statusParam;
                a.classList.toggle('active-filter', isTarget);
                if (isTarget) a.setAttribute('aria-current', 'page');
                else a.removeAttribute('aria-current');
            });
            window.MovieListCinema?.refreshSlidingPill?.();
            const libForm = document.querySelector('[data-library-filter]');
            if (libForm) {
                const statusHidden = libForm.querySelector('input[name="status"]');
                if (statusHidden) statusHidden.value = statusParam;
                let shelfInput = libForm.querySelector('input[name="shelf"]');
                if (shelfParam) {
                    if (!shelfInput) {
                        shelfInput = document.createElement('input');
                        shelfInput.type = 'hidden';
                        shelfInput.name = 'shelf';
                        libForm.prepend(shelfInput);
                    }
                    shelfInput.value = shelfParam;
                } else if (shelfInput) {
                    shelfInput.remove();
                }
            }
            refreshLibrary(targetUrl).then(applied => {
                if (applied) history.pushState(null, '', targetUrl);
            }).catch(err => {
                if (err.name !== 'AbortError') location.assign(targetUrl);
            });
            return;
        }

        const statFilterCard = event.target.closest('.stats-grid a.stat-card');
        if (statFilterCard && document.getElementById('library-results') && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
            const targetUrl = new URL(statFilterCard.href, location.origin);
            if (targetUrl.pathname === '/' && targetUrl.searchParams.has('status')) {
                event.preventDefault();
                const nextStatus = targetUrl.searchParams.get('status') || 'all';
                document.querySelectorAll('.filter-group a').forEach(a => {
                    const linkStatus = new URL(a.href, location.origin).searchParams.get('status') || 'all';
                    const isTarget = linkStatus === nextStatus;
                    a.classList.toggle('active-filter', isTarget);
                    if (isTarget) a.setAttribute('aria-current', 'page');
                    else a.removeAttribute('aria-current');
                });
                window.MovieListCinema?.refreshSlidingPill?.();
                const statusHidden = document.querySelector('[data-library-filter] input[name="status"]');
                if (statusHidden) statusHidden.value = nextStatus;
                document.querySelector('[data-library-filter] input[name="shelf"]')?.remove();
                refreshLibrary(targetUrl).then(applied => {
                    if (applied) history.pushState(null, '', targetUrl);
                }).catch(err => {
                    if (err.name !== 'AbortError') location.assign(targetUrl);
                });
                return;
            }
        }

        const filterLink = event.target.closest('.filter-group a');
        if (filterLink && document.getElementById('library-results') && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
            event.preventDefault();
            const targetUrl = new URL(filterLink.href, location.origin);
            document.querySelectorAll('.filter-group a').forEach(a => {
                const isTarget = a === filterLink;
                a.classList.toggle('active-filter', isTarget);
                if (isTarget) a.setAttribute('aria-current', 'page');
                else a.removeAttribute('aria-current');
            });
            window.MovieListCinema?.refreshSlidingPill?.();
            const statusHidden = document.querySelector('[data-library-filter] input[name="status"]');
            if (statusHidden) statusHidden.value = targetUrl.searchParams.get('status') || 'all';
            document.querySelector('[data-library-filter] input[name="shelf"]')?.remove();
            refreshLibrary(targetUrl).then(applied => {
                if (applied) history.pushState(null, '', targetUrl);
            }).catch(err => {
                if (err.name !== 'AbortError') location.assign(targetUrl);
            });
            return;
        }

        const openShelfBtn = event.target.closest('[data-open-shelf-organizer]');
        if (openShelfBtn) {
            const rawTarget = openShelfBtn.dataset.openShelfOrganizer || '';
            const presetId = rawTarget === 'new' ? null : (Number(rawTarget) || null);
            openShelfOrganizer(presetId).then(() => {
                if (rawTarget === 'new') {
                    const inp = document.getElementById('new-shelf-name');
                    inp?.focus();
                    inp?.select();
                }
            });
            return;
        }

        const closeShelfBtn = event.target.closest('[data-close-shelf-organizer]');
        if (closeShelfBtn) {
            document.getElementById('shelf-organizer-dialog')?.close();
            return;
        }

        const editRateBtn = event.target.closest('[data-edit-rate]');
        if (editRateBtn) {
            const input = document.getElementById('rating');
            if (!input) return;
            const val = editRateBtn.dataset.editRate;
            input.value = val;
            const strip = editRateBtn.closest('[data-edit-rating-strip]');
            strip?.querySelectorAll('[data-edit-rate]').forEach(btn => {
                const selected = val !== '' && btn.dataset.editRate === val;
                btn.classList.toggle('selected', selected);
                btn.setAttribute('aria-pressed', String(selected));
            });
            input.dispatchEvent(new Event('change', {bubbles: true}));
            return;
        }

        const cinemaCard = event.target.closest('.movie-list:not(.view-posters) .movie-card');
        if (
            cinemaCard
            && !event.target.closest('a, button, form, input, select, textarea, label, .shelf-spine-face, .movie-card-quick-dock')
            && !window.getSelection?.().toString()
        ) {
            const detailLink = cinemaCard.querySelector('.movie-card-body h2 a[href]');
            if (detailLink) {
                if (event.metaKey || event.ctrlKey || event.shiftKey) {
                    window.open(detailLink.href, '_blank', 'noopener');
                } else if (event.button === 0) {
                    detailLink.click();
                }
            }
        }
    });

    /* Custom 3D Shelf Organizer Modal (Interactive Bookshelf Placement) */
    const shelfOrg = {
        shelves: [],
        movies: [],
        selectedId: null,
        draftIds: [],
        query: '',
        dirty: false,
        dragMovieId: null,
        justPlacedId: null
    };

    async function postJson(url, payload) {
        const response = await window.MovieListHTTP.fetch(url, {
            method: 'POST',
            body: JSON.stringify(payload || {}),
            headers: {
                'Accept': 'application/json',
                'Content-Type': 'application/json',
                'X-CSRF-Token': getCsrf()
            }
        });
        const result = await response.json().catch(() => ({
            error: t('Something went wrong. Please try again.')
        }));
        if (!response.ok) throw new Error(result.error || t('Something went wrong. Please try again.'));
        invalidatePrefetch();
        return result;
    }

    function placeBookOnShelf(movieId, targetIndex = null) {
        const id = Number(movieId);
        if (!id) return;
        const currentIdx = shelfOrg.draftIds.indexOf(id);
        const next = shelfOrg.draftIds.filter(x => x !== id);
        let insertAt = targetIndex === null ? next.length : targetIndex;
        if (currentIdx !== -1 && targetIndex !== null && currentIdx < targetIndex) {
            insertAt = Math.max(0, insertAt - 1);
        }
        insertAt = Math.max(0, Math.min(insertAt, next.length));
        next.splice(insertAt, 0, id);
        shelfOrg.draftIds = next;
        shelfOrg.dirty = true;
        shelfOrg.justPlacedId = id;
        renderShelfOrganizer();
    }

    function renderShelfOrganizer() {
        const dialog = document.getElementById('shelf-organizer-dialog');
        if (!dialog) return;
        const listEl = dialog.querySelector('[data-shelf-list]');
        const listEmpty = dialog.querySelector('[data-shelf-list-empty]');
        const detailEmpty = dialog.querySelector('[data-shelf-detail-empty]');
        const editorPane = dialog.querySelector('[data-shelf-editor]');
        const renameInput = dialog.querySelector('#edit-shelf-name');
        const selCountEl = dialog.querySelector('[data-shelf-selected-count]');
        const selListEl = dialog.querySelector('[data-shelf-selected-list]');
        const rackEl = dialog.querySelector('[data-bookshelf-rack]');
        const plaqueEl = dialog.querySelector('[data-bookshelf-plaque]');
        const pickerEl = dialog.querySelector('[data-shelf-movie-picker]');

        if (listEmpty) listEmpty.hidden = shelfOrg.shelves.length > 0;
        if (listEl) {
            listEl.replaceChildren(...shelfOrg.shelves.map((sh, idx) => {
                const li = document.createElement('li');
                li.className = 'shelf-org-item' + (sh.id === shelfOrg.selectedId ? ' is-selected' : '');
                li.addEventListener('dragover', event => {
                    if (!shelfOrg.dragMovieId) return;
                    event.preventDefault();
                    li.classList.add('is-drop-target');
                });
                li.addEventListener('dragleave', () => li.classList.remove('is-drop-target'));
                li.addEventListener('drop', async event => {
                    event.preventDefault();
                    li.classList.remove('is-drop-target');
                    const droppedId = Number(event.dataTransfer?.getData('text/plain') || shelfOrg.dragMovieId || 0);
                    shelfOrg.dragMovieId = null;
                    if (!droppedId) return;
                    if (sh.id === shelfOrg.selectedId) {
                        placeBookOnShelf(droppedId);
                        return;
                    }
                    const nextIds = (sh.movie_ids || []).includes(droppedId)
                        ? sh.movie_ids
                        : [...(sh.movie_ids || []), droppedId];
                    try {
                        const res = await postJson(`/shelves/${sh.id}/movies`, {movie_ids: nextIds});
                        shelfOrg.shelves = res.shelves || [];
                        renderShelfOrganizer();
                        toast(t('Shelf saved.'));
                        refreshLibrary();
                    } catch (err) { toast(err.message, null, '', true); }
                });

                const pickBtn = document.createElement('button');
                pickBtn.type = 'button';
                pickBtn.className = 'shelf-org-pick';
                const nameSpan = document.createElement('strong');
                nameSpan.textContent = sh.name;
                const countSmall = document.createElement('small');
                countSmall.textContent = t(sh.count === 1 ? '{count} film' : '{count} films', {count: sh.count});
                pickBtn.append(nameSpan, countSmall);
                pickBtn.addEventListener('click', () => {
                    shelfOrg.selectedId = sh.id;
                    shelfOrg.draftIds = [...(sh.movie_ids || [])];
                    shelfOrg.dirty = false;
                    shelfOrg.justPlacedId = null;
                    renderShelfOrganizer();
                });

                const orderBtns = document.createElement('div');
                orderBtns.className = 'shelf-org-order';
                const upBtn = document.createElement('button');
                upBtn.type = 'button';
                upBtn.textContent = '↑';
                upBtn.disabled = idx === 0;
                upBtn.setAttribute('aria-label', t('Move earlier'));
                upBtn.addEventListener('click', async () => {
                    const ids = shelfOrg.shelves.map(x => x.id);
                    [ids[idx - 1], ids[idx]] = [ids[idx], ids[idx - 1]];
                    try {
                        const res = await postJson('/shelves/reorder', {shelf_ids: ids});
                        shelfOrg.shelves = res.shelves || [];
                        renderShelfOrganizer();
                        refreshLibrary();
                    } catch (err) { toast(err.message, null, '', true); }
                });
                const downBtn = document.createElement('button');
                downBtn.type = 'button';
                downBtn.textContent = '↓';
                downBtn.disabled = idx === shelfOrg.shelves.length - 1;
                downBtn.setAttribute('aria-label', t('Move later'));
                downBtn.addEventListener('click', async () => {
                    const ids = shelfOrg.shelves.map(x => x.id);
                    [ids[idx], ids[idx + 1]] = [ids[idx + 1], ids[idx]];
                    try {
                        const res = await postJson('/shelves/reorder', {shelf_ids: ids});
                        shelfOrg.shelves = res.shelves || [];
                        renderShelfOrganizer();
                        refreshLibrary();
                    } catch (err) { toast(err.message, null, '', true); }
                });
                orderBtns.append(upBtn, downBtn);
                li.append(pickBtn, orderBtns);
                return li;
            }));
        }

        const active = shelfOrg.shelves.find(sh => sh.id === shelfOrg.selectedId) || null;
        if (!active) {
            if (detailEmpty) detailEmpty.hidden = false;
            if (editorPane) editorPane.hidden = true;
            return;
        }
        if (detailEmpty) detailEmpty.hidden = true;
        if (editorPane) editorPane.hidden = false;
        if (renameInput && document.activeElement !== renameInput) {
            renameInput.value = active.name;
        }
        const byId = new Map(shelfOrg.movies.map(m => [m.id, m]));
        const selectedMovies = shelfOrg.draftIds.map(id => byId.get(id)).filter(Boolean);
        if (selCountEl) selCountEl.textContent = t(selectedMovies.length === 1 ? '{count} film' : '{count} films', {count: selectedMovies.length});
        if (plaqueEl) plaqueEl.textContent = `◈ ${active.name}`;

        if (selListEl) {
            if (!selectedMovies.length) {
                const emptySlot = document.createElement('div');
                emptySlot.className = 'bookshelf-empty-slot';
                emptySlot.textContent = t('Drag films from below onto this shelf or click a film to place it like a book.');
                selListEl.replaceChildren(emptySlot);
            } else {
                const clearBookIndicators = () => {
                    selListEl.querySelectorAll('.bookshelf-book').forEach(el => {
                        el.classList.remove('is-drop-before', 'is-drop-after');
                    });
                };
                selListEl.replaceChildren(...selectedMovies.map((m, idx) => {
                    const book = document.createElement('div');
                    book.className = 'bookshelf-book' + (shelfOrg.justPlacedId === m.id ? ' is-just-placed' : '');
                    book.draggable = true;
                    book.dataset.bookId = String(m.id);

                    book.addEventListener('dragstart', event => {
                        shelfOrg.dragMovieId = m.id;
                        book.classList.add('is-dragging');
                        event.dataTransfer?.setData('text/plain', String(m.id));
                        if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
                    });
                    book.addEventListener('dragend', () => {
                        shelfOrg.dragMovieId = null;
                        book.classList.remove('is-dragging');
                        clearBookIndicators();
                        rackEl?.classList.remove('is-drag-over');
                    });
                    book.addEventListener('dragover', event => {
                        event.preventDefault();
                        event.stopPropagation();
                        clearBookIndicators();
                        const rect = book.getBoundingClientRect();
                        const before = event.clientX < rect.left + rect.width / 2;
                        book.classList.toggle('is-drop-before', before);
                        book.classList.toggle('is-drop-after', !before);
                    });
                    book.addEventListener('dragleave', () => {
                        book.classList.remove('is-drop-before', 'is-drop-after');
                    });
                    book.addEventListener('drop', event => {
                        event.preventDefault();
                        event.stopPropagation();
                        const droppedId = Number(event.dataTransfer?.getData('text/plain') || shelfOrg.dragMovieId || 0);
                        const rect = book.getBoundingClientRect();
                        const before = event.clientX < rect.left + rect.width / 2;
                        shelfOrg.dragMovieId = null;
                        clearBookIndicators();
                        rackEl?.classList.remove('is-drag-over');
                        if (!droppedId) return;
                        placeBookOnShelf(droppedId, before ? idx : idx + 1);
                    });

                    if (m.poster_path) {
                        const img = document.createElement('img');
                        img.className = 'bookshelf-book-art';
                        img.src = m.poster_path;
                        img.alt = m.title;
                        img.draggable = false;
                        book.append(img);
                    } else {
                        const ph = document.createElement('span');
                        ph.className = 'bookshelf-book-ph';
                        ph.textContent = '◈';
                        book.append(ph);
                    }

                    const spineEdge = document.createElement('i');
                    spineEdge.className = 'bookshelf-book-edge';
                    spineEdge.setAttribute('aria-hidden', 'true');
                    book.append(spineEdge);

                    const cap = document.createElement('span');
                    cap.className = 'bookshelf-book-title';
                    cap.textContent = m.title;
                    book.append(cap);

                    const ctrls = document.createElement('div');
                    ctrls.className = 'bookshelf-book-actions';
                    const leftBtn = document.createElement('button');
                    leftBtn.type = 'button';
                    leftBtn.textContent = '←';
                    leftBtn.disabled = idx === 0;
                    leftBtn.setAttribute('aria-label', t('Move earlier'));
                    leftBtn.addEventListener('click', event => {
                        event.stopPropagation();
                        [shelfOrg.draftIds[idx - 1], shelfOrg.draftIds[idx]] = [shelfOrg.draftIds[idx], shelfOrg.draftIds[idx - 1]];
                        shelfOrg.dirty = true;
                        shelfOrg.justPlacedId = m.id;
                        renderShelfOrganizer();
                    });
                    const rightBtn = document.createElement('button');
                    rightBtn.type = 'button';
                    rightBtn.textContent = '→';
                    rightBtn.disabled = idx === selectedMovies.length - 1;
                    rightBtn.setAttribute('aria-label', t('Move later'));
                    rightBtn.addEventListener('click', event => {
                        event.stopPropagation();
                        [shelfOrg.draftIds[idx], shelfOrg.draftIds[idx + 1]] = [shelfOrg.draftIds[idx + 1], shelfOrg.draftIds[idx]];
                        shelfOrg.dirty = true;
                        shelfOrg.justPlacedId = m.id;
                        renderShelfOrganizer();
                    });
                    const rmBtn = document.createElement('button');
                    rmBtn.type = 'button';
                    rmBtn.className = 'is-remove';
                    rmBtn.textContent = '×';
                    rmBtn.setAttribute('aria-label', t('Remove from shelf'));
                    rmBtn.addEventListener('click', event => {
                        event.stopPropagation();
                        shelfOrg.draftIds = shelfOrg.draftIds.filter(x => x !== m.id);
                        shelfOrg.dirty = true;
                        shelfOrg.justPlacedId = null;
                        renderShelfOrganizer();
                    });
                    ctrls.append(leftBtn, rightBtn, rmBtn);
                    book.append(ctrls);
                    return book;
                }));
            }
        }
        shelfOrg.justPlacedId = null;

        if (pickerEl) {
            const q = foldTitle(shelfOrg.query.trim());
            const selectedSet = new Set(shelfOrg.draftIds);
            const filtered = shelfOrg.movies.filter(m => !q || foldTitle(m.search_title || m.title).includes(q));
            pickerEl.replaceChildren(...filtered.slice(0, 120).map(m => {
                const picked = selectedSet.has(m.id);
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'shelf-picker-card' + (picked ? ' is-picked' : '');
                btn.draggable = true;
                btn.setAttribute('aria-pressed', String(picked));
                btn.setAttribute('aria-label', picked ? t('Remove from shelf') : t('Add to shelf'));
                btn.addEventListener('dragstart', event => {
                    shelfOrg.dragMovieId = m.id;
                    btn.classList.add('is-dragging');
                    event.dataTransfer?.setData('text/plain', String(m.id));
                    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copyMove';
                });
                btn.addEventListener('dragend', () => {
                    shelfOrg.dragMovieId = null;
                    btn.classList.remove('is-dragging');
                    rackEl?.classList.remove('is-drag-over');
                });
                if (m.poster_path) {
                    const img = document.createElement('img');
                    img.src = m.poster_path;
                    img.alt = '';
                    img.loading = 'lazy';
                    img.draggable = false;
                    btn.append(img);
                } else {
                    const ph = document.createElement('span');
                    ph.className = 'shelf-picker-ph';
                    ph.textContent = '◈';
                    btn.append(ph);
                }
                const info = document.createElement('div');
                const strong = document.createElement('strong');
                strong.textContent = m.title;
                const meta = document.createElement('small');
                meta.textContent = m.year ? String(m.year) : t('Year unknown');
                info.append(strong, meta);
                const mark = document.createElement('i');
                mark.className = 'shelf-picker-mark';
                mark.textContent = picked ? '✓' : '+';
                btn.append(info, mark);
                btn.addEventListener('click', () => {
                    if (selectedSet.has(m.id)) {
                        shelfOrg.draftIds = shelfOrg.draftIds.filter(x => x !== m.id);
                        shelfOrg.dirty = true;
                        shelfOrg.justPlacedId = null;
                        renderShelfOrganizer();
                    } else {
                        placeBookOnShelf(m.id);
                    }
                });
                return btn;
            }));
        }
    }

    async function openShelfOrganizer(presetId = null) {
        const dialog = document.getElementById('shelf-organizer-dialog');
        if (!dialog) return;
        if (!dialog.open) dialog.showModal();
        try {
            const resp = await window.MovieListHTTP.fetch('/api/shelves', {headers: {'Accept': 'application/json'}});
            if (!resp.ok) throw new Error(t('Something went wrong. Please try again.'));
            const data = await resp.json();
            shelfOrg.shelves = data.shelves || [];
            shelfOrg.movies = data.movies || [];
            const wanted = presetId && shelfOrg.shelves.find(s => s.id === presetId)
                ? presetId
                : (shelfOrg.shelves.find(s => s.id === shelfOrg.selectedId)?.id || shelfOrg.shelves[0]?.id || null);
            shelfOrg.selectedId = wanted;
            const active = shelfOrg.shelves.find(s => s.id === wanted);
            shelfOrg.draftIds = active ? [...(active.movie_ids || [])] : [];
            shelfOrg.dirty = false;
            shelfOrg.justPlacedId = null;
            renderShelfOrganizer();
        } catch (err) {
            toast(err.message || t('Something went wrong. Please try again.'), null, '', true);
        }
    }

    function bindShelfOrganizerDialog() {
        const shelfDialogEl = document.getElementById('shelf-organizer-dialog');
        if (!shelfDialogEl || shelfDialogEl.dataset.mmlBound === '1') return;
        shelfDialogEl.dataset.mmlBound = '1';
        shelfDialogEl.addEventListener('click', event => {
            if (event.target === shelfDialogEl) shelfDialogEl.close();
        });
        const rackTarget = shelfDialogEl.querySelector('[data-bookshelf-rack]');
        rackTarget?.addEventListener('dragover', event => {
            event.preventDefault();
            rackTarget.classList.add('is-drag-over');
        });
        rackTarget?.addEventListener('dragleave', event => {
            if (!rackTarget.contains(event.relatedTarget)) {
                rackTarget.classList.remove('is-drag-over');
            }
        });
        rackTarget?.addEventListener('drop', event => {
            event.preventDefault();
            rackTarget.classList.remove('is-drag-over');
            const droppedId = Number(event.dataTransfer?.getData('text/plain') || shelfOrg.dragMovieId || 0);
            shelfOrg.dragMovieId = null;
            if (droppedId) placeBookOnShelf(droppedId);
        });
        const createForm = shelfDialogEl.querySelector('[data-shelf-create-form]');
        createForm?.addEventListener('submit', async event => {
            event.preventDefault();
            const inputEl = createForm.elements.name;
            const name = (inputEl?.value || '').trim();
            if (!name) return;
            try {
                const res = await postJson('/shelves', {name});
                inputEl.value = '';
                shelfOrg.shelves = res.shelves || [];
                shelfOrg.selectedId = res.shelf?.id || shelfOrg.shelves[shelfOrg.shelves.length - 1]?.id || null;
                shelfOrg.draftIds = [...(res.shelf?.movie_ids || [])];
                shelfOrg.dirty = false;
                renderShelfOrganizer();
                toast(t('Shelf created.'));
                refreshLibrary();
            } catch (err) { toast(err.message, null, '', true); }
        });
        const renameForm = shelfDialogEl.querySelector('[data-shelf-rename-form]');
        renameForm?.addEventListener('submit', async event => {
            event.preventDefault();
            if (!shelfOrg.selectedId) return;
            const name = (renameForm.elements.name?.value || '').trim();
            if (!name) return;
            try {
                const res = await postJson(`/shelves/${shelfOrg.selectedId}/rename`, {name});
                shelfOrg.shelves = res.shelves || [];
                renderShelfOrganizer();
                toast(t('Shelf saved.'));
                refreshLibrary();
            } catch (err) { toast(err.message, null, '', true); }
        });
        const deleteBtn = shelfDialogEl.querySelector('[data-shelf-delete]');
        deleteBtn?.addEventListener('click', async () => {
            if (!shelfOrg.selectedId) return;
            try {
                const res = await postJson(`/shelves/${shelfOrg.selectedId}/delete`, {});
                shelfOrg.shelves = res.shelves || [];
                shelfOrg.selectedId = shelfOrg.shelves[0]?.id || null;
                const active = shelfOrg.shelves.find(s => s.id === shelfOrg.selectedId);
                shelfOrg.draftIds = active ? [...(active.movie_ids || [])] : [];
                renderShelfOrganizer();
                toast(t('Shelf deleted.'));
                refreshLibrary();
            } catch (err) { toast(err.message, null, '', true); }
        });
        const searchMoviesInput = shelfDialogEl.querySelector('[data-shelf-movie-search]');
        searchMoviesInput?.addEventListener('input', () => {
            shelfOrg.query = searchMoviesInput.value || '';
            renderShelfOrganizer();
        });
        const saveMoviesBtn = shelfDialogEl.querySelector('[data-shelf-save-movies]');
        saveMoviesBtn?.addEventListener('click', async () => {
            if (!shelfOrg.selectedId) return;
            saveMoviesBtn.disabled = true;
            try {
                const res = await postJson(`/shelves/${shelfOrg.selectedId}/movies`, {movie_ids: shelfOrg.draftIds});
                shelfOrg.shelves = res.shelves || [];
                const active = shelfOrg.shelves.find(s => s.id === shelfOrg.selectedId);
                shelfOrg.draftIds = active ? [...(active.movie_ids || [])] : [];
                shelfOrg.dirty = false;
                renderShelfOrganizer();
                toast(t('Shelf saved.'));
                refreshLibrary();
            } catch (err) {
                toast(err.message, null, '', true);
            } finally {
                saveMoviesBtn.disabled = false;
            }
        });
    }
    bindShelfOrganizerDialog();

    function bindEditRatingInput() {
        const editRatingInput = document.getElementById('rating');
        const editRatingStrip = document.querySelector('[data-edit-rating-strip]');
        if (!editRatingInput || !editRatingStrip || editRatingInput.dataset.mmlBound === '1') return;
        editRatingInput.dataset.mmlBound = '1';
        editRatingInput.addEventListener('input', () => {
            const val = editRatingInput.value.trim();
            editRatingStrip.querySelectorAll('[data-edit-rate]').forEach(btn => {
                const selected = val !== '' && btn.dataset.editRate === val;
                btn.classList.toggle('selected', selected);
                btn.setAttribute('aria-pressed', String(selected));
            });
        });
    }
    bindEditRatingInput();

    let metadataController;
    let metadataTimer;
    function hydrateMetadata() {
        const epoch = ++metadataEpoch;
        metadataController?.abort();
        clearTimeout(metadataTimer);
        let attempts = 0;
        async function update() {
            const cards = [...document.querySelectorAll('.movie-card[data-metadata-pending="1"]')];
            if (!cards.length || attempts++ >= 30) return;
            metadataController = new AbortController();
            const ids = new URLSearchParams();
            cards.slice(0, 36).forEach(card => ids.append('id', card.dataset.movieId));
            try {
                const response = await window.MovieListHTTP.fetch('/api/library/metadata?' + ids, {signal: metadataController.signal});
                if (!response.ok) return;
                const data = await response.json();
                if (epoch !== metadataEpoch || data.language !== document.documentElement.lang) return;
                for (const movie of data.movies) {
                    const card = document.querySelector(`.movie-card[data-movie-id="${movie.id}"]`);
                    if (!card) continue;
                    card.dataset.metadataPending = movie.pending ? '1' : '0';
                    card.dataset.title = movie.search_title;
                    const heading = card.querySelector('h2');
                    if (!heading) continue;
                    heading.title = movie.title;
                    (heading.querySelector('a') || heading).textContent = movie.title;
                    const spineTitle = card.querySelector('.shelf-spine-title');
                    if (spineTitle) spineTitle.textContent = movie.title;
                    const poster = card.querySelector('.movie-card-poster');
                    if (poster) poster.alt = t('Poster for {title}', {title: movie.title});
                    const remove = card.querySelector('[data-delete] button');
                    if (remove) remove.setAttribute('aria-label', t('Remove {title}', {title: movie.title}));
                    const note = card.querySelector('.card-note-link');
                    if (note) note.setAttribute('aria-label', t('View note for {title}', {title: movie.title}));
                    if (movie.backdrop_url) {
                        card.classList.add('has-shelf-backdrop');
                        let backdropImg = card.querySelector('.shelf-card-backdrop-img');
                        if (!backdropImg) {
                            const wrap = document.createElement('div');
                            wrap.className = 'shelf-card-backdrop';
                            wrap.setAttribute('aria-hidden', 'true');
                            backdropImg = document.createElement('img');
                            backdropImg.className = 'shelf-card-backdrop-img';
                            backdropImg.alt = '';
                            backdropImg.loading = 'lazy';
                            backdropImg.decoding = 'async';
                            wrap.appendChild(backdropImg);
                            card.prepend(wrap);
                        }
                        if (backdropImg.src !== movie.backdrop_url) {
                            backdropImg.src = movie.backdrop_url;
                        }
                        backdropImg.classList.remove('is-poster-fallback');
                    }
                }
                if (data.movies.some(movie => movie.pending)) metadataTimer = setTimeout(update, 2000);
            } catch (_) {
                // Background enrichment is optional; saved films remain usable offline.
            }
        }
        metadataTimer = setTimeout(update, 600);
    }
    hydrateMetadata();

    function markAdded(id, result) {
        document.querySelectorAll(`.library-action[data-tmdb-id="${id}"]`).forEach(container => {
            const link = document.createElement('a');
            link.href = result.edit_url;
            if (container.dataset.showcasePill === 'true') {
                link.className = 'public-showcase-saved-pill';
                link.textContent = '✓';
                link.title = t('✓ In your library');
            } else {
                link.className = 'in-library';
                link.textContent = container.dataset.compact === 'true' ? t('✓ In your library') : t('✓ Already in your library — Click to edit');
            }
            link.setAttribute('aria-label', t('Edit {title} — {status}', {title: container.dataset.movieTitle || t('Movie'), status: t(result.status === 'Watched' ? 'Watched' : 'In your library')}));
            const hadFocus = container.contains(document.activeElement);
            container.replaceChildren(link);
            if (hadFocus) link.focus();
        });
        document.querySelectorAll(`form[data-add-movie][data-tmdb-id="${id}"]`).forEach(form => form.remove());
    }

    function adjustLibraryStat(toneClass, delta) {
        const statCard = document.querySelector(`.stats-grid .${toneClass}`);
        if (!statCard) return;
        const valEl = statCard.querySelector('.stat-value');
        const meter = statCard.querySelector('.stat-meter');
        if (valEl) {
            const num = parseInt(valEl.textContent, 10);
            if (Number.isFinite(num)) {
                const next = Math.max(0, num + delta);
                valEl.textContent = String(next);
                if (meter) meter.value = next;
            }
        }
    }

    document.addEventListener('submit', async event => {
        const form = event.target;
        if (!(form instanceof HTMLFormElement)) return;
        if (form.matches('.person-favorite-form')) {
            event.preventDefault();
            if (pendingForms.has(form)) return;
            pendingForms.add(form);
            const button = form.querySelector('button');
            button.disabled = true;
            try {
                const result = await post(form.action, new FormData(form));
                if (String(result.person_id) !== form.dataset.personId || result.role !== form.dataset.personRole || typeof result.favorite !== 'boolean') throw new Error(t('Something went wrong. Please try again.'));
                document.querySelectorAll(`.person-favorite-form[data-person-id="${result.person_id}"][data-person-role="${result.role}"]`).forEach(other => {
                    other.elements.favorite.value = result.favorite ? '0' : '1';
                    const control = other.querySelector('button');
                    control.classList.toggle('selected', result.favorite);
                    control.setAttribute('aria-pressed', String(result.favorite));
                    control.setAttribute('aria-label', result.favorite ? other.dataset.removeLabel : other.dataset.addLabel);
                });
                toast(result.favorite ? form.dataset.added : form.dataset.removed);
                if (document.querySelector('.favorite-people-grid') && !result.favorite) window.location.reload();
            } catch (error) { toast(error.message, null, '', true); }
            finally { button.disabled = false; pendingForms.delete(form); }
            return;
        }
        if (form.matches('[data-quick-rate-form]')) {
            event.preventDefault();
            if (pendingForms.has(form)) return;
            const submitter = event.submitter instanceof HTMLButtonElement ? event.submitter : null;
            if (!submitter) return;
            pendingForms.add(form);
            const data = new FormData(form);
            data.set('value', submitter.value);
            const buttons = [...form.querySelectorAll('button')];
            buttons.forEach(button => button.disabled = true);
            form.setAttribute('aria-busy', 'true');
            try {
                const result = await post(form.action, data);
                const rated = result.rating;
                const readout = document.querySelector('[data-rating-readout]');
                if (readout) readout.textContent = rated ? `★ ${rated}/10` : t('No rating yet');
                const hiddenVaultRating = document.querySelector('[data-vault-rating-sync]');
                if (hiddenVaultRating) hiddenVaultRating.value = rated ? String(rated) : '';
                form.querySelectorAll('button[name="value"]').forEach(btn => {
                    if (btn.classList.contains('rate-clear')) {
                        btn.hidden = !rated;
                    } else {
                        const active = rated !== null && rated !== undefined && String(rated) === btn.value;
                        btn.classList.toggle('selected', active);
                        btn.setAttribute('aria-pressed', String(active));
                    }
                });
                toast(rated ? t('Rating saved.') : t('Rating cleared.'));
            } catch (error) {
                toast(error.message || t('Could not complete the request. Please try again.'), null, '', true);
            } finally {
                pendingForms.delete(form);
                buttons.forEach(button => button.disabled = false);
                form.removeAttribute('aria-busy');
            }
            return;
        }
        if (!form.matches('[data-add-movie], [data-delete], [data-quick-action]')) return;
        event.preventDefault();
        if (pendingForms.has(form)) return;
        const data = new FormData(form);
        const movieId = data.get('movie_id');
        if (movieId && pendingMovies.has(movieId)) return;
        pendingForms.add(form);
        if (movieId) pendingMovies.add(movieId);
        const buttons = [...form.querySelectorAll('button')];
        const restoreFocus = form.contains(document.activeElement);
        const label = buttons[0]?.textContent;
        buttons.forEach(button => button.disabled = true);
        form.setAttribute('aria-busy', 'true');
        if (form.matches('[data-add-movie]')) buttons[0].textContent = t('Adding…');
        try {
            const result = await post(form.action, data);
            if (form.matches('[data-add-movie]')) {
                markAdded(movieId, result);
                document.dispatchEvent(new CustomEvent("library-movie-added", {detail: {tmdbId: movieId, restoreFocus, status: result.status, editUrl: result.edit_url}}));
                toast(result.created ? (result.status === 'Watched' ? t('Added as watched.') : t('Added to Want to Watch.')) : t('✓ In your library.'));
            } else if (form.matches('[data-delete]')) {
                const card = form.closest('.movie-card');
                const detail = document.querySelector('[data-detail-id]');
                let nextCardId;
                if (card) {
                    const next = card.nextElementSibling || card.previousElementSibling;
                    nextCardId = next?.dataset.movieId;
                    card.remove();
                } else if (detail) {
                    detail.hidden = true;
                    const notice = document.createElement('section');
                    notice.className = 'empty-state';
                    notice.id = 'removed-notice';
                    const message = document.createElement('p');
                    message.textContent = t('Movie removed. Use Undo below or restore it from Recently removed.');
                    const link = document.createElement('a');
                    link.className = 'edit-link';
                    link.href = '/?status=trash';
                    link.textContent = t('Recently removed');
                    notice.append(message, link);
                    detail.after(notice);
                }
                const undo = async () => {
                    const restoreData = new FormData();
                    restoreData.set('marker', result.marker);
                    await post(`/restore/${result.id}`, restoreData);
                    if (detail) detail.hidden = false;
                    document.getElementById('removed-notice')?.remove();
                    await refreshLibrary();
                    toast(t('Movie restored — notes, rating and original order preserved.'));
                };
                const notification = toast(t('Movie removed.'), undo);
                if (!card) notification.querySelector('button').focus();
                await refreshLibrary();
                if (card && restoreFocus) {
                    const target = document.querySelector(`[data-movie-id="${nextCardId}"] h2 a`)
                        || document.querySelector('#library-results .section-heading h2');
                    target?.focus();
                }
            } else {
                const favoriteAction = form.action.includes('/favorite/');
                if (document.getElementById('library-results')) {
                    const cardEl = form.closest('.movie-card');
                    const cardId = cardEl?.dataset.movieId;
                    const activeStatus = new URLSearchParams(location.search).get('status') || 'all';
                    const activeSort = document.querySelector('[data-library-filter] [name="sort"]')?.value || '';
                    const mustRefetch = (favoriteAction && activeStatus === 'favorite')
                        || (!favoriteAction && (activeStatus === 'Watched' || activeStatus === 'Watchlist' || activeSort.includes('watch')));

                    if (favoriteAction) {
                        const wasFav = buttons[0]?.getAttribute('aria-pressed') === 'true';
                        const isFav = Boolean(result.favorite);
                        form.elements.value.value = isFav ? '0' : '1';
                        if (buttons[0]) {
                            buttons[0].textContent = isFav ? '♥' : '♡';
                            buttons[0].setAttribute('aria-pressed', String(isFav));
                            buttons[0].setAttribute('aria-label', isFav ? t('Remove from favorites') : t('Add to favorites'));
                        }
                        const heartPill = cardEl?.querySelector('[data-poster-favorite]');
                        if (heartPill) heartPill.hidden = !isFav;
                        const heartIcon = cardEl?.querySelector('.favorite-icon');
                        if (heartIcon) heartIcon.hidden = !isFav;
                        if (!mustRefetch && isFav !== wasFav) {
                            adjustLibraryStat('stat-tone-favorites', isFav ? 1 : -1);
                        }
                    } else {
                        const wasWatched = form.elements.value.value === 'Watchlist';
                        const isWatched = result.status === 'Watched';
                        form.elements.value.value = isWatched ? 'Watchlist' : 'Watched';
                        if (buttons[0]) {
                            buttons[0].textContent = isWatched ? t('Want to watch') : t('Mark watched');
                        }
                        const badge = cardEl?.querySelector('.status-badge');
                        if (badge) {
                            badge.textContent = t(isWatched ? 'Watched' : 'Want to watch');
                            badge.className = `status-badge ${result.status.toLowerCase()}`;
                        }
                        if (!mustRefetch && isWatched !== wasWatched) {
                            adjustLibraryStat('stat-tone-watched', isWatched ? 1 : -1);
                            adjustLibraryStat('stat-tone-watchlist', isWatched ? -1 : 1);
                        }
                    }

                    if (mustRefetch) {
                        const action = favoriteAction ? 'favorite' : 'status';
                        await refreshLibrary();
                        if (restoreFocus) {
                            const target = document.querySelector(`[data-movie-id="${cardId}"] form[action^="/${action}/"] button`)
                                || document.querySelector('#library-results .section-heading h2');
                            target?.focus();
                        }
                    } else if (restoreFocus) {
                        buttons[0]?.focus();
                    }
                } else {
                    if (favoriteAction) {
                        form.elements.value.value = result.favorite ? '0' : '1';
                        buttons[0].textContent = result.favorite ? '♥' : '♡';
                        buttons[0].setAttribute('aria-pressed', String(Boolean(result.favorite)));
                        buttons[0].setAttribute('aria-label', result.favorite ? t('Remove from favorites') : t('Add to favorites'));
                    } else {
                        form.elements.value.value = result.status === 'Watched' ? 'Watchlist' : 'Watched';
                        buttons[0].textContent = result.status === 'Watched' ? t('Want to watch') : t('Mark watched');
                        document.querySelectorAll('.status-badge').forEach(badge => {
                            badge.textContent = t(result.status === 'Watched' ? 'Watched' : 'Want to watch');
                            badge.className = `status-badge ${result.status.toLowerCase()}`;
                        });
                        document.querySelectorAll('[data-watched-date]').forEach(label => {
                            label.hidden = !result.watched_date;
                            label.textContent = result.watched_date ? t('Watched {date}', {date: result.watched_date}) : '';
                        });
                        const dateInput = document.querySelector('input[name="watched_date"]');
                        if (dateInput && dateInput.value === dateInput.defaultValue) {
                            dateInput.value = result.watched_date || '';
                            dateInput.defaultValue = dateInput.value;
                        }
                    }
                }
            }
        } catch (error) {
            if (error.name !== 'AbortError') toast(error.message || t('Could not complete the request. Please try again.'), null, '', true);
        } finally {
            pendingForms.delete(form);
            if (movieId) pendingMovies.delete(movieId);
            buttons.forEach(button => button.disabled = false);
            if (form.matches('[data-add-movie]') && buttons[0]) buttons[0].textContent = label;
            form.removeAttribute('aria-busy');
        }
    });

    function bindLibraryFilterForm() {
        const libraryForm = document.querySelector('[data-library-filter]');
        if (!libraryForm || libraryForm.dataset.mmlBound === '1') return;
        libraryForm.dataset.mmlBound = '1';
        libraryForm.querySelector('[data-auto-hide]')?.setAttribute('hidden', '');
        const input = libraryForm.elements.q;
        let debounce;
        let filterRevision = 0;
        const run = async () => {
            const revision = ++filterRevision;
            const url = new URL('/', location.origin);
            new FormData(libraryForm).forEach((value, key) => url.searchParams.set(key, value));
            input.setAttribute('aria-busy', 'true');
            try {
                const applied = await refreshLibrary(url);
                if (!applied) return;
                history.replaceState(null, '', url);
                document.querySelectorAll('.filter-group a').forEach(link => {
                    const target = new URL(link.href);
                    target.searchParams.set('q', input.value);
                    target.searchParams.set('sort', libraryForm.elements.sort.value);
                    link.href = target;
                });
            } catch (error) {
                if (error.name !== 'AbortError') toast(error.message);
            } finally {
                if (revision === filterRevision) input.removeAttribute('aria-busy');
            }
        };
        input.addEventListener('input', () => {
            ++filterRevision;
            clearTimeout(debounce);
            libraryController?.abort();
            ++libraryVersion;
            const query = foldTitle(input.value.trim());
            document.querySelectorAll('.movie-card').forEach(card => card.hidden = !foldTitle(card.dataset.title).includes(query));
            const movieList = document.getElementById('movie-list');
            if (movieList?.classList.contains('view-shelf')) layoutDesktopShelfRows(movieList);
            debounce = setTimeout(run, 250);
        });
        libraryForm.addEventListener('submit', event => {
            event.preventDefault();
            clearTimeout(debounce);
            run();
        });
        libraryForm.elements.sort.addEventListener('change', () => {
            clearTimeout(debounce);
            run();
        });
    }
    bindLibraryFilterForm();

    // Keep native form submission available when JavaScript is disabled.
    const modeForm = document.querySelector('.recommendation-controls');
    if (modeForm) {
        modeForm.querySelector('[data-auto-hide]')?.setAttribute('hidden', '');
        modeForm.elements.mode.addEventListener('change', () => modeForm.requestSubmit());
    }

    const searchForm = document.querySelector('[data-autocomplete]');
    if (searchForm) {
        const input = searchForm.elements.q;
        const filters = [...searchForm.querySelectorAll('[name="category"]')];
        const filterHelp = searchForm.querySelector('.filter-help');
        const searchParams = () => new URLSearchParams(new FormData(searchForm));
        const list = document.getElementById('suggestions');
        const status = document.getElementById('suggestion-status');
        let timer, controller, revision = 0,
            selected = -1,
            results = [];
        const cache = new Map();

        function close() {
            ++revision;
            clearTimeout(timer);
            controller?.abort();
            list.hidden = true;
            input.setAttribute('aria-expanded', 'false');
            input.removeAttribute('aria-activedescendant');
            input.removeAttribute('aria-busy');
            selected = -1;
        }

        function select(index) {
            selected = index;
            [...list.children].forEach((option, i) => option.setAttribute('aria-selected', String(i === index)));
            if (index >= 0) {
                input.setAttribute('aria-activedescendant', `suggestion-${index}`);
                list.children[index].scrollIntoView({block: 'nearest'});
            }
        }

        function openResult(index) {
            const target = new URL(results[index].url, location.origin);
            target.searchParams.set('back', '/search?' + searchParams());
            location.assign(target);
        }

        function render(items) {
            results = items;
            selected = -1;
            list.replaceChildren();
            items.forEach((item, index) => {
                const option = document.createElement('li');
                option.id = `suggestion-${index}`;
                option.setAttribute('role', 'option');
                option.setAttribute('aria-selected', 'false');
                const label = document.createElement('span');
                label.textContent = item.label;
                const detail = document.createElement('small');
                detail.textContent = item.subtitle;
                option.append(label, detail);
                option.addEventListener('pointerdown', event => event.preventDefault());
                option.addEventListener('click', () => openResult(index));
                option.addEventListener('pointermove', () => select(index));
                list.append(option);
            });
            list.hidden = !items.length;
            input.setAttribute('aria-expanded', String(Boolean(items.length)));
            status.textContent = items.length ? t('{count} suggestions available. Use the arrow keys.', {count: items.length}) : t('No suggestions. Press Enter to search.');
        }

        function schedule() {
            close();
            if (input.value.trim().length < 2 || !filters.some(filter => filter.checked)) return;
            const current = revision;
            timer = setTimeout(async () => {
                const params = searchParams();
                params.set('q', input.value.trim());
                const key = params.toString();
                const saved = cache.get(key);
                if (saved && saved.expires > Date.now()) {
                    render(saved.items);
                    return;
                }
                controller = new AbortController();
                input.setAttribute('aria-busy', 'true');
                status.textContent = t('Loading suggestions…');
                try {
                    const response = await window.MovieListHTTP.fetch(`/api/suggestions?${params}`, {signal: controller.signal});
                    const data = await response.json();
                    if (current !== revision) return;
                    if (!response.ok) throw new Error(data.error);
                    cache.set(key, {items: data.results, expires: Date.now() + 60000});
                    if (cache.size > 40) cache.delete(cache.keys().next().value);
                    render(data.results);
                } catch (error) {
                    if (error.name !== 'AbortError' && current === revision) {
                        status.textContent = error.message;
                        list.replaceChildren();
                        const message = document.createElement('li');
                        message.textContent = error.message;
                        message.setAttribute('role', 'presentation');
                        list.append(message);
                        list.hidden = false;
                        results = [];
                        input.setAttribute('aria-expanded', 'true');
                    }
                } finally {
                    if (current === revision) input.removeAttribute('aria-busy');
                }
            }, 300);
        }
        input.addEventListener('input', schedule);
        input.addEventListener('focus', schedule);
        filters.forEach(filter => filter.addEventListener('change', () => {
            close();
            filterHelp.textContent = filters.some(item => item.checked)
                ? t('Press Search to apply your filters.') : t('Select at least one category.');
        }));
        searchForm.addEventListener('focusout', () => setTimeout(() => {
            if (!searchForm.contains(document.activeElement)) close();
        }, 0));
        document.addEventListener('pointerdown', event => {
            if (!searchForm.contains(event.target)) close();
        });
        input.addEventListener('keydown', event => {
            if (event.key === 'Escape') {
                event.preventDefault();
                close();
                return;
            }
            if (list.hidden || !results.length) return;
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                select(selected < 0 ? (event.key === 'ArrowDown' ? 0 : results.length - 1) :
                    (selected + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length);
            } else if (event.key === 'Enter' && selected >= 0) {
                event.preventDefault();
                openResult(selected);
            }
        });
        searchForm.addEventListener('submit', close);
    }

    document.addEventListener('keydown', event => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && lastUndo?.isConnected && !event.target.closest('input,textarea,[contenteditable]')) {
            event.preventDefault();
            lastUndo.click();
        }
    });

    document.addEventListener('error', event => {
        if (event.target instanceof HTMLImageElement) {
            if (event.target.matches('[data-person-portrait]')) {
                event.target.hidden = true;
                return;
            }
            const backdrop = event.target.closest('.detail-backdrop');
            if (backdrop) {
                backdrop.closest('.movie-detail-card')?.classList.remove('has-backdrop');
                backdrop.hidden = true;
                return;
            }
            const placeholder = document.createElement('span');
            placeholder.className = 'poster-placeholder';
            placeholder.textContent = '◈';
            placeholder.setAttribute('aria-label', t('Image unavailable'));
            event.target.replaceWith(placeholder);
        }
    }, true);

    const updateBanner = document.getElementById('update-banner');
    // Auto-save private notes (> 40 chars) without overwriting rating/status/date
    function bindAutosaveTextareas() {
        document.querySelectorAll('textarea[data-autosave-url]').forEach(textarea => {
            if (textarea.dataset.mmlBound === '1') return;
            textarea.dataset.mmlBound = '1';
            const MIN_AUTOSAVE_CHARS = 40;
            const url = textarea.dataset.autosaveUrl;
            const statusEl = textarea.closest('form')?.querySelector('[data-autosave-status]');
            let lastSaved = textarea.value.trim();
            let saveTimer = 0;
            let inflight = null;

            function setStatus(text, state = '') {
                if (!statusEl) return;
                statusEl.textContent = text;
                statusEl.dataset.state = state;
            }

            async function flushAutosave(force = false) {
                clearTimeout(saveTimer);
                const trimmed = textarea.value.trim();
                if (trimmed.length <= MIN_AUTOSAVE_CHARS) return;
                if (!force && trimmed === lastSaved) return;
                if (inflight) {
                    try { await inflight; } catch (_) {}
                    if (textarea.value.trim() === lastSaved) return;
                }
                const payload = textarea.value.trim();
                if (payload.length <= MIN_AUTOSAVE_CHARS || payload === lastSaved) return;
                setStatus(t('Auto-saving…'), 'saving');
                const fd = new FormData();
                fd.set('note', payload);
                inflight = post(url, fd)
                    .then(() => {
                        lastSaved = payload;
                        setStatus(t('Auto-saved ✓'), 'saved');
                        const noteDisplay = document.querySelector('.movie-note-block p');
                        if (noteDisplay) {
                            noteDisplay.textContent = payload;
                            noteDisplay.classList.remove('muted');
                        }
                    })
                    .catch(() => {
                        setStatus(t('Not saved yet — press Save changes.'), 'error');
                    })
                    .finally(() => { inflight = null; });
                return inflight;
            }

            textarea.addEventListener('input', () => {
                clearTimeout(saveTimer);
                const trimmed = textarea.value.trim();
                if (trimmed.length > MIN_AUTOSAVE_CHARS && trimmed !== lastSaved) {
                    setStatus(t('Unsaved draft…'), 'dirty');
                    saveTimer = setTimeout(() => { flushAutosave(); }, 1100);
                } else if (trimmed === lastSaved && statusEl?.dataset.state === 'dirty') {
                    setStatus('', '');
                }
            });

            textarea.addEventListener('blur', () => { flushAutosave(); });

            // Flush pending long note before clicking bottom quick-actions on edit page
            document.querySelectorAll('.quick-actions button').forEach(btn => {
                btn.addEventListener('pointerdown', () => { flushAutosave(); });
            });

            textarea.closest('form')?.addEventListener('submit', () => {
                clearTimeout(saveTimer);
                lastSaved = textarea.value.trim();
            });

            window.addEventListener('beforeunload', event => {
                if (!textarea.isConnected) return;
                const trimmed = textarea.value.trim();
                if (trimmed.length > MIN_AUTOSAVE_CHARS && trimmed !== lastSaved) {
                    event.preventDefault();
                    event.returnValue = '';
                }
            });
        });
    }
    bindAutosaveTextareas();

    function bindHomeSearch() {
        const wrap = document.querySelector('[data-home-search]');
        if (!wrap || wrap.dataset.homeSearchBound === '1') return;
        wrap.dataset.homeSearchBound = '1';
        const form = wrap.querySelector('form');
        const input = wrap.querySelector('#home-search-input');
        const list = wrap.querySelector('#home-suggestions');
        const status = wrap.querySelector('#home-suggestion-status');
        if (!form || !input || !list) return;

        let timer, controller, revision = 0, selected = -1, results = [];
        const cache = new Map();

        function close() {
            ++revision;
            clearTimeout(timer);
            controller?.abort();
            list.hidden = true;
            input.setAttribute('aria-expanded', 'false');
            input.removeAttribute('aria-activedescendant');
            input.removeAttribute('aria-busy');
            selected = -1;
        }

        function select(index) {
            selected = index;
            [...list.children].forEach((option, i) => option.setAttribute('aria-selected', String(i === index)));
            if (index >= 0 && list.children[index]) {
                input.setAttribute('aria-activedescendant', `home-suggestion-${index}`);
                list.children[index].scrollIntoView({block: 'nearest'});
            } else {
                input.removeAttribute('aria-activedescendant');
            }
        }

        function openResult(index) {
            const item = results[index];
            if (!item?.url) return;
            const target = new URL(item.url, location.origin);
            target.searchParams.set('back', '/home');
            location.assign(target);
        }

        function render(items) {
            results = items || [];
            selected = -1;
            list.replaceChildren();
            results.forEach((item, index) => {
                const option = document.createElement('li');
                option.id = `home-suggestion-${index}`;
                option.className = 'home-search-option';
                option.setAttribute('role', 'option');
                option.setAttribute('aria-selected', 'false');

                if (item.image) {
                    const img = document.createElement('img');
                    img.className = 'home-search-thumb';
                    img.src = item.image;
                    img.alt = '';
                    img.loading = 'lazy';
                    img.decoding = 'async';
                    option.append(img);
                } else {
                    const fallback = document.createElement('span');
                    fallback.className = 'home-search-thumb home-search-thumb-fallback';
                    fallback.setAttribute('aria-hidden', 'true');
                    fallback.textContent = (item.label || '?').slice(0, 1).toUpperCase();
                    option.append(fallback);
                }

                const copy = document.createElement('span');
                copy.className = 'home-search-copy';
                const strong = document.createElement('strong');
                strong.textContent = item.label || '';
                const small = document.createElement('small');
                small.textContent = item.subtitle || '';
                copy.append(strong, small);
                option.append(copy);

                option.addEventListener('pointerdown', event => event.preventDefault());
                option.addEventListener('click', () => openResult(index));
                option.addEventListener('pointermove', () => select(index));
                list.append(option);
            });
            list.hidden = !results.length;
            input.setAttribute('aria-expanded', String(Boolean(results.length)));
            if (status) {
                status.textContent = results.length
                    ? t('{count} suggestions available. Use the arrow keys.', {count: results.length})
                    : t('No suggestions. Press Enter to search.');
            }
        }

        function schedule() {
            close();
            const q = input.value.trim();
            if (q.length < 2) return;
            const current = revision;
            timer = setTimeout(async () => {
                const key = q.toLowerCase();
                const saved = cache.get(key);
                if (saved && saved.expires > Date.now()) {
                    render(saved.items);
                    return;
                }
                controller = new AbortController();
                input.setAttribute('aria-busy', 'true');
                try {
                    const params = new URLSearchParams({q, type: 'all'});
                    const response = await window.MovieListHTTP.fetch(`/api/suggestions?${params}`, {signal: controller.signal});
                    const data = await response.json();
                    if (current !== revision) return;
                    if (!response.ok) throw new Error(data.error || '');
                    cache.set(key, {items: data.results || [], expires: Date.now() + 60000});
                    if (cache.size > 40) cache.delete(cache.keys().next().value);
                    render(data.results || []);
                } catch (_) {
                    if (current === revision) close();
                } finally {
                    if (current === revision) input.removeAttribute('aria-busy');
                }
            }, 220);
        }

        input.addEventListener('input', schedule);
        input.addEventListener('focus', () => {
            if (input.value.trim().length >= 2) schedule();
        });
        input.addEventListener('keydown', event => {
            if (list.hidden || !results.length) return;
            if (event.key === 'ArrowDown') {
                event.preventDefault();
                select((selected + 1) % results.length);
            } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                select((selected - 1 + results.length) % results.length);
            } else if (event.key === 'Enter' && selected >= 0) {
                event.preventDefault();
                openResult(selected);
            } else if (event.key === 'Escape') {
                event.preventDefault();
                close();
            }
        });
        wrap.addEventListener('focusout', () => setTimeout(() => {
            if (!wrap.contains(document.activeElement)) close();
        }, 0));
    }
    bindHomeSearch();

    window.MovieListScript = Object.freeze({
        initPage() {
            hideBrokenInitialImages();
            applyLibraryView();
            bindShelfOrganizerDialog();
            bindEditRatingInput();
            bindLibraryFilterForm();
            bindAutosaveTextareas();
            bindHomeSearch();
            hydrateMetadata();
        },
        prepareView(root) {
            if (!root) return;
            applyLibraryView(undefined, root, {prewarm: true});
        },
        refreshLibrary
    });

    if (updateBanner) {
        window.MovieListHTTP.fetch('/api/update-check', {headers: {'Accept': 'application/json'}})
            .then(r => (r.ok ? r.json() : null))
            .then(data => {
                if (!data?.available || !data.latest || !data.url) return;
                let dismissed = null;
                try { dismissed = sessionStorage.getItem('mml-update-dismissed'); } catch (_) {}
                if (dismissed === data.latest) return;
                const text = document.createElement('span');
                text.textContent = t('New version available: {version}', {version: 'v' + data.latest});
                const link = document.createElement('a');
                link.href = data.url;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                link.textContent = t('Download update');
                const dismiss = document.createElement('button');
                dismiss.type = 'button';
                dismiss.className = 'update-banner-close';
                dismiss.setAttribute('aria-label', t('Dismiss update notice'));
                dismiss.textContent = '×';
                dismiss.addEventListener('click', () => {
                    updateBanner.hidden = true;
                    try { sessionStorage.setItem('mml-update-dismissed', data.latest); } catch (_) {}
                });
                updateBanner.replaceChildren(text, link, dismiss);
                updateBanner.hidden = false;
            })
            .catch(() => {});
    }
})();
