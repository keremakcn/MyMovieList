/* UI for local recommendations and taste onboarding. */
(() => {
    'use strict';
    const {t} = window.MovieListI18n;
    const getCsrf = () => document.querySelector('meta[name="csrf-token"]')?.content || '';
    async function read(response) {
        const data = await response.json().catch(() => ({error: t('Something went wrong. Please try again.')}));
        if (!response.ok) throw new Error(data.error || t('Could not complete the request. Please try again.'));
        return data;
    }
    function initRecommendations() {
    const csrf = getCsrf();
    const region = document.getElementById('recommendation-results');
    if (region && !region.dataset.recBound) {
        region.dataset.recBound = '1';
        const refreshButton = document.getElementById("refresh-recommendations");
        const refreshLabel = refreshButton.querySelector('span') || refreshButton;
        const refreshStatus = document.getElementById("recommendation-status");
        const tuner = document.querySelector('[data-discovery-tuner]');
        const freqNumMap = {familiar: 88.4, balanced: 96.2, explore: 104.8};
        const modeOrder = ['familiar', 'balanced', 'explore'];
        let activeMode = tuner?.dataset?.activeMode || 'balanced';
        let freqRaf = 0;
        let tuningTimer = 0;
        let loading = false, refreshPending = false, restorePickFocus = false;

        function animateFrequency(el, targetVal) {
            if (!el || typeof targetVal !== 'number') return;
            cancelAnimationFrame(freqRaf);
            const currentVal = parseFloat(el.textContent);
            const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
            if (reduceMotion || Number.isNaN(currentVal) || Math.abs(currentVal - targetVal) < 0.05) {
                el.textContent = targetVal.toFixed(1);
                return;
            }
            const start = performance.now();
            const duration = 440;
            const step = now => {
                const p = Math.min(1, (now - start) / duration);
                const ease = 1 - Math.pow(1 - p, 3);
                const val = currentVal + (targetVal - currentVal) * ease;
                el.textContent = val.toFixed(1);
                if (p < 1) freqRaf = requestAnimationFrame(step);
                else el.textContent = targetVal.toFixed(1);
            };
            freqRaf = requestAnimationFrame(step);
        }

        function syncTunerVisual(nextMode) {
            if (!tuner) return;
            tuner.dataset.activeMode = nextMode;
            const freqEl = tuner.querySelector('[data-tuner-freq]');
            if (freqEl && freqNumMap[nextMode]) animateFrequency(freqEl, freqNumMap[nextMode]);
            tuner.querySelectorAll('[data-dial-mode]').forEach(btn => {
                btn.setAttribute('aria-pressed', String(btn.dataset.dialMode === nextMode));
            });
            if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
                clearTimeout(tuningTimer);
                tuner.classList.remove('is-tuning');
                void tuner.offsetWidth;
                tuner.classList.add('is-tuning');
                tuningTimer = setTimeout(() => tuner.classList.remove('is-tuning'), 560);
            }
        }

        const initialLoadingMarkup = region.innerHTML;
        const REC_WARM_KEY = 'mml-rec-warm-v1';
        const libScope = document.querySelector('meta[name="library-scope"]')?.content || '';
        const uiLang = document.documentElement.lang || 'en';
        const clearRecWarm = () => { try { sessionStorage.removeItem(REC_WARM_KEY); } catch (_) {} };
        const readRecWarm = () => {
            try {
                const raw = sessionStorage.getItem(REC_WARM_KEY);
                if (!raw) return null;
                const parsed = JSON.parse(raw);
                if (parsed && parsed.scope === libScope && parsed.lang === uiLang && parsed.expires > Date.now() && typeof parsed.html === 'string') {
                    return parsed.html;
                }
            } catch (_) {}
            return null;
        };
        const writeRecWarm = html => {
            try {
                sessionStorage.setItem(REC_WARM_KEY, JSON.stringify({
                    scope: libScope,
                    lang: uiLang,
                    html,
                    expires: Date.now() + 180000
                }));
            } catch (_) {}
        };

        async function load(fresh = false) {
            if (loading) { refreshPending = true; return; }
            if (fresh) clearRecWarm();
            else {
                const warmHtml = readRecWarm();
                if (warmHtml) {
                    region.innerHTML = warmHtml;
                    region.setAttribute('aria-busy', 'false');
                    refreshButton.disabled = false;
                    return;
                }
            }
            loading = true; region.setAttribute('aria-busy', 'true');
            refreshButton.disabled = true;
            refreshLabel.textContent = fresh ? t('Refreshing…') : t('New suggestions');
            refreshStatus.textContent = '';
            const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
            const minSpinMs = fresh ? (reduceMotion ? 150 : 550) : 0;
            const prevHtml = fresh ? region.innerHTML : null;
            if (fresh && initialLoadingMarkup) {
                region.innerHTML = initialLoadingMarkup;
            }
            try {
                const fetchTask = window.MovieListHTTP.fetch(fresh ? '/api/recommendations/refresh' : '/api/recommendations', fresh ? {method: 'POST', headers: {'X-CSRF-Token': csrf}} : {}).then(read);
                const [data] = await Promise.all([
                    fetchTask,
                    minSpinMs ? new Promise(resolve => setTimeout(resolve, minSpinMs)) : Promise.resolve()
                ]);
                region.innerHTML = data.html; // Escaped same-origin Jinja fragment.
                writeRecWarm(data.html);
                if (!reduceMotion) {
                    region.querySelectorAll('.deal-card').forEach((card, idx) => {
                        card.animate([
                            {opacity: 0, transform: 'translateY(18px) rotate(-1.2deg) scale(0.96)'},
                            {opacity: 1, transform: 'translateY(0) rotate(0deg) scale(1)'}
                        ], {duration: 420, delay: Math.min(idx * 48, 360), easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both'});
                    });
                }
                if (restorePickFocus) {
                    const target = region.querySelector('.catalog-card h2 a') || refreshButton;
                    target.focus(); restorePickFocus = false;
                }
            } catch (error) {
                if (fresh) {
                    if (prevHtml) region.innerHTML = prevHtml;
                    refreshStatus.textContent = error.message;
                    return;
                }
                const message = document.createElement('p'); message.className = 'form-error'; message.textContent = error.message;
                const retry = document.createElement('button'); retry.type = 'button'; retry.dataset.recommendationRetry = ''; retry.textContent = t('Try again');
                region.replaceChildren(message, retry);
            } finally {
                loading = false; region.setAttribute('aria-busy', 'false');
                refreshButton.disabled = false; refreshLabel.textContent = t('New suggestions');
                if (refreshPending) { refreshPending = false; load(); }
            }
        }

        async function selectMode(nextMode) {
            if (!nextMode || !freqNumMap[nextMode] || nextMode === activeMode) return;
            const prevMode = activeMode;
            activeMode = nextMode;
            syncTunerVisual(nextMode);
            try {
                const fd = new FormData();
                fd.set('csrf_token', csrf);
                fd.set('mode', nextMode);
                fd.set('ajax', '1');
                await read(await window.MovieListHTTP.fetch('/recommendations/mode', {
                    method: 'POST',
                    body: fd,
                    headers: {'X-CSRF-Token': csrf, Accept: 'application/json'}
                }));
                clearRecWarm();
                load(false);
            } catch (error) {
                activeMode = prevMode;
                syncTunerVisual(prevMode);
                refreshStatus.textContent = error.message;
            }
        }
        if (tuner && tuner.dataset.recTunerBound !== '1') {
            tuner.dataset.recTunerBound = '1';
            tuner.addEventListener('click', event => {
                const cycleBtn = event.target.closest('[data-radio-cycle]');
                if (cycleBtn) {
                    const curIdx = modeOrder.indexOf(activeMode);
                    const nextMode = modeOrder[(curIdx + 1) % modeOrder.length];
                    selectMode(nextMode);
                    return;
                }
                const btn = event.target.closest('[data-dial-mode]');
                if (!btn) return;
                selectMode(btn.dataset.dialMode);
            });
        }
        refreshButton.addEventListener('click', () => { if (!loading) load(true); });
        document.addEventListener('library-movie-added', event => {
            clearRecWarm();
            restorePickFocus = restorePickFocus || event.detail.restoreFocus;
            const id = event.detail.tmdbId;
            const card = [...region.querySelectorAll('.library-action')].find(node => node.dataset.tmdbId === String(id))?.closest('.recommendation-item');
            if (card) card.remove();
            load();
        });
        region.addEventListener('click', event => { if (event.target.closest('[data-recommendation-retry]')) { clearRecWarm(); load(); } });
        region.addEventListener('submit', async event => {
            const form = event.target.closest('[data-dismiss-pick]');
            if (!form) return;
            event.preventDefault();
            const button = form.querySelector('button'); if (button.disabled) return;
            button.disabled = true;
            try {
                await read(await window.MovieListHTTP.fetch(form.action, {method: 'POST', body: new FormData(form), headers: {'X-CSRF-Token': csrf, Accept: 'application/json'}}));
                clearRecWarm();
                const card = form.closest('.recommendation-item');
                const notice = document.createElement('div'); notice.className = 'taste-invitation';
                const text = document.createElement('p'); text.textContent = t('Suggestion hidden. Other films in this genre are unaffected.');
                const undo = document.createElement('form'); undo.action = '/recommendations/restore'; undo.method = 'post';
                for (const [name, value] of [['csrf_token', csrf], ['movie_id', form.elements.movie_id.value]]) {
                    const input = document.createElement('input'); input.type = 'hidden'; input.name = name; input.value = value; undo.append(input);
                }
                const restore = document.createElement('button'); restore.textContent = t('Undo'); undo.append(restore);
                notice.append(text, undo); card.replaceWith(notice); restore.focus();
            } catch (error) {
                button.disabled = false;
                let message = form.querySelector('[role="alert"]');
                if (!message) { message = document.createElement('p'); message.setAttribute('role', 'alert'); form.append(message); }
                message.textContent = error.message;
            }
        });
        load();
    }
    }
    function initTaste() {
    const csrf = getCsrf();
    const grid = document.getElementById('taste-grid'); if (!grid || grid.dataset.tasteBound) return;
    grid.dataset.tasteBound = '1';
    const status = document.getElementById('taste-status');
    const input = document.getElementById('taste-query');
    const selectedRegion = document.getElementById('taste-selected');
    const count = document.getElementById('taste-count');
    const more = document.getElementById('taste-more');
    const saveForm = document.getElementById('taste-save');
    const saveStatus = document.getElementById('taste-save-status');
    const continueButton = document.getElementById('taste-continue');
    const selected = new Map([...selectedRegion.querySelectorAll('[data-selected-id]')].map(button => [Number(button.dataset.selectedId), button.dataset.selectedTitle]));
    let revision = 0, controller, timer, page = 1, query = '', busy = false, saving = false, failedRequest = null;
    function sync() {
        count.textContent = `(${selected.size})`; selectedRegion.replaceChildren();
        for (const [id, title] of selected) {
            const button = document.createElement('button'); button.type = 'button'; button.textContent = `${title} ×`;
            button.setAttribute('aria-label', t('Remove {title} from your picks', {title}));
            button.disabled = saving;
            button.addEventListener('click', () => {
                if (saving) return;
                const index = [...selected.keys()].indexOf(id);
                const hadFocus = document.activeElement === button;
                selected.delete(id); sync();
                if (hadFocus) (selectedRegion.children[index] || selectedRegion.lastElementChild || input).focus();
            }); selectedRegion.append(button);
        }
        grid.querySelectorAll('input[type="checkbox"]').forEach(box => { box.checked = selected.has(Number(box.value)); box.disabled = saving; });
        continueButton.disabled = saving || !selected.size;
    }
    function draw(movies) {
        grid.replaceChildren();
        for (const movie of movies) {
            const label = document.createElement('label'); label.className = 'taste-card';
            const box = document.createElement('input'); box.type = 'checkbox'; box.value = movie.tmdb_id; box.setAttribute('aria-label', t('I liked {title}', {title: movie.title}));
            const art = document.createElement('div'); art.className = 'taste-poster';
            if (movie.poster_url) { const image = document.createElement('img'); image.src = movie.poster_url; image.alt = ''; image.loading = 'lazy'; art.append(image); }
            else art.textContent = '◈';
            const title = document.createElement('strong'); title.textContent = movie.title;
            const year = document.createElement('small'); year.textContent = movie.year || t('Year unknown');
            box.addEventListener('change', () => {
                if (box.checked && selected.size >= 24) { box.checked = false; status.textContent = t('You can select up to 24 films.'); return; }
                if (box.checked) selected.set(movie.tmdb_id, movie.title); else selected.delete(movie.tmdb_id);
                sync();
            });
            label.append(box, art, title, year); grid.append(label);
        }
        sync();
    }
    async function load(nextQuery, nextPage) {
        const current = ++revision;
        controller?.abort(); controller = new AbortController(); busy = true;
        more.disabled = true; grid.setAttribute('aria-busy', 'true'); status.textContent = t('Loading films…');
        try {
            const params = new URLSearchParams({q: nextQuery, page: nextPage});
            const data = await read(await window.MovieListHTTP.fetch(`/api/taste/choices?${params}`, {signal: controller.signal}));
            if (current !== revision) return;
            failedRequest = null; delete more.dataset.retry;
            query = nextQuery; page = nextPage; draw(data.movies);
            more.hidden = page >= data.pages; more.textContent = query ? t('Next results') : t('Show different films');
            status.textContent = data.errors.length ? data.errors.join(' ') : data.movies.length ? t('Select films you have seen and enjoyed. Your picks stay selected as you browse.') : t('No films found. Try another title.');
        } catch (error) {
            if (error.name !== 'AbortError' && current === revision) {
                failedRequest = {query: nextQuery, page: nextPage};
                status.textContent = error.message; more.hidden = false; more.textContent = t('Try again'); more.dataset.retry = 'true';
            }
        } finally { if (current === revision) { busy = false; more.disabled = false; grid.setAttribute('aria-busy', 'false'); } }
    }
    document.getElementById('taste-search').addEventListener('submit', event => {
        event.preventDefault(); clearTimeout(timer); delete more.dataset.retry; load(input.value.trim(), 1);
    });
    input.addEventListener('input', () => {
        clearTimeout(timer); ++revision; controller?.abort(); busy = false;
        timer = setTimeout(() => { delete more.dataset.retry; load(input.value.trim(), 1); }, 350);
    });
    more.addEventListener('click', () => {
        if (busy) return;
        if (more.dataset.retry && failedRequest) { load(failedRequest.query, failedRequest.page); } else load(query, page + 1);
    });
    document.getElementById('taste-browse').addEventListener('click', () => {
        clearTimeout(timer); input.value = ''; delete more.dataset.retry; load('', 1);
    });
    saveForm.addEventListener('submit', async event => {
        event.preventDefault(); if (saving || !selected.size) return;
        saving = true; sync(); saveStatus.textContent = t('Saving your picks. Please keep this page open…');
        const data = new FormData(saveForm); for (const id of selected.keys()) data.append('movie_id', id);
        try {
            const result = await read(await window.MovieListHTTP.fetch(saveForm.action, {method: 'POST', body: data, headers: {'X-CSRF-Token': csrf, Accept: 'application/json'}}));
            location.assign(result.url);
        } catch (error) { saveStatus.textContent = t('{error} Your selections are still here. Please try again.', {error: error.message}); saving = false; sync(); }
    });
    sync(); load('', 1);
    }
    function init() {
        initRecommendations();
        initTaste();
    }
    init();
    window.MovieListRecommendations = {init};
})();
