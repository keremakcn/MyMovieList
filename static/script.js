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
            if (nxt.hasAttribute('aria-pressed')) cur.setAttribute('aria-pressed', nxt.getAttribute('aria-pressed'));
            else cur.removeAttribute('aria-pressed');
            if (nxt.hasAttribute('title')) cur.setAttribute('title', nxt.getAttribute('title'));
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

    function initShelfScrollHints() {
        const bar = document.querySelector('.custom-shelf-bar');
        if (!bar) return;
        const activePill = bar.querySelector('.custom-shelf-pill.is-active');
        if (activePill && bar.scrollWidth > bar.clientWidth) {
            activePill.scrollIntoView({block: 'nearest', inline: 'nearest'});
        }
        if (!CSS.supports('animation-timeline', 'scroll()') && bar.dataset.scrollHintBound !== '1') {
            bar.dataset.scrollHintBound = '1';
            const first = bar.firstElementChild;
            const last = bar.lastElementChild;
            if (first && last && first !== last && typeof IntersectionObserver === 'function') {
                const observer = new IntersectionObserver(entries => {
                    for (const {target, intersectionRatio} of entries) {
                        bar.classList.toggle(target === first ? 'more-start' : 'more-end', intersectionRatio < 1);
                    }
                }, {root: bar, threshold: 1, rootMargin: '1px'});
                observer.observe(first);
                observer.observe(last);
            }
        }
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
        const freshHead = html.querySelector('[data-library-head]');
        const curHead = document.querySelector('[data-library-head]');
        if (freshHead && curHead) {
            curHead.replaceWith(freshHead);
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
        if (status) status.textContent = html.querySelector('[data-library-head] .section-heading-meta > span, .section-heading > span')?.textContent || t('Library updated.');
        applyLibraryView();
        initShelfScrollHints();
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
                sec.dataset.tierShelfId = tier.shelf ? String(tier.shelf.id) : '';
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

    /* Universal Press-and-Hold 3D Shelf Drag-to-Reorder (Fluid 60fps FLIP + Android Touch-Safe) */
    {
        let holdTimer = 0;
        let pendingHold = null;
        let dragState = null;
        let suppressShelfClickUntil = 0;
        let autoScrollRaf = 0;
        let lastFrameTime = 0;
        let liveRegionEl = null;

        const HOLD_MS = 200;
        const MOVE_CANCEL_PX = 10;
        const HYSTERESIS_PX = 10;
        const SPRING_EASE = 'cubic-bezier(0.22, 1.12, 0.36, 1)';
        const SLIDE_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
        const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

        function announceOrder(msg) {
            if (!msg) return;
            if (!liveRegionEl || !liveRegionEl.isConnected) {
                liveRegionEl = document.createElement('p');
                liveRegionEl.className = 'sr-only';
                liveRegionEl.setAttribute('role', 'status');
                liveRegionEl.setAttribute('aria-live', 'polite');
                document.body.appendChild(liveRegionEl);
            }
            liveRegionEl.textContent = '';
            setTimeout(() => { if (liveRegionEl) liveRegionEl.textContent = msg; }, 60);
        }

        function moveNode(parent, item, ref) {
            if ('moveBefore' in Element.prototype) {
                try { parent.moveBefore(item, ref); return; } catch (_) {}
            }
            if (ref) ref.before(item);
            else parent.append(item);
        }

        function getScopeCards(scope) {
            return [...scope.querySelectorAll('.movie-card')]
                .filter(c => !c.hidden && c.dataset.shelfExtra !== '1');
        }

        function renumberScopeSpines(list, scope, shelfId) {
            if (shelfId) return;
            const pageOffset = Math.max(0, (Number(list.dataset.page || 1) - 1) * 36);
            getScopeCards(scope).forEach((c, idx) => {
                const num = c.querySelector('.shelf-spine-num');
                if (num) num.textContent = '#' + String(idx + 1 + pageOffset).padStart(3, '0');
            });
        }

        function applyOrderToRows(scope, orderedCards, perRow) {
            const rows = [...scope.querySelectorAll(':scope > .shelf-row')];
            if (!rows.length) {
                orderedCards.forEach(c => moveNode(scope, c, null));
                return;
            }
            const step = Math.max(1, perRow);
            rows.forEach((row, rIdx) => {
                const slice = orderedCards.slice(rIdx * step, (rIdx + 1) * step);
                row.classList.toggle('is-full-row', slice.length === step && slice.length >= 4);
                slice.forEach((card, pos) => {
                    const currentAtPos = row.children[pos] || null;
                    if (currentAtPos !== card) {
                        moveNode(row, card, currentAtPos);
                    }
                });
            });
        }

        function flipReorderScope(scope, orderedCards, perRow, skipCard) {
            const all = getScopeCards(scope);
            const before = new Map(all.map(c => [c, c.getBoundingClientRect()]));
            applyOrderToRows(scope, orderedCards, perRow);
            if (reduceMotion()) return;
            for (const c of all) {
                if (c === skipCard) continue;
                const prev = before.get(c);
                const next = c.getBoundingClientRect();
                const dx = prev.left - next.left;
                const dy = prev.top - next.top;
                if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
                    c.getAnimations?.().forEach(a => a.cancel());
                    c.animate(
                        [{transform: `translate3d(${dx}px, ${dy}px, 0)`}, {transform: 'none'}],
                        {duration: 240, easing: SLIDE_EASE}
                    );
                }
            }
        }

        function stopAutoScroll() {
            if (autoScrollRaf) {
                cancelAnimationFrame(autoScrollRaf);
                autoScrollRaf = 0;
            }
            lastFrameTime = 0;
        }

        function renderGhostFrame() {
            if (!dragState || !dragState.ghost) return;
            dragState.ghostRaf = 0;
            const gx = dragState.pointerX - dragState.offsetX;
            const gy = dragState.pointerY - dragState.offsetY;
            dragState.ghost.style.transform =
                `translate3d(${gx.toFixed(1)}px, ${gy.toFixed(1)}px, 0) rotate(${dragState.tilt.toFixed(2)}deg) scale(1.06)`;
        }

        function findTargetIndex(scope, card, x, y) {
            const cards = getScopeCards(scope);
            const curIdx = cards.indexOf(card);
            if (curIdx < 0 || cards.length < 2) return curIdx;

            const rows = [...scope.querySelectorAll(':scope > .shelf-row')];
            let targetRow = null;
            if (rows.length > 1) {
                let bestRowDist = Infinity;
                for (const row of rows) {
                    const rr = row.getBoundingClientRect();
                    if (rr.height <= 0) continue;
                    if (y >= rr.top && y <= rr.bottom) {
                        targetRow = row;
                        break;
                    }
                    const dist = y < rr.top ? (rr.top - y) : (y - rr.bottom);
                    if (dist < bestRowDist) {
                        bestRowDist = dist;
                        targetRow = row;
                    }
                }
            }

            const candidates = targetRow
                ? [...targetRow.querySelectorAll('.movie-card')].filter(c => !c.hidden && c.dataset.shelfExtra !== '1')
                : cards;
            if (!candidates.length) return curIdx;

            // Check horizontal midpoint within targetRow with deadband around current slot
            const rowIndices = candidates.map(c => cards.indexOf(c));
            const curInRow = candidates.indexOf(card);
            for (let i = 0; i < candidates.length; i++) {
                const c = candidates[i];
                if (c === card) continue;
                const r = c.getBoundingClientRect();
                if (r.width <= 0) continue;
                const mid = r.left + r.width / 2;
                const globalIdx = rowIndices[i];
                if (curInRow >= 0) {
                    // Same row: require crossing midpoint + hysteresis
                    if (i < curInRow && x < mid - HYSTERESIS_PX) return globalIdx;
                    if (i > curInRow && x > mid + HYSTERESIS_PX) {
                        // Keep scanning right in case pointer moved fast across multiple spines
                        let rightmost = globalIdx;
                        for (let k = i + 1; k < candidates.length; k++) {
                            const rk = candidates[k].getBoundingClientRect();
                            if (x > rk.left + rk.width / 2 + HYSTERESIS_PX) rightmost = rowIndices[k];
                        }
                        return rightmost;
                    }
                } else {
                    // Cross-row move: insert before first card whose midpoint is to the right of x
                    if (x < mid) {
                        return globalIdx > curIdx ? Math.max(0, globalIdx - 1) : globalIdx;
                    }
                }
            }
            if (curInRow < 0) {
                const lastIdx = rowIndices[rowIndices.length - 1];
                return lastIdx;
            }
            return curIdx;
        }

        function updateLiveSlot(x, y) {
            if (!dragState) return;
            const {scope, card, list, shelfId, perRow, pointerId} = dragState;
            const cards = getScopeCards(scope);
            const curIdx = cards.indexOf(card);
            const nextIdx = findTargetIndex(scope, card, x, y);
            if (nextIdx === curIdx || nextIdx < 0 || nextIdx >= cards.length) return;

            const nextOrder = cards.filter(c => c !== card);
            nextOrder.splice(nextIdx, 0, card);
            flipReorderScope(scope, nextOrder, perRow, card);
            if (pointerId != null && !card.hasPointerCapture?.(pointerId)) {
                try { card.setPointerCapture(pointerId); } catch (_) {}
            }
            renumberScopeSpines(list, scope, shelfId);
            dragState.moved = true;
            try { navigator.vibrate?.(6); } catch (_) {}
        }

        function tickAutoScroll(now) {
            if (!dragState) { autoScrollRaf = 0; lastFrameTime = 0; return; }
            const dt = lastFrameTime ? Math.min(40, now - lastFrameTime) : 16;
            lastFrameTime = now;
            const edge = 88;
            const vh = window.innerHeight;
            const py = dragState.pointerY;
            let speed = 0;
            if (py < edge) speed = -((edge - py) / edge) * 0.85;
            else if (py > vh - edge) speed = ((py - (vh - edge)) / edge) * 0.85;
            if (speed) {
                window.scrollBy(0, Math.round(speed * dt));
                updateLiveSlot(dragState.pointerX, dragState.pointerY);
            }
            autoScrollRaf = requestAnimationFrame(tickAutoScroll);
        }

        async function persistShelfOrder(list, scope, shelfId, orderedCards, movedCard) {
            const isSample = list.dataset.sampleMode === '1';
            const tt = (m, v) => (window.MovieListI18n ? window.MovieListI18n.t(m, v) : m);

            // Sync origIndex across ALL cards in list so custom shelves & "Other films" never collide
            const allListCards = [...list.querySelectorAll('.movie-card')]
                .filter(c => c.dataset.shelfClone !== '1' && c.dataset.shelfExtra !== '1');
            allListCards.forEach((c, idx) => { c.dataset.origIndex = String(idx); });
            renumberScopeSpines(list, scope, shelfId);

            const orderedIds = orderedCards
                .map(c => Number(c.dataset.movieId))
                .filter(id => Number.isFinite(id) && id > 0);

            if (shelfId) {
                const shelvesEl = document.getElementById('custom-shelves-data');
                if (shelvesEl) {
                    try {
                        const listData = JSON.parse(shelvesEl.textContent || '[]');
                        const targetSh = listData.find(s => Number(s.id) === Number(shelfId));
                        if (targetSh) {
                            const shownSet = new Set(orderedIds);
                            const rest = (targetSh.movie_ids || []).filter(id => !shownSet.has(Number(id)));
                            targetSh.movie_ids = [...orderedIds, ...rest];
                            shelvesEl.textContent = JSON.stringify(listData);
                        }
                    } catch (_) {}
                }
            }

            const newPos = orderedCards.indexOf(movedCard) + 1;
            const title = movedCard.dataset.displayTitle || '';
            announceOrder(tt('{title} moved to position {pos}', {title, pos: newPos}));

            if (isSample) {
                if (typeof window.showToast === 'function') {
                    window.showToast(tt('Sample shelf reordered'));
                }
                return;
            }
            if (orderedIds.length < 2) return;
            try {
                const response = await window.MovieListHTTP.fetch('/api/library/reorder', {
                    method: 'POST',
                    body: JSON.stringify({
                        movie_ids: orderedIds,
                        shelf_id: shelfId ? Number(shelfId) : null
                    }),
                    headers: {
                        'Accept': 'application/json',
                        'Content-Type': 'application/json',
                        'X-CSRF-Token': getCsrf()
                    }
                });
                if (response.ok) {
                    if (!shelfId && list.dataset.sort && list.dataset.sort !== '') {
                        list.dataset.sort = '';
                        const sortSelect = document.getElementById('sort');
                        if (sortSelect) sortSelect.value = '';
                    }
                    window.MovieListCinema?.invalidateCaches?.();
                    if (typeof window.showToast === 'function') {
                        window.showToast(tt('Shelf order saved'));
                    }
                }
            } catch (_) {}
        }

        function activateDrag(card, list, pointerId, pointerType, x, y) {
            card.classList.remove('is-hold-arming');
            const tier = card.closest('.shelf-tier');
            const scope = tier || list;
            const activeShelf = (list.dataset.activeShelf || '').trim();
            const tierShelfId = tier ? (tier.dataset.tierShelfId || '').trim() : '';
            const shelfId = activeShelf || tierShelfId || '';
            const origCards = getScopeCards(scope);
            const firstRow = scope.querySelector(':scope > .shelf-row');
            const perRow = firstRow
                ? Math.max(1, firstRow.querySelectorAll('.movie-card').length)
                : Math.max(1, origCards.length);

            list.querySelectorAll('.movie-card.is-shelf-open').forEach(c => c.classList.remove('is-shelf-open'));
            if (document.activeElement instanceof HTMLElement && list.contains(document.activeElement)) {
                document.activeElement.blur();
            }

            // Collapse row BEFORE measuring spine dimensions so desktop :hover doesn't offset the ghost
            list.classList.add('is-reordering-shelf');
            document.body.classList.add('is-shelf-dragging');

            const spine = card.querySelector('.shelf-spine-face') || card;
            const rect = spine.getBoundingClientRect();
            const ghostW = Math.max(48, Math.round(rect.width || (window.innerWidth <= 680 ? 52 : 64)));
            const ghostH = Math.max(180, Math.round(rect.height || 290));
            const ghost = document.createElement('div');
            ghost.className = 'shelf-drag-ghost';
            ghost.setAttribute('aria-hidden', 'true');
            const clonedSpine = spine.cloneNode(true);
            ghost.appendChild(clonedSpine);
            ghost.style.setProperty('--drag-w', `${ghostW}px`);
            ghost.style.setProperty('--drag-h', `${ghostH}px`);
            document.body.appendChild(ghost);

            const offsetX = Math.round(ghostW / 2);
            const rawOy = y - rect.top;
            const offsetY = (rawOy >= 16 && rawOy <= ghostH - 16) ? Math.round(rawOy) : Math.round(ghostH / 2);

            dragState = {
                pointerId,
                pointerType,
                card,
                list,
                scope,
                shelfId,
                perRow,
                origCards,
                ghost,
                offsetX,
                offsetY,
                pointerX: x,
                pointerY: y,
                lastX: x,
                tilt: 0,
                moved: false,
                ghostRaf: 0
            };

            try { window.getSelection?.()?.removeAllRanges?.(); } catch (_) {}
            card.classList.add('is-shelf-drag-source');
            if (pointerId != null) {
                try { card.setPointerCapture(pointerId); } catch (_) {}
            }
            renderGhostFrame();
            if (!reduceMotion()) {
                ghost.animate(
                    [
                        {transform: `translate3d(${rect.left.toFixed(1)}px, ${rect.top.toFixed(1)}px, 0) scale(1)`},
                        {transform: `translate3d(${(x - offsetX).toFixed(1)}px, ${(y - offsetY).toFixed(1)}px, 0) scale(1.06)`}
                    ],
                    {duration: 160, easing: SPRING_EASE}
                );
            }
            try { navigator.vibrate?.(18); } catch (_) {}
            suppressShelfClickUntil = Date.now() + 800;
            stopAutoScroll();
            autoScrollRaf = requestAnimationFrame(tickAutoScroll);
        }

        function finishDrag(commit) {
            clearTimeout(holdTimer);
            holdTimer = 0;
            stopAutoScroll();
            if (!dragState) return;
            const st = dragState;
            dragState = null;
            if (st.ghostRaf) cancelAnimationFrame(st.ghostRaf);

            const releaseRect = st.ghost?.getBoundingClientRect();
            const tiltAtRelease = st.tilt || 0;

            if (!commit && st.moved) {
                flipReorderScope(st.scope, st.origCards, st.perRow, st.card);
                renumberScopeSpines(st.list, st.scope, st.shelfId);
            }

            st.card.classList.remove('is-shelf-drag-source');
            st.list.classList.remove('is-reordering-shelf');
            document.body.classList.remove('is-shelf-dragging');
            st.ghost?.remove();
            if (st.pointerId != null) {
                try { if (st.card.hasPointerCapture?.(st.pointerId)) st.card.releasePointerCapture(st.pointerId); } catch (_) {}
            }

            suppressShelfClickUntil = Date.now() + 420;

            // Spring-fly real card from lifted ghost coordinates into its final slot
            const finalRect = st.card.getBoundingClientRect();
            if (!reduceMotion() && releaseRect && finalRect.width > 0) {
                const dx = releaseRect.left - finalRect.left;
                const dy = releaseRect.top - finalRect.top;
                if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
                    st.card.getAnimations?.().forEach(a => a.cancel());
                    st.card.animate(
                        [
                            {transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) rotate(${tiltAtRelease.toFixed(1)}deg) scale(1.06)`},
                            {transform: 'none'}
                        ],
                        {duration: 340, easing: SPRING_EASE}
                    );
                }
            }

            if (!commit) {
                const tt = m => (window.MovieListI18n ? window.MovieListI18n.t(m) : m);
                announceOrder(tt('Reordering cancelled'));
                return;
            }
            if (!st.moved) return;

            st.card.classList.add('is-just-dropped');
            setTimeout(() => st.card.classList.remove('is-just-dropped'), 500);
            const finalOrder = getScopeCards(st.scope);
            if (!finalOrder.every((c, i) => c === st.origCards[i])) {
                persistShelfOrder(st.list, st.scope, st.shelfId, finalOrder, st.card);
            }
        }

        function cancelPendingHold() {
            if (!pendingHold) return;
            clearTimeout(holdTimer);
            holdTimer = 0;
            pendingHold.card?.classList.remove('is-hold-arming');
            pendingHold = null;
        }

        function moveActiveDrag(x, y) {
            if (!dragState) return;
            const vx = x - dragState.lastX;
            dragState.lastX = x;
            dragState.pointerX = x;
            dragState.pointerY = y;
            dragState.tilt = dragState.tilt * 0.75 + Math.max(-6.5, Math.min(6.5, vx * 0.38)) * 0.25;
            if (!dragState.ghostRaf) {
                dragState.ghostRaf = requestAnimationFrame(renderGhostFrame);
            }
            updateLiveSlot(x, y);
        }

        document.addEventListener('pointerdown', event => {
            if (event.pointerType === 'mouse' && event.button !== 0) return;
            if (dragState) return;
            const card = event.target.closest('#movie-list.view-shelf .movie-card');
            if (!card) return;
            const list = card.closest('#movie-list.view-shelf');
            if (!list || list.dataset.status === 'trash') return;
            if (event.target.closest('button, form, input, select, textarea, .movie-card-quick-dock, .movie-card-actions')) return;
            if (card.classList.contains('is-shelf-open') && !event.target.closest('.shelf-spine-face')) return;

            cancelPendingHold();
            const startX = event.clientX;
            const startY = event.clientY;
            const pid = event.pointerId;
            const ptype = event.pointerType;
            card.classList.add('is-hold-arming');
            pendingHold = {card, list, pid, ptype, startX, startY, lastX: startX, lastY: startY};
            holdTimer = setTimeout(() => {
                if (!pendingHold || pendingHold.pid !== pid || !card.isConnected) return;
                const cur = pendingHold;
                pendingHold = null;
                activateDrag(cur.card, cur.list, cur.pid, cur.ptype, cur.lastX, cur.lastY);
            }, HOLD_MS);
        }, {passive: true});

        document.addEventListener('pointermove', event => {
            if (pendingHold && event.pointerId === pendingHold.pid) {
                pendingHold.lastX = event.clientX;
                pendingHold.lastY = event.clientY;
                if (Math.hypot(event.clientX - pendingHold.startX, event.clientY - pendingHold.startY) > MOVE_CANCEL_PX) {
                    cancelPendingHold();
                }
                return;
            }
            if (!dragState || event.pointerId !== dragState.pointerId) return;
            moveActiveDrag(event.clientX, event.clientY);
        }, {passive: true});

        // Android WebView touch fallback: prevent native scroll once drag activates & keep moving even if pointercancel fired
        document.addEventListener('touchmove', event => {
            if (!dragState) return;
            if (event.cancelable) event.preventDefault();
            const t = event.touches?.[0];
            if (t) moveActiveDrag(t.clientX, t.clientY);
        }, {passive: false});

        document.addEventListener('touchend', event => {
            if (pendingHold && pendingHold.ptype === 'touch') cancelPendingHold();
            if (dragState && dragState.pointerType === 'touch' && (!event.touches || event.touches.length === 0)) {
                finishDrag(true);
            }
        });

        document.addEventListener('touchcancel', () => {
            if (pendingHold && pendingHold.ptype === 'touch') cancelPendingHold();
            if (dragState && dragState.pointerType === 'touch') finishDrag(false);
        });

        document.addEventListener('pointerup', event => {
            if (pendingHold && event.pointerId === pendingHold.pid) cancelPendingHold();
            if (dragState && event.pointerId === dragState.pointerId) finishDrag(true);
        });

        document.addEventListener('pointercancel', event => {
            if (pendingHold && event.pointerId === pendingHold.pid) cancelPendingHold();
            // On touch devices, spurious pointercancel can fire on WebView gesture handoff; touchend/touchcancel handles touch release cleanly.
            if (dragState && event.pointerId === dragState.pointerId && dragState.pointerType !== 'touch') {
                finishDrag(false);
            }
        });

        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && dragState) {
                event.preventDefault();
                event.stopPropagation();
                finishDrag(false);
                return;
            }
            if (!event.altKey || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
            const card = document.activeElement?.closest?.('#movie-list.view-shelf .movie-card');
            if (!card) return;
            const list = card.closest('#movie-list.view-shelf');
            if (!list || list.dataset.status === 'trash') return;
            const tier = card.closest('.shelf-tier');
            const scope = tier || list;
            const cards = getScopeCards(scope);
            const idx = cards.indexOf(card);
            const delta = event.key === 'ArrowLeft' ? -1 : 1;
            const nextIdx = idx + delta;
            if (idx < 0 || nextIdx < 0 || nextIdx >= cards.length) return;
            event.preventDefault();
            const firstRow = scope.querySelector(':scope > .shelf-row');
            const perRow = firstRow ? Math.max(1, firstRow.querySelectorAll('.movie-card').length) : cards.length;
            const activeShelf = (list.dataset.activeShelf || '').trim();
            const tierShelfId = tier ? (tier.dataset.tierShelfId || '').trim() : '';
            const shelfId = activeShelf || tierShelfId || '';
            const nextOrder = cards.filter(c => c !== card);
            nextOrder.splice(nextIdx, 0, card);
            const focusedEl = document.activeElement;
            flipReorderScope(scope, nextOrder, perRow, null);
            card.scrollIntoView({block: 'nearest', inline: 'nearest'});
            if (focusedEl instanceof HTMLElement) focusedEl.focus({preventScroll: true});
            persistShelfOrder(list, scope, shelfId, nextOrder, card);
        }, true);

        document.addEventListener('dragstart', event => {
            if (dragState || pendingHold || event.target?.closest?.('#movie-list.view-shelf')) {
                event.preventDefault();
            }
        }, true);
        document.addEventListener('contextmenu', event => {
            if (dragState || pendingHold) event.preventDefault();
        });
        document.addEventListener('click', event => {
            if (Date.now() < suppressShelfClickUntil) {
                event.preventDefault();
                event.stopPropagation();
            }
        }, true);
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
                document.querySelectorAll('.stats-grid a[data-stat-filter]').forEach(card => {
                    const isTarget = nextStatus !== 'all' && card.dataset.statFilter === nextStatus;
                    card.classList.toggle('stat-card-active', isTarget);
                    card.setAttribute('aria-pressed', String(isTarget));
                });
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

        const libFilterLink = event.target.closest('[data-library-filter-link], .filter-group a');
        if (libFilterLink && document.getElementById('library-results') && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
            event.preventDefault();
            const targetUrl = new URL(libFilterLink.href, location.origin);
            const nextStatus = targetUrl.searchParams.get('status') || 'all';
            document.querySelectorAll('.stats-grid a[data-stat-filter]').forEach(card => {
                const isTarget = nextStatus !== 'all' && card.dataset.statFilter === nextStatus;
                card.classList.toggle('stat-card-active', isTarget);
                card.setAttribute('aria-pressed', String(isTarget));
            });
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

        const sampleDismissBtn = event.target.closest('[data-sample-dismiss]');
        if (sampleDismissBtn) {
            if (sampleDismissBtn.disabled) return;
            sampleDismissBtn.disabled = true;
            window.MovieListHTTP.fetch('/api/sample-dismiss', {
                method: 'POST',
                headers: {
                    'Accept': 'application/json',
                    'X-CSRF-Token': getCsrf()
                }
            }).finally(() => {
                window.MovieListCinema?.invalidateCaches?.();
                location.assign(location.pathname === '/stats' ? '/stats' : '/');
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
            && !(cinemaCard.closest('.view-shelf') && !window.matchMedia('(hover: hover) and (pointer: fine)').matches)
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
        categories: [],
        maxShelves: 15,
        unplacedTotal: 0,
        placedTotal: 0,
        selectedId: null,
        draftIds: [],
        pendingMoves: new Set(),
        selectedGenres: new Set(),
        createMode: 'manual',
        onlyUnplaced: false,
        query: '',
        dirty: false,
        dragMovieId: null,
        justPlacedId: null
    };

    function ownerMapExcluding(excludeShelfId) {
        const owners = new Map();
        const active = shelfOrg.shelves.find(sh => sh.id === excludeShelfId);
        if (!active || active.kind !== 'genre') return owners;
        for (const sh of shelfOrg.shelves) {
            if (sh.id === excludeShelfId || sh.kind !== 'genre') continue;
            for (const mid of sh.movie_ids || []) {
                if (!owners.has(mid)) {
                    owners.set(mid, {shelfId: sh.id, shelfName: sh.name});
                }
            }
        }
        return owners;
    }

    function applyShelfPayload(res) {
        if (Array.isArray(res?.shelves)) shelfOrg.shelves = res.shelves;
        if (typeof res?.max_shelves === 'number') shelfOrg.maxShelves = res.max_shelves;
        if (Array.isArray(res?.categories)) shelfOrg.categories = res.categories;
        if (typeof res?.unplaced_total === 'number') shelfOrg.unplacedTotal = res.unplaced_total;
        if (typeof res?.placed_total === 'number') shelfOrg.placedTotal = res.placed_total;
        // Prune selected genres that no longer have unplaced films
        const avail = new Set(
            shelfOrg.categories.filter(c => c.matching_unplaced > 0).map(c => c.key)
        );
        for (const k of [...shelfOrg.selectedGenres]) {
            if (!avail.has(k)) shelfOrg.selectedGenres.delete(k);
        }
    }

    function setShelfCreateMode(mode) {
        const next = mode === 'category' ? 'category' : 'manual';
        shelfOrg.createMode = next;
        const dialog = document.getElementById('shelf-organizer-dialog');
        if (!dialog) return;
        dialog.querySelectorAll('[data-shelf-mode-tab]').forEach(tab => {
            const active = tab.dataset.shelfModeTab === next;
            tab.setAttribute('aria-selected', String(active));
            tab.tabIndex = active ? 0 : -1;
        });
        dialog.querySelectorAll('[data-shelf-mode-panel]').forEach(panel => {
            panel.hidden = panel.dataset.shelfModePanel !== next;
        });
    }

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

    let shelfNoticeTimer = 0;
    function showShelfNotice(message, warn = false) {
        const dialog = document.getElementById('shelf-organizer-dialog');
        const el = dialog?.querySelector('[data-shelf-notice]');
        if (!el || !dialog?.open) {
            toast(message, null, '', warn);
            return;
        }
        el.textContent = message;
        el.classList.toggle('is-warn', Boolean(warn));
        el.hidden = false;
        clearTimeout(shelfNoticeTimer);
        shelfNoticeTimer = setTimeout(() => { el.hidden = true; }, 4500);
    }

    function placeBookOnShelf(movieId, targetIndex = null, {allowMove = false} = {}) {
        const id = Number(movieId);
        if (!id) return;
        const owners = ownerMapExcluding(shelfOrg.selectedId);
        const other = owners.get(id);
        if (other && !allowMove && !shelfOrg.pendingMoves.has(id)) {
            const film = shelfOrg.movies.find(m => m.id === id);
            showShelfNotice(
                t('"{title}" is already on "{shelf}". Remove it there or click Move to relocate it here.', {
                    title: film?.title || '',
                    shelf: other.shelfName
                }),
                true
            );
            return;
        }
        if (other && allowMove) {
            shelfOrg.pendingMoves.add(id);
        }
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
        const capacityEl = dialog.querySelector('[data-shelf-capacity]');
        const listEl = dialog.querySelector('[data-shelf-list]');
        const listEmpty = dialog.querySelector('[data-shelf-list-empty]');
        const catListEl = dialog.querySelector('[data-shelf-category-list]');
        const catEmptyEl = dialog.querySelector('[data-shelf-category-empty]');
        const catCreateBtn = dialog.querySelector('[data-shelf-auto-create]');
        const detailEmpty = dialog.querySelector('[data-shelf-detail-empty]');
        const editorPane = dialog.querySelector('[data-shelf-editor]');
        const renameInput = dialog.querySelector('#edit-shelf-name');
        const selCountEl = dialog.querySelector('[data-shelf-selected-count]');
        const selListEl = dialog.querySelector('[data-shelf-selected-list]');
        const rackEl = dialog.querySelector('[data-bookshelf-rack]');
        const plaqueEl = dialog.querySelector('[data-bookshelf-plaque]');
        const pickerEl = dialog.querySelector('[data-shelf-movie-picker]');
        const unplacedBtn = dialog.querySelector('[data-shelf-only-unplaced]');

        if (capacityEl) {
            capacityEl.textContent = `${shelfOrg.shelves.length} / ${shelfOrg.maxShelves}`;
        }

        if (catListEl) {
            const cats = shelfOrg.categories || [];
            const hasAssignable = cats.some(c => c.matching_unplaced > 0);
            if (catEmptyEl) catEmptyEl.hidden = hasAssignable;
            const singleSelected = shelfOrg.selectedGenres.size === 1;
            catListEl.replaceChildren(...cats.map(cat => {
                const picked = shelfOrg.selectedGenres.has(cat.key);
                const disabled = cat.matching_unplaced <= 0;
                const countShown = disabled
                    ? 0
                    : (singleSelected && picked ? cat.matching_unplaced : (cat.primary_unplaced || cat.matching_unplaced));
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'shelf-category-chip' + (picked ? ' is-selected' : '') + (disabled ? ' is-empty' : '');
                btn.disabled = disabled;
                btn.setAttribute('aria-pressed', String(picked));
                const labelSpan = document.createElement('span');
                labelSpan.textContent = cat.label;
                const badge = document.createElement('small');
                badge.textContent = disabled ? t('Already shelved') : String(countShown);
                btn.append(labelSpan, badge);
                btn.addEventListener('click', () => {
                    if (disabled) return;
                    if (shelfOrg.selectedGenres.has(cat.key)) {
                        shelfOrg.selectedGenres.delete(cat.key);
                    } else {
                        shelfOrg.selectedGenres.add(cat.key);
                    }
                    renderShelfOrganizer();
                });
                return btn;
            }));
            if (catCreateBtn) {
                const n = shelfOrg.selectedGenres.size;
                catCreateBtn.disabled = n === 0;
                catCreateBtn.textContent = n === 0
                    ? t('Create genre shelves')
                    : (n === 1 ? t('Create 1 genre shelf') : t('Create {count} genre shelves', {count: n}));
            }
        }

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
                        const res = await postJson(`/shelves/${sh.id}/movies`, {movie_ids: nextIds, move: sh.kind === 'genre'});
                        applyShelfPayload(res);
                        const activeNow = shelfOrg.shelves.find(s => s.id === shelfOrg.selectedId);
                        if (activeNow) {
                            shelfOrg.draftIds = [...(activeNow.movie_ids || [])];
                            shelfOrg.pendingMoves.clear();
                            shelfOrg.dirty = false;
                        }
                        renderShelfOrganizer();
                        showShelfNotice(t('Shelf saved.'));
                        refreshLibrary();
                    } catch (err) { showShelfNotice(err.message, true); }
                });

                const pickBtn = document.createElement('button');
                pickBtn.type = 'button';
                pickBtn.className = 'shelf-org-pick';
                const titleRow = document.createElement('span');
                titleRow.className = 'shelf-org-title-row';
                const nameSpan = document.createElement('strong');
                nameSpan.textContent = sh.name;
                titleRow.append(nameSpan);
                if (sh.kind === 'genre') {
                    const kindBadge = document.createElement('span');
                    kindBadge.className = 'shelf-kind-badge';
                    kindBadge.textContent = t('Genre');
                    titleRow.append(kindBadge);
                }
                const countSmall = document.createElement('small');
                countSmall.textContent = t(sh.count === 1 ? '{count} film' : '{count} films', {count: sh.count});
                pickBtn.append(titleRow, countSmall);
                pickBtn.addEventListener('click', () => {
                    shelfOrg.selectedId = sh.id;
                    shelfOrg.draftIds = [...(sh.movie_ids || [])];
                    shelfOrg.pendingMoves.clear();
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
                        applyShelfPayload(res);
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
                        applyShelfPayload(res);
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
                        shelfOrg.pendingMoves.delete(m.id);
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

        const owners = ownerMapExcluding(shelfOrg.selectedId);
        const isGenreShelf = active.kind === 'genre';
        const ruleNoteEl = dialog.querySelector('[data-shelf-rule-note]');
        if (ruleNoteEl) {
            ruleNoteEl.textContent = isGenreShelf
                ? t('Genre shelf rule: Each film can belong to at most 1 genre shelf. Remove it from its current genre shelf or click Move to relocate it here.')
                : t('Custom shelf: Add any film freely — being on a genre shelf or another custom shelf will not block it.');
        }
        const selectedSet = new Set(shelfOrg.draftIds);
        const freeCount = shelfOrg.movies.filter(m => !owners.has(m.id) && !selectedSet.has(m.id)).length;
        if (unplacedBtn) {
            unplacedBtn.hidden = !isGenreShelf;
            unplacedBtn.textContent = t('Unplaced ({count})', {count: freeCount});
            unplacedBtn.setAttribute('aria-pressed', String(shelfOrg.onlyUnplaced));
            unplacedBtn.classList.toggle('is-active', shelfOrg.onlyUnplaced);
        }

        if (pickerEl) {
            const q = foldTitle(shelfOrg.query.trim());
            const filtered = shelfOrg.movies.filter(m => {
                if (q && !foldTitle(m.search_title || m.title).includes(q)) return false;
                if (shelfOrg.onlyUnplaced && owners.has(m.id) && !selectedSet.has(m.id)) return false;
                return true;
            });
            if (!filtered.length) {
                const msg = document.createElement('p');
                msg.className = 'shelf-organizer-hint';
                msg.textContent = t('No matching unplaced films.');
                pickerEl.replaceChildren(msg);
                return;
            }
            pickerEl.replaceChildren(...filtered.slice(0, 160).map(m => {
                const picked = selectedSet.has(m.id);
                const owner = owners.get(m.id) || null;
                const lockedOther = Boolean(owner) && !picked;
                const willMove = Boolean(owner) && picked && shelfOrg.pendingMoves.has(m.id);

                const cardEl = document.createElement(lockedOther ? 'div' : 'button');
                if (!lockedOther) cardEl.type = 'button';
                cardEl.className = 'shelf-picker-card'
                    + (picked ? ' is-picked' : '')
                    + (lockedOther ? ' is-in-other-shelf' : '')
                    + (willMove ? ' is-pending-move' : '');

                if (!lockedOther) {
                    cardEl.draggable = true;
                    cardEl.setAttribute('aria-pressed', String(picked));
                    cardEl.setAttribute('aria-label', picked ? t('Remove from shelf') : t('Add to shelf'));
                    cardEl.addEventListener('dragstart', event => {
                        shelfOrg.dragMovieId = m.id;
                        cardEl.classList.add('is-dragging');
                        event.dataTransfer?.setData('text/plain', String(m.id));
                        if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copyMove';
                    });
                    cardEl.addEventListener('dragend', () => {
                        shelfOrg.dragMovieId = null;
                        cardEl.classList.remove('is-dragging');
                        rackEl?.classList.remove('is-drag-over');
                    });
                }

                if (m.poster_path) {
                    const img = document.createElement('img');
                    img.src = m.poster_path;
                    img.alt = '';
                    img.loading = 'lazy';
                    img.draggable = false;
                    cardEl.append(img);
                } else {
                    const ph = document.createElement('span');
                    ph.className = 'shelf-picker-ph';
                    ph.textContent = '◈';
                    cardEl.append(ph);
                }
                const info = document.createElement('div');
                const strong = document.createElement('strong');
                strong.textContent = m.title;
                const meta = document.createElement('small');
                meta.textContent = m.year ? String(m.year) : t('Year unknown');
                info.append(strong, meta);
                if (lockedOther) {
                    const badge = document.createElement('span');
                    badge.className = 'shelf-picker-owner-badge';
                    badge.textContent = `🔒 ${owner.shelfName}`;
                    info.append(badge);
                } else if (willMove) {
                    const badge = document.createElement('span');
                    badge.className = 'shelf-picker-owner-badge is-moving';
                    badge.textContent = `⇄ ${t('Will move')}`;
                    info.append(badge);
                }
                cardEl.append(info);

                if (lockedOther) {
                    const moveBtn = document.createElement('button');
                    moveBtn.type = 'button';
                    moveBtn.className = 'shelf-picker-move-btn';
                    moveBtn.textContent = t('Move');
                    moveBtn.setAttribute('aria-label', `${t('Move')}: ${m.title}`);
                    moveBtn.addEventListener('click', event => {
                        event.stopPropagation();
                        placeBookOnShelf(m.id, null, {allowMove: true});
                    });
                    cardEl.append(moveBtn);
                    cardEl.addEventListener('click', () => {
                        showShelfNotice(
                            t('"{title}" is already on "{shelf}". Remove it there or click Move to relocate it here.', {
                                title: m.title,
                                shelf: owner.shelfName
                            }),
                            true
                        );
                    });
                } else {
                    const mark = document.createElement('i');
                    mark.className = 'shelf-picker-mark';
                    mark.textContent = picked ? '✓' : '+';
                    cardEl.append(mark);
                    cardEl.addEventListener('click', () => {
                        if (selectedSet.has(m.id)) {
                            shelfOrg.draftIds = shelfOrg.draftIds.filter(x => x !== m.id);
                            shelfOrg.pendingMoves.delete(m.id);
                            shelfOrg.dirty = true;
                            shelfOrg.justPlacedId = null;
                            renderShelfOrganizer();
                        } else {
                            placeBookOnShelf(m.id);
                        }
                    });
                }
                return cardEl;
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
            applyShelfPayload(data);
            shelfOrg.movies = data.movies || [];
            const wanted = presetId && shelfOrg.shelves.find(s => s.id === presetId)
                ? presetId
                : (shelfOrg.shelves.find(s => s.id === shelfOrg.selectedId)?.id || shelfOrg.shelves[0]?.id || null);
            shelfOrg.selectedId = wanted;
            const active = shelfOrg.shelves.find(s => s.id === wanted);
            shelfOrg.draftIds = active ? [...(active.movie_ids || [])] : [];
            shelfOrg.pendingMoves.clear();
            shelfOrg.dirty = false;
            shelfOrg.justPlacedId = null;
            setShelfCreateMode(shelfOrg.createMode);
            renderShelfOrganizer();
        } catch (err) {
            toast(err.message || t('Something went wrong. Please try again.'), null, '', true);
        }
    }

    function bindShelfOrganizerDialog() {
        const shelfDialogEl = document.getElementById('shelf-organizer-dialog');
        if (!shelfDialogEl || shelfDialogEl.dataset.mmlBound === '1') return;
        shelfDialogEl.dataset.mmlBound = '1';
        if (!('closedBy' in HTMLDialogElement.prototype)) {
            const outside = event => {
                const r = shelfDialogEl.getBoundingClientRect();
                return event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom;
            };
            let pressedOutside = false;
            shelfDialogEl.addEventListener('pointerdown', event => { pressedOutside = outside(event); });
            shelfDialogEl.addEventListener('pointerup', event => {
                if (pressedOutside && outside(event)) shelfDialogEl.close();
            });
        }

        const modeTabs = [...shelfDialogEl.querySelectorAll('[data-shelf-mode-tab]')];
        modeTabs.forEach((tab, idx) => {
            tab.addEventListener('click', () => setShelfCreateMode(tab.dataset.shelfModeTab));
            tab.addEventListener('keydown', event => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                event.preventDefault();
                const nextIdx = event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                        ? modeTabs.length - 1
                        : (idx + (event.key === 'ArrowRight' ? 1 : -1) + modeTabs.length) % modeTabs.length;
                const nextTab = modeTabs[nextIdx];
                if (nextTab) {
                    setShelfCreateMode(nextTab.dataset.shelfModeTab);
                    nextTab.focus();
                }
            });
        });

        shelfDialogEl.querySelector('[data-shelf-cat-all]')?.addEventListener('click', () => {
            const existingNames = new Set(shelfOrg.shelves.map(s => s.name.trim().toLowerCase()));
            let slotsLeft = Math.max(0, shelfOrg.maxShelves - shelfOrg.shelves.length);
            shelfOrg.selectedGenres.clear();
            for (const cat of shelfOrg.categories) {
                if (cat.primary_unplaced <= 0) continue;
                const isExisting = existingNames.has(cat.label.trim().toLowerCase());
                if (isExisting || slotsLeft > 0) {
                    shelfOrg.selectedGenres.add(cat.key);
                    if (!isExisting) slotsLeft--;
                }
            }
            if (shelfOrg.selectedGenres.size === 0) {
                for (const cat of shelfOrg.categories) {
                    if (cat.matching_unplaced > 0 && slotsLeft > 0) {
                        shelfOrg.selectedGenres.add(cat.key);
                        slotsLeft--;
                        break;
                    }
                }
            }
            renderShelfOrganizer();
        });
        shelfDialogEl.querySelector('[data-shelf-cat-clear]')?.addEventListener('click', () => {
            shelfOrg.selectedGenres.clear();
            renderShelfOrganizer();
        });
        const autoCreateBtn = shelfDialogEl.querySelector('[data-shelf-auto-create]');
        autoCreateBtn?.addEventListener('click', async () => {
            const genres = [...shelfOrg.selectedGenres];
            if (!genres.length) return;
            autoCreateBtn.disabled = true;
            try {
                const res = await postJson('/shelves/auto-categorize', {genres});
                shelfOrg.selectedGenres.clear();
                applyShelfPayload(res);
                shelfOrg.selectedId = res.first_shelf_id || shelfOrg.shelves[0]?.id || null;
                const active = shelfOrg.shelves.find(s => s.id === shelfOrg.selectedId);
                shelfOrg.draftIds = active ? [...(active.movie_ids || [])] : [];
                shelfOrg.pendingMoves.clear();
                shelfOrg.dirty = false;
                renderShelfOrganizer();
                showShelfNotice(t('Shelves created: {shelves}, films placed: {films}.', {
                    shelves: res.created_count || genres.length,
                    films: res.assigned_count || 0
                }));
                refreshLibrary();
            } catch (err) {
                showShelfNotice(err.message, true);
            } finally {
                renderShelfOrganizer();
            }
        });

        shelfDialogEl.querySelector('[data-shelf-only-unplaced]')?.addEventListener('click', () => {
            shelfOrg.onlyUnplaced = !shelfOrg.onlyUnplaced;
            renderShelfOrganizer();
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
                applyShelfPayload(res);
                shelfOrg.selectedId = res.shelf?.id || shelfOrg.shelves[shelfOrg.shelves.length - 1]?.id || null;
                shelfOrg.draftIds = [...(res.shelf?.movie_ids || [])];
                shelfOrg.pendingMoves.clear();
                shelfOrg.dirty = false;
                renderShelfOrganizer();
                showShelfNotice(t('Shelf created.'));
                refreshLibrary();
            } catch (err) { showShelfNotice(err.message, true); }
        });
        const renameForm = shelfDialogEl.querySelector('[data-shelf-rename-form]');
        renameForm?.addEventListener('submit', async event => {
            event.preventDefault();
            if (!shelfOrg.selectedId) return;
            const name = (renameForm.elements.name?.value || '').trim();
            if (!name) return;
            try {
                const res = await postJson(`/shelves/${shelfOrg.selectedId}/rename`, {name});
                applyShelfPayload(res);
                renderShelfOrganizer();
                showShelfNotice(t('Shelf saved.'));
                refreshLibrary();
            } catch (err) { showShelfNotice(err.message, true); }
        });
        const deleteBtn = shelfDialogEl.querySelector('[data-shelf-delete]');
        deleteBtn?.addEventListener('click', async () => {
            if (!shelfOrg.selectedId) return;
            try {
                const res = await postJson(`/shelves/${shelfOrg.selectedId}/delete`, {});
                applyShelfPayload(res);
                shelfOrg.selectedId = shelfOrg.shelves[0]?.id || null;
                const active = shelfOrg.shelves.find(s => s.id === shelfOrg.selectedId);
                shelfOrg.draftIds = active ? [...(active.movie_ids || [])] : [];
                shelfOrg.pendingMoves.clear();
                renderShelfOrganizer();
                showShelfNotice(t('Shelf deleted.'));
                refreshLibrary();
            } catch (err) { showShelfNotice(err.message, true); }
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
                const res = await postJson(`/shelves/${shelfOrg.selectedId}/movies`, {
                    movie_ids: shelfOrg.draftIds,
                    move: shelfOrg.pendingMoves.size > 0
                });
                applyShelfPayload(res);
                const active = shelfOrg.shelves.find(s => s.id === shelfOrg.selectedId);
                shelfOrg.draftIds = active ? [...(active.movie_ids || [])] : [];
                shelfOrg.pendingMoves.clear();
                shelfOrg.dirty = false;
                renderShelfOrganizer();
                showShelfNotice(t('Shelf saved.'));
                refreshLibrary();
            } catch (err) {
                showShelfNotice(err.message, true);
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
            if (!cards.length || attempts++ >= 90) return;
            metadataController = new AbortController();
            const ids = new URLSearchParams();
            cards.slice(0, 36).forEach(card => ids.append('id', card.dataset.movieId));
            try {
                const response = await window.MovieListHTTP.fetch('/api/library/metadata?' + ids, {signal: metadataController.signal});
                if (!response.ok) return;
                const data = await response.json();
                if (epoch !== metadataEpoch || data.language !== document.documentElement.lang) return;
                let changedAny = false;
                for (const movie of data.movies) {
                    const card = document.querySelector(`.movie-card[data-movie-id="${movie.id}"]`);
                    if (!card) continue;
                    const wasPending = card.dataset.metadataPending === '1';
                    const isStillPending = Boolean(movie.pending);
                    card.dataset.metadataPending = isStillPending ? '1' : '0';
                    card.dataset.title = movie.search_title;
                    const heading = card.querySelector('h2');
                    if (heading) {
                        const titleTarget = heading.querySelector('a') || heading;
                        if (titleTarget.textContent !== movie.title) changedAny = true;
                        heading.title = movie.title;
                        titleTarget.textContent = movie.title;
                    }
                    const spineTitle = card.querySelector('.shelf-spine-title');
                    if (spineTitle && spineTitle.textContent !== movie.title) {
                        spineTitle.textContent = movie.title;
                        changedAny = true;
                    }
                    if (movie.year) {
                        const cardYear = card.querySelector('.card-year');
                        if (cardYear && cardYear.textContent !== String(movie.year)) {
                            cardYear.textContent = String(movie.year);
                            changedAny = true;
                        }
                        const spineFootYear = card.querySelector('.shelf-spine-foot > span:last-child');
                        if (spineFootYear && !spineFootYear.classList.contains('shelf-spine-star') && spineFootYear.textContent !== String(movie.year)) {
                            spineFootYear.textContent = String(movie.year);
                            changedAny = true;
                        }
                    }
                    if (movie.poster_url) {
                        const posterWrap = card.querySelector('.movie-card-poster-wrapper');
                        let posterImg = card.querySelector('.movie-card-poster');
                        if (!posterImg && posterWrap) {
                            const placeholder = posterWrap.querySelector('.poster-placeholder');
                            posterImg = document.createElement('img');
                            posterImg.className = 'movie-card-poster';
                            posterImg.width = 96;
                            posterImg.height = 144;
                            posterImg.loading = 'lazy';
                            posterImg.decoding = 'async';
                            posterImg.alt = t('Poster for {title}', {title: movie.title});
                            posterImg.src = movie.poster_url;
                            if (placeholder) placeholder.replaceWith(posterImg);
                            else (posterWrap.querySelector('.poster-link') || posterWrap).prepend(posterImg);
                            changedAny = true;
                        } else if (posterImg) {
                            posterImg.alt = t('Poster for {title}', {title: movie.title});
                            if (posterImg.getAttribute('src') !== movie.poster_url) {
                                posterImg.src = movie.poster_url;
                                changedAny = true;
                            }
                        }
                        const spineFace = card.querySelector('.shelf-spine-face');
                        if (spineFace) {
                            spineFace.classList.add('has-spine-art');
                            let spineArt = spineFace.querySelector('.shelf-spine-art');
                            if (!spineArt) {
                                spineArt = document.createElement('img');
                                spineArt.className = 'shelf-spine-art';
                                spineArt.alt = '';
                                spineArt.loading = 'lazy';
                                spineArt.decoding = 'async';
                                spineArt.src = movie.poster_url;
                                spineFace.prepend(spineArt);
                                changedAny = true;
                            } else if (spineArt.getAttribute('src') !== movie.poster_url) {
                                spineArt.src = movie.poster_url;
                                changedAny = true;
                            }
                        }
                        let auraImg = card.querySelector('.shelf-color-aura img');
                        if (!auraImg) {
                            const aura = document.createElement('div');
                            aura.className = 'shelf-color-aura';
                            aura.setAttribute('aria-hidden', 'true');
                            auraImg = document.createElement('img');
                            auraImg.alt = '';
                            auraImg.loading = 'lazy';
                            auraImg.decoding = 'async';
                            auraImg.src = movie.poster_url;
                            aura.appendChild(auraImg);
                            card.prepend(aura);
                        } else if (auraImg.getAttribute('src') !== movie.poster_url) {
                            auraImg.src = movie.poster_url;
                        }
                    } else {
                        const poster = card.querySelector('.movie-card-poster');
                        if (poster) poster.alt = t('Poster for {title}', {title: movie.title});
                    }
                    if (movie.score_percent != null) {
                        const posterWrap = card.querySelector('.movie-card-poster-wrapper');
                        if (posterWrap && !posterWrap.querySelector('.tmdb-score')) {
                            const badge = document.createElement('span');
                            badge.className = 'tmdb-score tmdb-score-sm ' + (movie.score_percent >= 70 ? 'score-high' : 'score-mid');
                            badge.title = t('TMDB score');
                            badge.textContent = String(movie.score_percent);
                            posterWrap.appendChild(badge);
                        }
                    }
                    const remove = card.querySelector('[data-delete] button');
                    if (remove) remove.setAttribute('aria-label', t('Remove {title}', {title: movie.title}));
                    const note = card.querySelector('.card-note-link');
                    if (note) note.setAttribute('aria-label', t('View note for {title}', {title: movie.title}));
                    const bgSrc = movie.backdrop_url || movie.poster_url;
                    if (bgSrc) {
                        card.classList.add('has-shelf-backdrop');
                        let backdropImg = card.querySelector('.shelf-card-backdrop-img');
                        if (!backdropImg) {
                            const wrap = document.createElement('div');
                            wrap.className = 'shelf-card-backdrop';
                            wrap.setAttribute('aria-hidden', 'true');
                            backdropImg = document.createElement('img');
                            backdropImg.className = 'shelf-card-backdrop-img' + (movie.backdrop_url ? '' : ' is-poster-fallback');
                            backdropImg.alt = '';
                            backdropImg.loading = 'lazy';
                            backdropImg.decoding = 'async';
                            wrap.appendChild(backdropImg);
                            card.prepend(wrap);
                        }
                        if (backdropImg.getAttribute('src') !== bgSrc) {
                            backdropImg.src = bgSrc;
                            changedAny = true;
                        }
                        backdropImg.classList.toggle('is-poster-fallback', !movie.backdrop_url);
                    }
                    if (wasPending && !isStillPending) changedAny = true;
                }
                if (changedAny) window.MovieListCinema?.invalidateCaches?.();
                const remaining = document.querySelectorAll('.movie-card[data-metadata-pending="1"]').length;
                if (remaining > 0) metadataTimer = setTimeout(update, 1600);
            } catch (_) {
                // Background enrichment is optional; saved films remain usable offline.
            }
        }
        metadataTimer = setTimeout(update, 500);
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
        const isWatchedAdd = form.matches('[data-add-movie]') && (form.action.includes('watched') || data.get('status') === 'Watched');
        const isWatchedToggle = form.action.includes('/status/') && data.get('value') === 'Watched';
        if ((isWatchedAdd || isWatchedToggle) && isArchiveModeActive()) {
            data.set('dateless', '1');
        }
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
                document.dispatchEvent(new CustomEvent("library-movie-added", {detail: {tmdbId: movieId, id: result.id, restoreFocus, status: result.status, editUrl: result.edit_url}}));
                if (result.created && result.status === 'Watched') {
                    notifyWatchedMovie(result.id, result.title || '', result.watched_date);
                } else {
                    toast(result.created ? t('Added to Want to Watch.') : t('✓ In your library.'));
                }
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
                        if (cardEl) cardEl.dataset.favorite = isFav ? '1' : '0';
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
                        if (cardEl) cardEl.dataset.status = result.status;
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
                        if (isWatched) {
                            const cardTitle = cardEl?.querySelector('h2 a, .card-title')?.textContent?.trim() || '';
                            notifyWatchedMovie(result.id, cardTitle, result.watched_date);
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
                        if (result.status === 'Watched') {
                            const h1Title = document.querySelector('h1')?.textContent?.trim() || '';
                            notifyWatchedMovie(result.id, h1Title, result.watched_date);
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
                document.querySelectorAll('.stats-grid a[data-stat-filter], [data-library-filter-link]').forEach(link => {
                    const target = new URL(link.href, location.origin);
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
    initShelfScrollHints();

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
            if (window.MovieListCinema?.softNavigate) {
                window.MovieListCinema.softNavigate(target.href, {
                    preview: {title: results[index].label || ''}
                });
            } else {
                location.assign(target);
            }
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
            if (window.MovieListCinema?.softNavigate) {
                window.MovieListCinema.softNavigate(target.href, {
                    preview: {title: item.label || '', poster: item.image || ''}
                });
            } else {
                location.assign(target);
            }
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

    /* ── Custom Obsidian & Gold Date Picker ─────────────────────────────── */
    function cdpLang() {
        return (document.documentElement.lang || 'en').toLowerCase().slice(0, 2);
    }

    function cdpMonths() {
        try {
            const fmt = new Intl.DateTimeFormat(cdpLang(), {month: 'long'});
            return Array.from({length: 12}, (_, i) => {
                const s = fmt.format(new Date(2026, i, 15));
                return s.charAt(0).toUpperCase() + s.slice(1);
            });
        } catch (_) {
            return ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
        }
    }

    function cdpDays() {
        try {
            const fmt = new Intl.DateTimeFormat(cdpLang(), {weekday: 'short'});
            return Array.from({length: 7}, (_, i) => fmt.format(new Date(2026, 0, 5 + i)).replace(/\.$/, '').slice(0, 2));
        } catch (_) {
            return ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
        }
    }

    function cdpPad(n) {
        return String(n).padStart(2, '0');
    }

    function cdpIso(y, m, d) {
        return `${y}-${cdpPad(m + 1)}-${cdpPad(d)}`;
    }

    function cdpTodayParts() {
        const now = new Date();
        return {y: now.getFullYear(), m: now.getMonth(), d: now.getDate(), iso: cdpIso(now.getFullYear(), now.getMonth(), now.getDate())};
    }

    function cdpParseIso(raw) {
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(raw || '').trim());
        if (!match) return null;
        const y = Number(match[1]);
        const m = Number(match[2]) - 1;
        const d = Number(match[3]);
        const check = new Date(y, m, d);
        if (check.getFullYear() !== y || check.getMonth() !== m || check.getDate() !== d) return null;
        return {y, m, d, iso: `${match[1]}-${match[2]}-${match[3]}`};
    }

    function cdpFormatHuman(iso) {
        const parsed = cdpParseIso(iso);
        if (!parsed) return '';
        try {
            return new Intl.DateTimeFormat(cdpLang(), {day: 'numeric', month: 'short', year: 'numeric'}).format(new Date(parsed.y, parsed.m, parsed.d));
        } catch (_) {
            return iso;
        }
    }

    function syncCinemaDateField(field, value) {
        if (!field) return;
        const input = field.querySelector('[data-cinema-date-input]');
        const trigger = field.querySelector('[data-cinema-date-open]');
        const label = field.querySelector('[data-cinema-date-label]');
        const clearBtn = field.querySelector('[data-cinema-date-clear]');
        const clean = cdpParseIso(value)?.iso || '';
        if (input && input.value !== clean) {
            input.value = clean;
            input.dispatchEvent(new Event('change', {bubbles: true}));
        }
        const tt = m => (window.MovieListI18n ? window.MovieListI18n.t(m) : m);
        const placeholder = label?.dataset.placeholder || tt('Choose date…');
        if (label) label.textContent = clean ? cdpFormatHuman(clean) : placeholder;
        if (trigger) trigger.classList.toggle('has-value', Boolean(clean));
        if (clearBtn) clearBtn.hidden = !clean;
    }

    function hydrateCinemaDateFields(root = document) {
        root.querySelectorAll('[data-cinema-date-field]').forEach(field => {
            const input = field.querySelector('[data-cinema-date-input]');
            syncCinemaDateField(field, input?.value || '');
        });
    }

    const cdpState = {field: null, viewYear: 2026, viewMonth: 0, selectedIso: ''};

    function renderCinemaDateDialog() {
        const dialog = document.getElementById('cinema-date-dialog');
        if (!dialog) return;
        const tt = m => (window.MovieListI18n ? window.MovieListI18n.t(m) : m);
        const curLang = cdpLang();
        const months = cdpMonths();
        const days = cdpDays();
        const today = cdpTodayParts();

        const readout = dialog.querySelector('[data-cdp-readout]');
        if (readout) {
            readout.textContent = cdpState.selectedIso
                ? cdpFormatHuman(cdpState.selectedIso)
                : tt('No date selected');
        }

        const monthSel = dialog.querySelector('[data-cdp-month]');
        if (monthSel && (monthSel.options.length !== 12 || monthSel.dataset.cdpLang !== curLang)) {
            monthSel.dataset.cdpLang = curLang;
            monthSel.replaceChildren();
            months.forEach((name, idx) => {
                const opt = document.createElement('option');
                opt.value = String(idx);
                opt.textContent = name;
                monthSel.appendChild(opt);
            });
        }
        if (monthSel) monthSel.value = String(cdpState.viewMonth);

        const yearSel = dialog.querySelector('[data-cdp-year]');
        if (yearSel && yearSel.options.length === 0) {
            for (let yr = today.y; yr >= 1920; yr--) {
                const opt = document.createElement('option');
                opt.value = String(yr);
                opt.textContent = String(yr);
                yearSel.appendChild(opt);
            }
        }
        if (yearSel) yearSel.value = String(cdpState.viewYear);

        const nextBtn = dialog.querySelector('[data-cdp-next]');
        if (nextBtn) {
            nextBtn.disabled = (cdpState.viewYear > today.y) || (cdpState.viewYear === today.y && cdpState.viewMonth >= today.m);
        }

        const weekRow = dialog.querySelector('[data-cdp-weekdays]');
        if (weekRow && (weekRow.childElementCount !== 7 || weekRow.dataset.cdpLang !== curLang)) {
            weekRow.dataset.cdpLang = curLang;
            weekRow.replaceChildren();
            weekRow.replaceChildren();
            days.forEach(d => {
                const span = document.createElement('span');
                span.textContent = d;
                weekRow.appendChild(span);
            });
        }

        const grid = dialog.querySelector('[data-cdp-grid]');
        if (!grid) return;
        grid.replaceChildren();
        const firstDay = new Date(cdpState.viewYear, cdpState.viewMonth, 1);
        const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
        const daysInMonth = new Date(cdpState.viewYear, cdpState.viewMonth + 1, 0).getDate();
        const frag = document.createDocumentFragment();
        for (let i = 0; i < startOffset; i++) {
            const pad = document.createElement('span');
            pad.className = 'cdp-pad';
            pad.setAttribute('aria-hidden', 'true');
            frag.appendChild(pad);
        }
        for (let d = 1; d <= daysInMonth; d++) {
            const iso = cdpIso(cdpState.viewYear, cdpState.viewMonth, d);
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'cdp-day';
            btn.textContent = String(d);
            btn.dataset.cdpDay = iso;
            const isFuture = iso > today.iso;
            if (iso === today.iso) btn.classList.add('is-today');
            if (iso === cdpState.selectedIso) {
                btn.classList.add('is-selected');
                btn.setAttribute('aria-selected', 'true');
            }
            if (isFuture) btn.disabled = true;
            frag.appendChild(btn);
        }
        grid.appendChild(frag);
    }

    function openCinemaDateDialog(field) {
        const dialog = document.getElementById('cinema-date-dialog');
        if (!dialog || !field) return;
        const input = field.querySelector('[data-cinema-date-input]');
        const parsed = cdpParseIso(input?.value || '');
        const today = cdpTodayParts();
        cdpState.field = field;
        cdpState.selectedIso = parsed ? parsed.iso : '';
        cdpState.viewYear = parsed ? Math.min(parsed.y, today.y) : today.y;
        cdpState.viewMonth = parsed ? parsed.m : today.m;
        renderCinemaDateDialog();
        if (!dialog.open) dialog.showModal();
    }

    function bindCinemaDateDialogOnce() {
        const dialog = document.getElementById('cinema-date-dialog');
        if (!dialog || dialog.dataset.cdpBound) return;
        dialog.dataset.cdpBound = '1';

        dialog.addEventListener('click', event => {
            if (event.target === dialog) {
                const r = dialog.getBoundingClientRect();
                const inside = r.top <= event.clientY && event.clientY <= r.bottom && r.left <= event.clientX && event.clientX <= r.right;
                if (!inside) dialog.close();
                return;
            }
            const btn = event.target.closest('button');
            if (!btn) return;
            if (btn.hasAttribute('data-cdp-close')) {
                dialog.close();
                return;
            }
            if (btn.hasAttribute('data-cdp-prev')) {
                if (cdpState.viewMonth === 0) {
                    if (cdpState.viewYear > 1920) { cdpState.viewYear--; cdpState.viewMonth = 11; }
                } else {
                    cdpState.viewMonth--;
                }
                renderCinemaDateDialog();
                return;
            }
            if (btn.hasAttribute('data-cdp-next')) {
                const today = cdpTodayParts();
                if (cdpState.viewYear < today.y || (cdpState.viewYear === today.y && cdpState.viewMonth < today.m)) {
                    if (cdpState.viewMonth === 11) { cdpState.viewYear++; cdpState.viewMonth = 0; }
                    else { cdpState.viewMonth++; }
                    renderCinemaDateDialog();
                }
                return;
            }
            if (btn.dataset.cdpQuick) {
                const mode = btn.dataset.cdpQuick;
                let picked = '';
                if (mode === 'today') {
                    picked = cdpTodayParts().iso;
                } else if (mode === 'yesterday') {
                    const yest = new Date();
                    yest.setDate(yest.getDate() - 1);
                    picked = cdpIso(yest.getFullYear(), yest.getMonth(), yest.getDate());
                }
                syncCinemaDateField(cdpState.field, picked);
                dialog.close();
                cdpState.field?.querySelector('[data-cinema-date-open]')?.focus();
                return;
            }
            if (btn.dataset.cdpDay && !btn.disabled) {
                syncCinemaDateField(cdpState.field, btn.dataset.cdpDay);
                dialog.close();
                cdpState.field?.querySelector('[data-cinema-date-open]')?.focus();
            }
        });

        dialog.querySelector('[data-cdp-month]')?.addEventListener('change', event => {
            cdpState.viewMonth = Number(event.target.value) || 0;
            const today = cdpTodayParts();
            if (cdpState.viewYear === today.y && cdpState.viewMonth > today.m) cdpState.viewMonth = today.m;
            renderCinemaDateDialog();
        });
        dialog.querySelector('[data-cdp-year]')?.addEventListener('change', event => {
            cdpState.viewYear = Number(event.target.value) || cdpTodayParts().y;
            const today = cdpTodayParts();
            if (cdpState.viewYear === today.y && cdpState.viewMonth > today.m) cdpState.viewMonth = today.m;
            renderCinemaDateDialog();
        });
    }

    document.addEventListener('click', event => {
        const openBtn = event.target.closest('[data-cinema-date-open]');
        if (openBtn) {
            openCinemaDateDialog(openBtn.closest('[data-cinema-date-field]'));
            return;
        }
        const clearBtn = event.target.closest('[data-cinema-date-clear]');
        if (clearBtn) {
            const field = clearBtn.closest('[data-cinema-date-field]');
            syncCinemaDateField(field, '');
            field?.querySelector('[data-cinema-date-open]')?.focus();
        }
    });

    bindCinemaDateDialogOnce();
    hydrateCinemaDateFields();

    /* ----------------------------------------------------------------------
       Hybrid Mobile Standard UX (Letterboxd / Apple TV style):
       - Single tap on Poster Wall / Explore cards opens film detail directly
       - Explore cards expose a subtle corner + / ✓ quick-add pill
       - Library Poster Wall & Explore expose a subtle ⋯ trigger + 380ms touch
         long-press opening the Obsidian & Gold Quick Action Sheet
       ---------------------------------------------------------------------- */
    let supportsDisplayTransitionCache;
    function canTransitionDisplay() {
        if (supportsDisplayTransitionCache !== undefined) return supportsDisplayTransitionCache;
        if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
            return false;
        }
        const probe = document.createElement('div');
        probe.style.setProperty('transition', 'display 1s allow-discrete', 'important');
        probe.style.setProperty('display', 'block');
        document.body.appendChild(probe);
        getComputedStyle(probe).display;
        probe.style.setProperty('display', 'none');
        supportsDisplayTransitionCache = getComputedStyle(probe).display === 'block';
        probe.remove();
        return supportsDisplayTransitionCache;
    }

    function supportsTopLayerExit() {
        return Boolean(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay());
    }

    async function closeTopLayerDialog(dialog) {
        if (!dialog || !dialog.open) return;
        if (!supportsTopLayerExit()) {
            dialog.setAttribute('data-closing', '');
            const animations = typeof dialog.getAnimations === 'function' ? dialog.getAnimations({subtree: true}) : [];
            if (animations.length > 0) {
                await Promise.race([
                    Promise.allSettled(animations.map(a => a.finished)),
                    new Promise(r => setTimeout(r, 2000))
                ]);
            }
            if (!dialog.hasAttribute('data-closing')) return;
            dialog.removeAttribute('data-closing');
        }
        if (dialog.open) dialog.close();
    }

    async function addCatalogMovieDirect(tmdbId, endpoint, triggerBtn = null) {
        const key = String(tmdbId || '').trim();
        if (!key || pendingMovies.has(key)) return null;
        pendingMovies.add(key);
        const prevText = triggerBtn ? triggerBtn.textContent : '';
        if (triggerBtn) {
            triggerBtn.disabled = true;
            triggerBtn.textContent = '…';
        }
        try {
            const fd = new FormData();
            fd.set('csrf_token', getCsrf());
            fd.set('movie_id', key);
            fd.set('next', location.pathname + location.search);
            if (endpoint.includes('watched') && isArchiveModeActive()) {
                fd.set('dateless', '1');
            }
            const result = await post(endpoint, fd);
            markAdded(key, result);
            document.dispatchEvent(new CustomEvent('library-movie-added', {
                detail: {
                    tmdbId: key,
                    id: result.id,
                    restoreFocus: false,
                    status: result.status,
                    editUrl: result.edit_url
                }
            }));
            if (result.created && result.status === 'Watched') {
                notifyWatchedMovie(result.id, result.title || '', result.watched_date);
            } else {
                toast(result.created ? t('Added to Want to Watch.') : t('✓ In your library.'));
            }
            return result;
        } catch (error) {
            if (triggerBtn && triggerBtn.isConnected) {
                triggerBtn.disabled = false;
                triggerBtn.textContent = prevText || '+';
            }
            if (error.name !== 'AbortError') {
                toast(error.message || t('Could not complete the request. Please try again.'), null, '', true);
            }
            return null;
        } finally {
            pendingMovies.delete(key);
        }
    }

    function createSheetRow({icon, label, sublabel = '', tone = '', href = '', onClick = null}) {
        const el = document.createElement(href ? 'a' : 'button');
        el.className = 'cas-btn' + (tone ? ` is-${tone}` : '');
        if (href) {
            el.href = href;
        } else {
            el.type = 'button';
        }
        const icoSpan = document.createElement('span');
        icoSpan.className = 'cas-btn-icon';
        icoSpan.setAttribute('aria-hidden', 'true');
        icoSpan.textContent = icon;
        const copySpan = document.createElement('span');
        copySpan.className = 'cas-btn-copy';
        const titleEl = document.createElement('strong');
        titleEl.textContent = label;
        copySpan.append(titleEl);
        if (sublabel) {
            const subEl = document.createElement('small');
            subEl.textContent = sublabel;
            copySpan.append(subEl);
        }
        const chevron = document.createElement('span');
        chevron.className = 'cas-btn-arrow';
        chevron.setAttribute('aria-hidden', 'true');
        chevron.textContent = '›';
        el.append(icoSpan, copySpan, chevron);
        if (onClick) el.addEventListener('click', onClick);
        return el;
    }

    function renderActionSheet({eyebrow, title, subtitle, poster, actions}) {
        const dialog = document.getElementById('cinema-action-sheet');
        if (!dialog) return;
        dialog.removeAttribute('data-closing');

        const posterEl = dialog.querySelector('[data-cas-poster]');
        if (posterEl) {
            posterEl.replaceChildren();
            if (poster) {
                const img = document.createElement('img');
                img.src = poster;
                img.alt = '';
                img.decoding = 'async';
                posterEl.append(img);
            } else {
                const ph = document.createElement('span');
                ph.className = 'cas-poster-ph';
                ph.textContent = '◈';
                posterEl.append(ph);
            }
        }
        const eyebrowEl = dialog.querySelector('[data-cas-eyebrow]');
        if (eyebrowEl) eyebrowEl.textContent = eyebrow;
        const titleEl = dialog.querySelector('[data-cas-title]');
        if (titleEl) titleEl.textContent = title;
        const subEl = dialog.querySelector('[data-cas-sub]');
        if (subEl) {
            subEl.textContent = subtitle;
            subEl.hidden = !subtitle;
        }
        const actionsEl = dialog.querySelector('[data-cas-actions]');
        if (actionsEl) {
            actionsEl.replaceChildren(...actions.map(createSheetRow));
        }
        if (!dialog.open) dialog.showModal();
    }

    function openLibraryActionSheet(card) {
        if (!card) return;
        const tt = m => (window.MovieListI18n ? window.MovieListI18n.t(m) : m);
        const favForm = card.querySelector('form[action^="/favorite/"]');
        const statusForm = card.querySelector('form[action^="/status/"]');
        const deleteForm = card.querySelector('form[data-delete]');
        const isFav = favForm
            ? favForm.querySelector('button')?.getAttribute('aria-pressed') === 'true'
            : card.dataset.favorite === '1';
        const isWatched = statusForm
            ? statusForm.elements.value?.value === 'Watchlist'
            : card.dataset.status === 'Watched';
        const title = card.dataset.displayTitle || card.querySelector('h2')?.textContent?.trim() || '';
        const year = card.dataset.year || '';
        const rating = card.dataset.rating || '';
        const poster = card.dataset.poster || card.querySelector('.movie-card-poster')?.getAttribute('src') || '';
        const detailUrl = card.dataset.detailUrl || card.querySelector('h2 a, .poster-link')?.getAttribute('href') || '';
        const editUrl = card.dataset.editUrl || card.querySelector('.edit-link')?.getAttribute('href') || '';
        const statusLabel = isWatched ? tt('Watched') : tt('Want to watch');
        const subtitle = [year, statusLabel, rating ? `★ ${rating}/10` : ''].filter(Boolean).join(' · ');

        const dialog = document.getElementById('cinema-action-sheet');
        const actions = [];
        if (favForm) {
            actions.push({
                icon: isFav ? '♥' : '♡',
                label: isFav ? tt('Remove from favorites') : tt('Add to favorites'),
                tone: isFav ? 'rose' : 'default',
                onClick: () => {
                    closeTopLayerDialog(dialog);
                    favForm.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
                }
            });
        }
        if (statusForm) {
            actions.push({
                icon: isWatched ? '◷' : '✓',
                label: isWatched ? tt('Move to Want to Watch') : tt('Mark as watched'),
                tone: isWatched ? 'default' : 'emerald',
                onClick: () => {
                    closeTopLayerDialog(dialog);
                    statusForm.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
                }
            });
        }
        if (editUrl) {
            actions.push({
                icon: '✎',
                label: tt('Rate & edit'),
                sublabel: tt('Rating, watched date, shelf & private note'),
                tone: 'gold',
                href: editUrl,
                onClick: () => closeTopLayerDialog(dialog)
            });
        }
        if (detailUrl) {
            actions.push({
                icon: '→',
                label: tt('Open film details'),
                href: detailUrl,
                onClick: () => closeTopLayerDialog(dialog)
            });
        }
        if (deleteForm) {
            actions.push({
                icon: '✕',
                label: tt('Remove from library'),
                tone: 'danger',
                onClick: () => {
                    closeTopLayerDialog(dialog);
                    deleteForm.dispatchEvent(new Event('submit', {bubbles: true, cancelable: true}));
                }
            });
        }

        renderActionSheet({
            eyebrow: tt('FROM YOUR LIBRARY'),
            title,
            subtitle,
            poster,
            actions
        });
    }

    function openDiscoveryActionSheet(card) {
        if (!card) return;
        const tt = m => (window.MovieListI18n ? window.MovieListI18n.t(m) : m);
        const tmdbId = card.dataset.discoveryMovie || '';
        const title = card.dataset.displayTitle || card.querySelector('h3 a')?.textContent?.trim() || '';
        const year = card.dataset.year || '';
        const score = card.dataset.score || '';
        const poster = card.dataset.poster || card.querySelector('.discovery-poster img')?.getAttribute('src') || '';
        const detailUrl = card.dataset.detailUrl || card.querySelector('.discovery-poster')?.getAttribute('href') || '';
        const inLibrary = card.dataset.inLibrary === '1' || card.classList.contains('is-in-library');
        const libStatus = card.dataset.libraryStatus || '';
        const editUrl = card.dataset.editUrl || card.querySelector('.library-action a.in-library')?.getAttribute('href') || '';
        const libraryUrl = card.dataset.libraryUrl || (card.dataset.libraryId ? `/movie/${card.dataset.libraryId}` : '');
        const statusBadgeText = inLibrary
            ? (libStatus === 'Watched' ? tt('Watched') : tt('In library'))
            : '';
        const subtitle = [year, score ? `★ ${score}%` : '', statusBadgeText].filter(Boolean).join(' · ');

        const dialog = document.getElementById('cinema-action-sheet');
        const quickBtn = card.querySelector('[data-discovery-quick-add]');
        const actions = [];
        if (!inLibrary && tmdbId) {
            actions.push({
                icon: '+',
                label: tt('Add to Want to Watch'),
                sublabel: tt('Save straight to your watchlist'),
                tone: 'gold',
                onClick: () => {
                    closeTopLayerDialog(dialog);
                    addCatalogMovieDirect(tmdbId, '/add_from_catalog', quickBtn);
                }
            });
            actions.push({
                icon: '✓',
                label: tt('Add as watched'),
                sublabel: tt('Log straight to your watched films'),
                tone: 'emerald',
                onClick: () => {
                    closeTopLayerDialog(dialog);
                    addCatalogMovieDirect(tmdbId, '/add_watched_from_catalog', quickBtn);
                }
            });
        } else {
            if (editUrl) {
                actions.push({
                    icon: '✎',
                    label: tt('Rate & edit'),
                    sublabel: tt('Update rating, date & private note'),
                    tone: 'gold',
                    href: editUrl,
                    onClick: () => closeTopLayerDialog(dialog)
                });
            }
            if (libraryUrl) {
                actions.push({
                    icon: '◈',
                    label: tt('Open in library'),
                    href: libraryUrl,
                    onClick: () => closeTopLayerDialog(dialog)
                });
            }
        }
        if (detailUrl) {
            actions.push({
                icon: '→',
                label: tt('Open film details'),
                href: detailUrl,
                onClick: () => closeTopLayerDialog(dialog)
            });
        }

        renderActionSheet({
            eyebrow: tt('EXPLORE'),
            title,
            subtitle,
            poster,
            actions
        });
    }

    function bindCinemaActionSheetOnce() {
        const dialog = document.getElementById('cinema-action-sheet');
        if (!dialog || dialog.dataset.casBound) return;
        dialog.dataset.casBound = '1';

        dialog.addEventListener('cancel', event => {
            event.preventDefault();
            closeTopLayerDialog(dialog);
        });

        dialog.addEventListener('click', event => {
            if (event.target.closest('[data-cas-close]')) {
                closeTopLayerDialog(dialog);
                return;
            }
            if (!('closedBy' in HTMLDialogElement.prototype) && event.target === dialog) {
                const rect = dialog.getBoundingClientRect();
                const isContent = rect.top <= event.clientY && event.clientY <= rect.top + rect.height
                    && rect.left <= event.clientX && event.clientX <= rect.left + rect.width;
                if (!isContent) closeTopLayerDialog(dialog);
            }
        });

        let holdTimer = 0;
        let holdGlowTimer = 0;
        let activeHold = null;
        let triggeredHoldPid = null;
        let suppressClickUntil = 0;
        const HOLD_MS = 380;
        const MOVE_CANCEL_PX = 10;

        function clearHold() {
            clearTimeout(holdTimer);
            clearTimeout(holdGlowTimer);
            holdTimer = 0;
            holdGlowTimer = 0;
            if (activeHold?.card) activeHold.card.classList.remove('is-press-holding');
            activeHold = null;
        }

        document.addEventListener('pointerdown', event => {
            if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return;
            if (event.target.closest('button, form, input, select, textarea, .poster-note-pill')) return;
            const posterCard = event.target.closest('#movie-list.view-posters .movie-card');
            const discoveryCard = !posterCard ? event.target.closest('.discovery-card') : null;
            if (!posterCard && !discoveryCard) return;
            if (posterCard) {
                const list = posterCard.closest('#movie-list.view-posters');
                if (!list || list.dataset.status === 'trash' || list.dataset.sampleMode === '1') return;
            }
            const card = posterCard || discoveryCard;
            clearHold();
            triggeredHoldPid = null;
            activeHold = {
                card,
                kind: posterCard ? 'library' : 'discovery',
                pid: event.pointerId,
                startX: event.clientX,
                startY: event.clientY
            };
            holdGlowTimer = setTimeout(() => {
                if (activeHold?.card === card) card.classList.add('is-press-holding');
            }, 130);
            holdTimer = setTimeout(() => {
                if (!activeHold || activeHold.pid !== event.pointerId || !card.isConnected) return;
                const {kind, pid} = activeHold;
                clearHold();
                triggeredHoldPid = pid;
                suppressClickUntil = Date.now() + 650;
                try { navigator.vibrate?.(14); } catch (_) {}
                if (kind === 'library') openLibraryActionSheet(card);
                else openDiscoveryActionSheet(card);
            }, HOLD_MS);
        }, {passive: true});

        document.addEventListener('pointermove', event => {
            if (!activeHold || event.pointerId !== activeHold.pid) return;
            if (Math.hypot(event.clientX - activeHold.startX, event.clientY - activeHold.startY) > MOVE_CANCEL_PX) {
                clearHold();
            }
        }, {passive: true});

        document.addEventListener('pointerup', event => {
            if (activeHold && event.pointerId === activeHold.pid) clearHold();
            if (triggeredHoldPid !== null && event.pointerId === triggeredHoldPid) {
                triggeredHoldPid = null;
                suppressClickUntil = Date.now() + 360;
            }
        });
        document.addEventListener('pointercancel', event => {
            if (activeHold && event.pointerId === activeHold.pid) clearHold();
            if (triggeredHoldPid !== null && event.pointerId === triggeredHoldPid) triggeredHoldPid = null;
        });

        document.addEventListener('click', event => {
            if (Date.now() < suppressClickUntil && !event.target.closest('#cinema-action-sheet')) {
                event.preventDefault();
                event.stopPropagation();
                return;
            }
            const posterMenuBtn = event.target.closest('[data-poster-menu]');
            if (posterMenuBtn) {
                event.preventDefault();
                event.stopPropagation();
                openLibraryActionSheet(posterMenuBtn.closest('.movie-card'));
                return;
            }
            const discMenuBtn = event.target.closest('[data-discovery-menu]');
            if (discMenuBtn) {
                event.preventDefault();
                event.stopPropagation();
                openDiscoveryActionSheet(discMenuBtn.closest('.discovery-card'));
                return;
            }
            const quickAddBtn = event.target.closest('[data-discovery-quick-add]');
            if (quickAddBtn) {
                event.preventDefault();
                event.stopPropagation();
                const card = quickAddBtn.closest('.discovery-card');
                if (!card) return;
                if (card.dataset.inLibrary === '1' || quickAddBtn.classList.contains('is-saved')) {
                    openDiscoveryActionSheet(card);
                } else {
                    addCatalogMovieDirect(card.dataset.discoveryMovie, '/add_from_catalog', quickAddBtn);
                }
            }
        }, true);
    }

    bindCinemaActionSheetOnce();

    window.MovieListScript = Object.freeze({
        initPage() {
            hideBrokenInitialImages();
            applyLibraryView();
            bindShelfOrganizerDialog();
            bindEditRatingInput();
            bindLibraryFilterForm();
    initShelfScrollHints();
            bindAutosaveTextareas();
            bindHomeSearch();
            hydrateCinemaDateFields();
            hydrateMetadata();
            renderFlaskArchiveBar();
            applyDismissedBulkGuards();
        },
        prepareView(root) {
            if (!root) return;
            applyLibraryView(undefined, root, {prewarm: true});
        },
        refreshLibrary
    });

    // =========================================================================
    // Smart Bulk Archive Mode, Toast "Make dateless", Stats Bulk Guard & Wall
    // =========================================================================
    const ARCHIVE_SESSION_KEY = 'mml_archive_rhythm_v1';
    const BULK_DISMISS_KEY = 'mml_bulk_dismissed_dates_v1';
    const RHYTHM_WINDOW_MS = 15 * 60 * 1000;

    function loadArchiveState() {
        try {
            const raw = sessionStorage.getItem(ARCHIVE_SESSION_KEY);
            const parsed = raw ? JSON.parse(raw) : {};
            const now = Date.now();
            const items = Array.isArray(parsed.items)
                ? parsed.items.filter(x => x && Number.isInteger(x.id) && (now - (x.at || 0)) <= RHYTHM_WINDOW_MS)
                : [];
            return {
                active: Boolean(parsed.active),
                dismissed: Boolean(parsed.dismissed),
                prompt: Boolean(parsed.prompt),
                switches: Number(parsed.switches) || 0,
                items
            };
        } catch (_) {
            return {active: false, dismissed: false, prompt: false, switches: 0, items: []};
        }
    }
    function saveArchiveState(st) {
        try { sessionStorage.setItem(ARCHIVE_SESSION_KEY, JSON.stringify(st)); } catch (_) {}
    }
    function isArchiveModeActive() {
        return loadArchiveState().active;
    }
    async function clearMovieDatesApi(payload) {
        const res = await window.MovieListHTTP.fetch('/movies/clear-date', {
            method: 'POST',
            headers: {'Content-Type': 'application/json', 'Accept': 'application/json', 'X-CSRF-Token': getCsrf()},
            body: JSON.stringify(payload)
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || t('Could not complete the request. Please try again.'));
        return json;
    }
    function renderFlaskArchiveBar() {
        const bar = document.getElementById('archive-mode-bar');
        if (!bar) return;
        const st = loadArchiveState();
        if (st.active) {
            bar.hidden = false;
            bar.className = 'archive-mode-bar is-active';
            bar.innerHTML = `<div class="archive-bar-inner"><span class="archive-bar-copy"><strong>🗂 ${t('Archive mode active')}</strong><span>${t('Watched films you add will stay dateless and won\'t affect your watch heatmap.')}</span></span><div class="archive-bar-actions"><button type="button" class="secondary-button" data-open-archive-wall>✦ ${t('Bulk picker')}</button><button type="button" class="text-button" data-flask-archive-exit>${t('Exit archive mode')}</button></div></div>`;
            return;
        }
        if (st.prompt && !st.dismissed) {
            bar.hidden = false;
            bar.className = 'archive-mode-bar is-prompt';
            const msg = st.items.length > 0
                ? t('Switch the {count} films you just added to dateless archive and keep adding past films without skewing your heatmap?', {count: st.items.length})
                : t('Keep adding past films without dates so they won\'t skew your watch heatmap?');
            bar.innerHTML = `<div class="archive-bar-inner"><span class="archive-bar-copy"><strong>🗂 ${t('Logging past films?')}</strong><span>${msg}</span></span><div class="archive-bar-actions"><button type="button" class="add-movie-link" data-flask-archive-enter>${t('Turn on Archive Mode')}</button><button type="button" class="text-button" data-flask-archive-dismiss>${t('No, I watched today')}</button></div></div>`;
            return;
        }
        bar.hidden = true;
        bar.innerHTML = '';
    }
    function notifyWatchedMovie(movieId, title, watchedDate) {
        const st = loadArchiveState();
        if (st.active || !watchedDate) {
            toast(title ? t('{title} saved to dateless archive.', {title}) : t('Saved to dateless archive.'));
            renderFlaskArchiveBar();
            return;
        }
        const idNum = Number(movieId);
        if (Number.isInteger(idNum) && idNum > 0) {
            const idx = st.items.findIndex(x => x.id === idNum);
            if (idx >= 0) st.items[idx] = {id: idNum, at: Date.now()};
            else st.items.push({id: idNum, at: Date.now()});
            if (!st.dismissed && (st.items.length >= 4 || st.switches >= 2)) st.prompt = true;
            saveArchiveState(st);
            renderFlaskArchiveBar();
        }
        const msg = title ? t('{title} marked watched (Today).', {title}) : t('Marked watched (Today).');
        toast(msg, async () => {
            if (!Number.isInteger(idNum) || idNum < 1) return;
            await clearMovieDatesApi({movie_ids: [idNum]});
            const cur = loadArchiveState();
            cur.items = cur.items.filter(x => x.id !== idNum);
            cur.switches += 1;
            if (!cur.active && !cur.dismissed && cur.switches >= 2) cur.prompt = true;
            saveArchiveState(cur);
            renderFlaskArchiveBar();
            document.querySelectorAll('[data-watched-date]').forEach(el => { el.hidden = true; el.textContent = ''; });
            const dateInput = document.querySelector('input[name="watched_date"]');
            if (dateInput) { dateInput.value = ''; dateInput.defaultValue = ''; }
            toast(t('Watch date removed — kept in archive.'));
        }, t('Make dateless'));
    }
    function loadDismissedBulkSet() {
        try {
            const arr = JSON.parse(localStorage.getItem(BULK_DISMISS_KEY) || '[]');
            return new Set(Array.isArray(arr) ? arr : []);
        } catch (_) { return new Set(); }
    }
    function applyDismissedBulkGuards() {
        const list = document.querySelector('[data-bulk-guard-list]');
        if (!list) return;
        const dismissed = loadDismissedBulkSet();
        let remaining = 0;
        list.querySelectorAll('[data-bulk-guard-item]').forEach(el => {
            const d = el.getAttribute('data-bulk-guard-item');
            if (d && dismissed.has(d)) el.remove();
            else remaining++;
        });
        if (!remaining) list.remove();
    }

    // Quick Past Archive Wall Modal (Desktop & Android)
    const awState = {bound: false, preset: 'top_rated', q: '', page: 1, totalPages: 1, loading: false, saving: false, req: 0, timer: null, items: [], watched: new Set(), selected: new Set()};
    function awUpdateFooter() {
        const dlg = document.getElementById('archive-wall-dialog');
        if (!dlg) return;
        const n = awState.selected.size;
        const countEl = dlg.querySelector('[data-aw-count]');
        const saveBtn = dlg.querySelector('[data-aw-save]');
        const clearBtn = dlg.querySelector('[data-aw-clear]');
        if (countEl) countEl.textContent = t('{count} films selected', {count: n});
        if (saveBtn) {
            saveBtn.disabled = awState.saving || n === 0;
            saveBtn.textContent = awState.saving ? t('Saving…') : (n > 0 ? t('Add {count} films without dates', {count: n}) : t('Select films'));
        }
        if (clearBtn) clearBtn.hidden = n === 0;
    }
    function awRenderGrid() {
        const dlg = document.getElementById('archive-wall-dialog');
        if (!dlg) return;
        const grid = dlg.querySelector('[data-aw-grid]');
        const moreWrap = dlg.querySelector('[data-aw-more-wrap]');
        if (!grid) return;
        grid.replaceChildren();
        if (awState.loading && !awState.items.length) {
            const s = document.createElement('div');
            s.className = 'aw-status';
            s.textContent = t('Loading…');
            grid.append(s);
            if (moreWrap) moreWrap.hidden = true;
            return;
        }
        if (!awState.items.length) {
            const s = document.createElement('div');
            s.className = 'aw-status';
            s.textContent = t('No results found.');
            grid.append(s);
            if (moreWrap) moreWrap.hidden = true;
            return;
        }
        const frag = document.createDocumentFragment();
        for (const m of awState.items) {
            const already = awState.watched.has(m.id);
            const isSel = !already && awState.selected.has(m.id);
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `aw-card${already ? ' is-already' : ''}${isSel ? ' is-selected' : ''}`;
            btn.dataset.awPick = String(m.id);
            btn.setAttribute('aria-pressed', String(already || isSel));
            if (already) btn.disabled = true;
            const poster = document.createElement('div');
            poster.className = 'aw-poster';
            if (m.poster_url) {
                const img = document.createElement('img');
                img.src = m.poster_url; img.alt = ''; img.loading = 'lazy';
                poster.append(img);
            } else {
                const fb = document.createElement('span');
                fb.className = 'poster-placeholder'; fb.textContent = m.title || '◈';
                poster.append(fb);
            }
            const badge = document.createElement('span');
            badge.className = 'aw-badge'; badge.setAttribute('aria-hidden', 'true');
            badge.textContent = (already || isSel) ? '✓' : '+';
            poster.append(badge);
            if (already) {
                const pill = document.createElement('span');
                pill.className = 'aw-already-pill'; pill.textContent = t('Watched');
                poster.append(pill);
            }
            const titleEl = document.createElement('span');
            titleEl.className = 'aw-title'; titleEl.textContent = m.title || '';
            btn.append(poster, titleEl);
            if (m.year) {
                const yEl = document.createElement('span');
                yEl.className = 'aw-year'; yEl.textContent = m.year;
                btn.append(yEl);
            }
            frag.append(btn);
        }
        grid.append(frag);
        if (moreWrap) moreWrap.hidden = awState.loading || awState.page >= awState.totalPages;
    }
    async function awLoad(nextPage, append) {
        const seq = ++awState.req;
        awState.loading = true;
        const dlg = document.getElementById('archive-wall-dialog');
        dlg?.querySelectorAll('[data-aw-preset]').forEach(b => {
            const active = !awState.q && b.dataset.awPreset === awState.preset;
            b.classList.toggle('is-active', active);
            b.setAttribute('aria-pressed', String(active));
        });
        if (!append) { awState.items = []; awRenderGrid(); }
        const url = `/api/archive-wall?preset=${encodeURIComponent(awState.preset)}&q=${encodeURIComponent(awState.q)}&page=${nextPage}`;
        try {
            const res = await window.MovieListHTTP.fetch(url, {headers: {'Accept': 'application/json'}});
            const data = await res.json();
            if (seq !== awState.req) return;
            if (!res.ok) throw new Error(data.error || t('Could not complete the request. Please try again.'));
            awState.watched = new Set(data.watched_ids || []);
            const incoming = data.results || [];
            if (append) {
                const seen = new Set(awState.items.map(x => x.id));
                for (const m of incoming) if (!seen.has(m.id)) { seen.add(m.id); awState.items.push(m); }
            } else {
                awState.items = incoming;
            }
            awState.page = data.page || nextPage;
            awState.totalPages = data.total_pages || 1;
        } catch (err) {
            if (seq !== awState.req) return;
            toast(err.message || t('Could not complete the request. Please try again.'), null, '', true);
        } finally {
            if (seq === awState.req) {
                awState.loading = false;
                awRenderGrid();
                awUpdateFooter();
            }
        }
    }
    function openFlaskArchiveWall() {
        const dlg = document.getElementById('archive-wall-dialog');
        if (!dlg) return;
        if (!awState.bound) {
            awState.bound = true;
            if (!('closedBy' in HTMLDialogElement.prototype)) {
                let downOut = false;
                const out = ev => { const r = dlg.getBoundingClientRect(); return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom; };
                dlg.addEventListener('pointerdown', ev => { downOut = out(ev); });
                dlg.addEventListener('pointerup', ev => { if (downOut && out(ev)) dlg.close(); });
            }
            dlg.addEventListener('click', async ev => {
                if (ev.target.closest('[data-aw-close]')) { dlg.close(); return; }
                const pBtn = ev.target.closest('[data-aw-preset]');
                if (pBtn) {
                    awState.preset = pBtn.dataset.awPreset || 'top_rated';
                    awState.q = '';
                    const inp = dlg.querySelector('[data-aw-search]');
                    if (inp) inp.value = '';
                    await awLoad(1, false);
                    return;
                }
                const cBtn = ev.target.closest('[data-aw-pick]');
                if (cBtn && !cBtn.disabled) {
                    const id = Number(cBtn.dataset.awPick);
                    if (!Number.isInteger(id) || awState.watched.has(id)) return;
                    if (awState.selected.has(id)) awState.selected.delete(id);
                    else awState.selected.add(id);
                    const isSel = awState.selected.has(id);
                    cBtn.classList.toggle('is-selected', isSel);
                    cBtn.setAttribute('aria-pressed', String(isSel));
                    const b = cBtn.querySelector('.aw-badge');
                    if (b) b.textContent = isSel ? '✓' : '+';
                    awUpdateFooter();
                    return;
                }
                if (ev.target.closest('[data-aw-more]')) {
                    if (!awState.loading && awState.page < awState.totalPages) await awLoad(awState.page + 1, true);
                    return;
                }
                if (ev.target.closest('[data-aw-clear]')) {
                    awState.selected.clear();
                    awRenderGrid();
                    awUpdateFooter();
                    return;
                }
                if (ev.target.closest('[data-aw-save]')) {
                    if (awState.saving || !awState.selected.size) return;
                    awState.saving = true;
                    awUpdateFooter();
                    try {
                        const res = await window.MovieListHTTP.fetch('/movies/bulk-add-watched', {
                            method: 'POST',
                            headers: {'Content-Type': 'application/json', 'Accept': 'application/json', 'X-CSRF-Token': getCsrf()},
                            body: JSON.stringify({tmdb_ids: [...awState.selected]})
                        });
                        const data = await res.json();
                        if (!res.ok) throw new Error(data.error || t('Could not complete the request. Please try again.'));
                        awState.selected.clear();
                        dlg.close();
                        toast(t('{count} films added to your dateless archive.', {count: data.count || 0}));
                        if (document.getElementById('library-results')) await refreshLibrary();
                    } catch (err) {
                        toast(err.message || t('Could not complete the request. Please try again.'), null, '', true);
                    } finally {
                        awState.saving = false;
                        awUpdateFooter();
                    }
                }
            });
            dlg.addEventListener('input', ev => {
                const inp = ev.target.closest('[data-aw-search]');
                if (!inp) return;
                clearTimeout(awState.timer);
                awState.timer = setTimeout(() => { awState.q = inp.value.trim(); awLoad(1, false); }, 280);
            });
        }
        awState.selected.clear();
        awState.q = '';
        awState.preset = 'top_rated';
        const inp = dlg.querySelector('[data-aw-search]');
        if (inp) inp.value = '';
        awUpdateFooter();
        if (!dlg.open) dlg.showModal();
        awLoad(1, false);
    }

    document.addEventListener('click', async ev => {
        if (ev.target.closest('[data-open-archive-wall]')) {
            ev.preventDefault();
            openFlaskArchiveWall();
            return;
        }
        if (ev.target.closest('[data-flask-archive-enter]')) {
            const st = loadArchiveState();
            const ids = st.items.map(x => x.id);
            st.active = true; st.prompt = false; st.items = [];
            saveArchiveState(st);
            try {
                if (ids.length) await clearMovieDatesApi({movie_ids: ids});
                renderFlaskArchiveBar();
                toast(ids.length
                    ? t('Archive mode on — {count} films moved to dateless archive.', {count: ids.length})
                    : t('Archive mode on — watched films will be added without dates.'));
            } catch (err) {
                toast(err.message || t('Could not complete the request. Please try again.'), null, '', true);
            }
            return;
        }
        if (ev.target.closest('[data-flask-archive-dismiss]')) {
            const st = loadArchiveState();
            st.dismissed = true; st.prompt = false;
            saveArchiveState(st);
            renderFlaskArchiveBar();
            return;
        }
        if (ev.target.closest('[data-flask-archive-exit]')) {
            const st = loadArchiveState();
            st.active = false; st.prompt = false;
            saveArchiveState(st);
            renderFlaskArchiveBar();
            toast(t('Archive mode off — watched films will log today again.'));
            return;
        }
        const clearBulk = ev.target.closest('[data-flask-bulk-clear-date]');
        if (clearBulk) {
            const d = clearBulk.getAttribute('data-flask-bulk-clear-date');
            clearBulk.disabled = true;
            try {
                const res = await clearMovieDatesApi({date: d});
                toast(t('{count} films moved to dateless archive — heatmap updated.', {count: res.count || 0}));
                location.reload();
            } catch (err) {
                clearBulk.disabled = false;
                toast(err.message || t('Could not complete the request. Please try again.'), null, '', true);
            }
            return;
        }
        const dismissBulk = ev.target.closest('[data-flask-bulk-dismiss-date]');
        if (dismissBulk) {
            const d = dismissBulk.getAttribute('data-flask-bulk-dismiss-date');
            if (d) {
                const set = loadDismissedBulkSet();
                set.add(d);
                try { localStorage.setItem(BULK_DISMISS_KEY, JSON.stringify([...set].slice(-40))); } catch (_) {}
            }
            applyDismissedBulkGuards();
        }
    });

    renderFlaskArchiveBar();
    applyDismissedBulkGuards();

    // === Cinema Achievements Gallery, Chime & Unlock Toast ===
    const ACH_SOUND_MUTE_KEY = 'mml_badge_sound_muted';
    const ACH_CHIME_MOTIFS = {
        bronze: [
            {f: 587.33, t: 0.0, d: 0.58, g: 0.075},
            {f: 880.0, t: 0.095, d: 0.78, g: 0.07},
        ],
        silver: [
            {f: 659.25, t: 0.0, d: 0.52, g: 0.07},
            {f: 830.61, t: 0.085, d: 0.62, g: 0.068},
            {f: 987.77, t: 0.175, d: 0.88, g: 0.072},
        ],
        gold: [
            {f: 739.99, t: 0.0, d: 0.55, g: 0.068},
            {f: 932.33, t: 0.08, d: 0.64, g: 0.068},
            {f: 1108.73, t: 0.16, d: 0.76, g: 0.072},
            {f: 1479.98, t: 0.25, d: 1.05, g: 0.068},
        ],
        secret: [
            {f: 587.33, t: 0.0, d: 0.6, g: 0.064},
            {f: 830.61, t: 0.09, d: 0.72, g: 0.066},
            {f: 880.0, t: 0.17, d: 0.84, g: 0.062},
            {f: 1318.51, t: 0.27, d: 1.15, g: 0.064},
        ],
    };
    let achAudioCtx = null;
    let achLastChimeAt = 0;

    function isFlaskAchSoundEnabled() {
        try { return localStorage.getItem(ACH_SOUND_MUTE_KEY) !== '1'; } catch (_) { return true; }
    }
    function getFlaskAchAudioCtx() {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        if (!achAudioCtx || achAudioCtx.state === 'closed') {
            try { achAudioCtx = new Ctx(); } catch (_) { return null; }
        }
        return achAudioCtx;
    }
    function armFlaskAchAudio() {
        const wake = () => {
            const ctx = getFlaskAchAudioCtx();
            if (ctx && ctx.state === 'suspended') {
                try { ctx.resume().catch(() => {}); } catch (_) {}
            }
        };
        document.addEventListener('pointerdown', wake, {once: true, passive: true});
        document.addEventListener('keydown', wake, {once: true, passive: true});
    }
    function playFlaskAchChime(tier, force) {
        if (!force && !isFlaskAchSoundEnabled()) return;
        const nowMs = Date.now();
        if (!force && nowMs - achLastChimeAt < 420) return;
        const ctx = getFlaskAchAudioCtx();
        if (!ctx) return;
        achLastChimeAt = nowMs;
        const trigger = () => {
            try {
                const t0 = ctx.currentTime + 0.015;
                const filter = ctx.createBiquadFilter();
                filter.type = 'lowpass';
                filter.frequency.setValueAtTime(2800, t0);
                filter.Q.setValueAtTime(0.7, t0);
                filter.connect(ctx.destination);
                const notes = ACH_CHIME_MOTIFS[tier] || ACH_CHIME_MOTIFS.bronze;
                notes.forEach(n => {
                    const start = t0 + n.t;
                    const end = start + n.d;
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = 'sine';
                    osc.frequency.setValueAtTime(n.f, start);
                    gain.gain.setValueAtTime(0.0001, start);
                    gain.gain.linearRampToValueAtTime(n.g, start + 0.016);
                    gain.gain.exponentialRampToValueAtTime(0.0001, end);
                    osc.connect(gain);
                    gain.connect(filter);
                    osc.start(start);
                    osc.stop(end + 0.03);

                    const shimmer = ctx.createOscillator();
                    const sGain = ctx.createGain();
                    shimmer.type = 'triangle';
                    shimmer.frequency.setValueAtTime(n.f * 2, start);
                    sGain.gain.setValueAtTime(0.0001, start);
                    sGain.gain.linearRampToValueAtTime(n.g * 0.18, start + 0.014);
                    sGain.gain.exponentialRampToValueAtTime(0.0001, start + n.d * 0.65);
                    shimmer.connect(sGain);
                    sGain.connect(filter);
                    shimmer.start(start);
                    shimmer.stop(start + n.d * 0.68);
                });
            } catch (_) {}
        };
        if (ctx.state === 'suspended') {
            try { ctx.resume().then(trigger).catch(() => {}); } catch (_) {}
        } else {
            trigger();
        }
    }
    function syncFlaskAchSoundButtons() {
        const on = isFlaskAchSoundEnabled();
        document.querySelectorAll('[data-ach-sound-toggle]').forEach(btn => {
            btn.classList.toggle('is-on', on);
            btn.classList.toggle('is-off', !on);
            btn.setAttribute('aria-pressed', String(on));
            btn.textContent = on ? `🔊 ${t('Badge sound')}` : `🔇 ${t('Sound muted')}`;
        });
    }
    armFlaskAchAudio();
    syncFlaskAchSoundButtons();

    let achToastQueue = [];
    let achToastActive = false;

    function showFlaskAchievementToast(items) {
        const list = Array.isArray(items) ? items.filter(Boolean).slice(0, 4) : [];
        if (!list.length) return;
        achToastQueue.push(...list);
        if (achToastActive) return;

        const ensureStack = () => {
            let stack = document.getElementById('ach-toast-stack');
            if (!stack) {
                stack = document.createElement('div');
                stack.id = 'ach-toast-stack';
                stack.className = 'ach-toast-stack';
                stack.setAttribute('aria-live', 'polite');
                stack.setAttribute('role', 'status');
                document.body.appendChild(stack);
            }
            return stack;
        };

        const pump = () => {
            if (!achToastQueue.length) {
                achToastActive = false;
                return;
            }
            achToastActive = true;
            const item = achToastQueue.shift();
            const stack = ensureStack();
            const card = document.createElement('div');
            card.className = `ach-unlock-toast is-tier-${item.tier || 'bronze'}`;

            const img = document.createElement('img');
            img.className = 'ach-unlock-toast-icon';
            img.src = `/static/badges/${encodeURIComponent(item.id)}.svg`;
            img.width = 54;
            img.height = 54;
            img.alt = '';

            const copy = document.createElement('div');
            copy.className = 'ach-unlock-toast-copy';
            const eyebrow = document.createElement('div');
            eyebrow.className = 'ach-unlock-toast-eyebrow';
            eyebrow.textContent = `✦ ${t('Achievement Unlocked!')} · ${item.tier_label || item.tier || ''}`;
            const strong = document.createElement('strong');
            strong.textContent = item.title || item.id;
            const desc = document.createElement('p');
            desc.textContent = item.description || '';
            copy.append(eyebrow, strong, desc);

            const closeBtn = document.createElement('button');
            closeBtn.type = 'button';
            closeBtn.className = 'ach-unlock-toast-close';
            closeBtn.setAttribute('aria-label', t('Close'));
            closeBtn.textContent = '×';

            card.append(img, copy, closeBtn);

            const dismiss = () => {
                if (card.dataset.closing) return;
                card.dataset.closing = '1';
                card.classList.remove('is-visible');
                setTimeout(() => {
                    card.remove();
                    pump();
                }, 260);
            };
            closeBtn.addEventListener('click', ev => {
                ev.stopPropagation();
                dismiss();
            });
            card.addEventListener('click', () => {
                dismiss();
                window.location.href = '/stats#achievements';
            });

            stack.appendChild(card);
            playFlaskAchChime(item.tier || 'bronze', false);
            requestAnimationFrame(() => card.classList.add('is-visible'));
            setTimeout(dismiss, 5200);
        };
        pump();
    }

    function checkFlaskAchievements() {
        const http = window.MovieListHTTP ? window.MovieListHTTP.fetch : fetch;
        http('/api/achievements/check', {headers: {'Accept': 'application/json'}})
            .then(r => (r.ok ? r.json() : null))
            .then(data => {
                if (!data || data.owner === 'sample' || !Array.isArray(data.unlocked)) return;
                const key = 'mml_seen_badges_v1_' + String(data.owner || 'guest');
                let raw = null;
                try { raw = localStorage.getItem(key); } catch (_) {}
                if (raw === null) {
                    try { localStorage.setItem(key, JSON.stringify(data.unlocked)); } catch (_) {}
                    return;
                }
                let seen;
                try {
                    const parsed = JSON.parse(raw);
                    seen = new Set(Array.isArray(parsed) ? parsed : []);
                } catch (_) {
                    seen = new Set();
                }
                const newlyUnlocked = (data.items || []).filter(item => item && item.id && !seen.has(item.id));
                if (newlyUnlocked.length) {
                    newlyUnlocked.forEach(item => seen.add(item.id));
                    try { localStorage.setItem(key, JSON.stringify([...seen])); } catch (_) {}
                    showFlaskAchievementToast(newlyUnlocked);
                }
            })
            .catch(() => {});
    }
    window.checkCinemaAchievements = checkFlaskAchievements;
    setTimeout(checkFlaskAchievements, 500);

    document.addEventListener('click', async ev => {
        const soundBtn = ev.target.closest('[data-ach-sound-toggle]');
        if (soundBtn) {
            const next = !isFlaskAchSoundEnabled();
            try {
                if (next) localStorage.removeItem(ACH_SOUND_MUTE_KEY);
                else localStorage.setItem(ACH_SOUND_MUTE_KEY, '1');
            } catch (_) {}
            syncFlaskAchSoundButtons();
            if (next) playFlaskAchChime('gold', true);
            return;
        }
        const filterBtn = ev.target.closest('[data-ach-filter]');
        if (filterBtn) {
            const section = filterBtn.closest('#achievements');
            if (!section) return;
            const filter = filterBtn.getAttribute('data-ach-filter') || 'all';
            section.querySelectorAll('[data-ach-filter]').forEach(btn => {
                const active = btn === filterBtn;
                btn.classList.toggle('is-active', active);
                btn.setAttribute('aria-selected', String(active));
            });
            let visibleCount = 0;
            section.querySelectorAll('[data-ach-card]').forEach(card => {
                const cat = card.getAttribute('data-ach-cat') || '';
                const isSocial = card.getAttribute('data-ach-social') === '1';
                const unlocked = card.getAttribute('data-ach-unlocked') === '1';
                const show = filter === 'all'
                    || (filter === 'unlocked' ? unlocked : (filter === 'social' ? isSocial : cat === filter));
                card.hidden = !show;
                if (show) visibleCount++;
            });
            const emptyEl = section.querySelector('[data-ach-empty]');
            if (emptyEl) emptyEl.hidden = visibleCount > 0;
            return;
        }
        const pinBtn = ev.target.closest('[data-ach-pin]');
        if (pinBtn) {
            const badgeId = pinBtn.getAttribute('data-ach-pin');
            if (!badgeId) return;
            pinBtn.disabled = true;
            try {
                const resp = await (window.MovieListHTTP ? window.MovieListHTTP.fetch : fetch)('/api/achievements/showcase', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json', 'Accept': 'application/json', 'X-CSRF-Token': getCsrf()},
                    body: JSON.stringify({badge_id: badgeId}),
                });
                const data = resp.ok ? await resp.json() : null;
                if (data && data.ok) {
                    const pinnedSet = new Set(data.pinned || []);
                    document.querySelectorAll('[data-ach-pin]').forEach(btn => {
                        const id = btn.getAttribute('data-ach-pin');
                        const isPinned = pinnedSet.has(id);
                        btn.classList.toggle('is-pinned', isPinned);
                        btn.setAttribute('aria-pressed', String(isPinned));
                        btn.textContent = isPinned ? `★ ${t('Pinned')}` : `☆ ${t('Pin')}`;
                        btn.title = isPinned ? t('Remove from profile') : t('Pin to profile');
                        const card = btn.closest('[data-ach-card]');
                        if (card) card.classList.toggle('is-pinned', isPinned);
                    });
                    if (typeof window.showToast === 'function') {
                        if (data.action === 'pinned') window.showToast(t('Badge pinned to your profile showcase.'));
                        else if (data.action === 'unpinned') window.showToast(t('Badge removed from your profile showcase.'));
                        else if (data.action === 'full') window.showToast(t('You can pin up to {max} badges — unpin one first.', {max: data.max || 3}));
                    }
                }
            } finally {
                pinBtn.disabled = false;
            }
        }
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
