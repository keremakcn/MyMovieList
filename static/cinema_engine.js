/* ============================================================================
   MyMovieList · Cinema Atmosphere, 3D Tactile Physics, FLIP & Spotlight Engine
   100% Strict CSP Safe · Respects prefers-reduced-motion & Offline Library Scope
   ============================================================================ */
(() => {
    'use strict';

    const i18n = window.MovieListI18n || {t: s => s};
    const {t} = i18n;
    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reduceMotion = reducedMotionQuery.matches;
    reducedMotionQuery.addEventListener?.('change', e => { reduceMotion = e.matches; });

    const getCsrf = () => document.querySelector('meta[name="csrf-token"]')?.content || '';

    /* ----------------------------------------------------------------------
       1. Collapsible Floating Desktop Sidebar Persistence
       ---------------------------------------------------------------------- */
    const SIDEBAR_KEY = 'mml-sidebar-collapsed';
    try {
        if (localStorage.getItem(SIDEBAR_KEY) === '1') {
            document.body.classList.add('sidebar-collapsed');
        }
    } catch (_) {}

    document.querySelectorAll('[data-sidebar-toggle]').forEach(btn => {
        const syncState = () => {
            const collapsed = document.body.classList.contains('sidebar-collapsed');
            btn.setAttribute('aria-pressed', String(collapsed));
        };
        syncState();
        btn.addEventListener('click', () => {
            const next = !document.body.classList.contains('sidebar-collapsed');
            document.body.classList.toggle('sidebar-collapsed', next);
            try { localStorage.setItem(SIDEBAR_KEY, next ? '1' : '0'); } catch (_) {}
            syncState();
        });
    });

    /* ----------------------------------------------------------------------
       2. Real-Time Ambient Backdrop Bleed Projector (<canvas>)
       Samples local posters or derives a rich harmonic palette per film
       ---------------------------------------------------------------------- */
    const ambientCanvas = document.getElementById('ambient-canvas');
    const ambientCtx = ambientCanvas ? ambientCanvas.getContext('2d') : null;
    const ambientState = {
        curR1: 196, curG1: 177, curB1: 255,
        curR2: 235, curG2: 208, curB2: 150,
        tgtR1: 196, tgtG1: 177, tgtB1: 255,
        tgtR2: 235, tgtG2: 208, tgtB2: 150,
        lastKey: '',
        canvasW: 0,
        canvasH: 0,
        raf: 0
    };
    const sampleCache = new Map();
    const samplerCanvas = document.createElement('canvas');
    samplerCanvas.width = 12;
    samplerCanvas.height = 12;
    const samplerCtx = samplerCanvas.getContext('2d', {willReadFrequently: true});

    function syncAmbientCanvasSize() {
        if (!ambientCanvas) return;
        const w = Math.max(320, Math.min(window.innerWidth, 640));
        const h = Math.max(200, Math.min(window.innerHeight, 420));
        if (ambientState.canvasW !== w || ambientState.canvasH !== h) {
            ambientCanvas.width = ambientState.canvasW = w;
            ambientCanvas.height = ambientState.canvasH = h;
            ambientState.lastKey = '';
        }
    }
    syncAmbientCanvasSize();
    window.addEventListener('resize', () => {
        syncAmbientCanvasSize();
        if (!ambientState.raf) ambientState.raf = requestAnimationFrame(renderAmbientFrame);
    }, {passive: true});

    function hashPalette(seedText) {
        let h = 2166136261;
        const str = String(seedText || 'MyMovieList');
        for (let i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        const palettes = [
            [[196, 168, 255], [235, 204, 142]],
            [[116, 182, 246], [218, 165, 255]],
            [[242, 142, 168], [238, 202, 136]],
            [[118, 214, 178], [186, 168, 255]],
            [[236, 172, 118], [174, 138, 242]],
            [[156, 142, 252], [244, 152, 178]]
        ];
        return palettes[Math.abs(h) % palettes.length];
    }

    function extractImagePalette(img, fallbackSeed) {
        const key = img?.currentSrc || img?.src || fallbackSeed || '';
        if (sampleCache.has(key)) return sampleCache.get(key);
        let result = null;
        if (img && img.complete && img.naturalWidth > 0 && samplerCtx) {
            try {
                const sameOrigin = key.startsWith(location.origin) || key.startsWith('/');
                if (sameOrigin) {
                    samplerCtx.drawImage(img, 0, 0, 12, 12);
                    const data = samplerCtx.getImageData(0, 0, 12, 12).data;
                    let r1 = 0, g1 = 0, b1 = 0, c1 = 0;
                    let r2 = 0, g2 = 0, b2 = 0, c2 = 0;
                    for (let i = 0; i < data.length; i += 4) {
                        const r = data[i], g = data[i + 1], b = data[i + 2];
                        const lum = (r + g + b) / 3;
                        if (lum < 22 || lum > 242) continue;
                        if (i < data.length / 2) { r1 += r; g1 += g; b1 += b; c1++; }
                        else { r2 += r; g2 += g; b2 += b; c2++; }
                    }
                    if (c1 > 4) {
                        const p1 = [Math.min(245, Math.round(r1 / c1 * 1.18)), Math.min(245, Math.round(g1 / c1 * 1.18)), Math.min(255, Math.round(b1 / c1 * 1.22))];
                        const p2 = c2 > 4
                            ? [Math.min(245, Math.round(r2 / c2 * 1.18)), Math.min(245, Math.round(g2 / c2 * 1.18)), Math.min(255, Math.round(b2 / c2 * 1.18))]
                            : [235, 208, 150];
                        result = [p1, p2];
                    }
                }
            } catch (_) {
                result = null;
            }
        }
        if (!result) result = hashPalette(fallbackSeed || key);
        if (sampleCache.size > 120) sampleCache.clear();
        sampleCache.set(key, result);
        return result;
    }

    function renderAmbientFrame() {
        ambientState.raf = 0;
        const lerp = 0.14;
        ambientState.curR1 += (ambientState.tgtR1 - ambientState.curR1) * lerp;
        ambientState.curG1 += (ambientState.tgtG1 - ambientState.curG1) * lerp;
        ambientState.curB1 += (ambientState.tgtB1 - ambientState.curB1) * lerp;
        ambientState.curR2 += (ambientState.tgtR2 - ambientState.curR2) * lerp;
        ambientState.curG2 += (ambientState.tgtG2 - ambientState.curG2) * lerp;
        ambientState.curB2 += (ambientState.tgtB2 - ambientState.curB2) * lerp;

        const r1 = Math.round(ambientState.curR1), g1 = Math.round(ambientState.curG1), b1 = Math.round(ambientState.curB1);
        const r2 = Math.round(ambientState.curR2), g2 = Math.round(ambientState.curG2), b2 = Math.round(ambientState.curB2);
        const key = `${r1},${g1},${b1}|${r2},${g2},${b2}`;

        if (key !== ambientState.lastKey) {
            ambientState.lastKey = key;
            // Draw exclusively to GPU-composited #ambient-canvas during animation;
            // never mutate :root CSS vars at 60Hz (avoids full-document style & backdrop-filter reflows).
            if (ambientCanvas && ambientCtx) {
                const w = ambientState.canvasW || ambientCanvas.width;
                const h = ambientState.canvasH || ambientCanvas.height;
                ambientCtx.clearRect(0, 0, w, h);
                const grad1 = ambientCtx.createRadialGradient(w * 0.56, h * 0.14, 10, w * 0.56, h * 0.14, w * 0.58);
                grad1.addColorStop(0, `rgba(${r1}, ${g1}, ${b1}, 0.22)`);
                grad1.addColorStop(1, 'rgba(0, 0, 0, 0)');
                ambientCtx.fillStyle = grad1;
                ambientCtx.fillRect(0, 0, w, h);

                const grad2 = ambientCtx.createRadialGradient(w * 0.88, h * 0.42, 10, w * 0.88, h * 0.42, w * 0.46);
                grad2.addColorStop(0, `rgba(${r2}, ${g2}, ${b2}, 0.14)`);
                grad2.addColorStop(1, 'rgba(0, 0, 0, 0)');
                ambientCtx.fillStyle = grad2;
                ambientCtx.fillRect(0, 0, w, h);
            }
        }

        const delta = Math.abs(ambientState.tgtR1 - ambientState.curR1) + Math.abs(ambientState.tgtG1 - ambientState.curG1) + Math.abs(ambientState.tgtB1 - ambientState.curB1)
            + Math.abs(ambientState.tgtR2 - ambientState.curR2) + Math.abs(ambientState.tgtG2 - ambientState.curG2) + Math.abs(ambientState.tgtB2 - ambientState.curB2);
        if (delta > 2.2 && !reduceMotion) {
            ambientState.raf = requestAnimationFrame(renderAmbientFrame);
        }
    }

    function setAmbientTarget(p1, p2) {
        ambientState.tgtR1 = p1[0]; ambientState.tgtG1 = p1[1]; ambientState.tgtB1 = p1[2];
        ambientState.tgtR2 = p2[0]; ambientState.tgtG2 = p2[1]; ambientState.tgtB2 = p2[2];
        if (!ambientState.raf) ambientState.raf = requestAnimationFrame(renderAmbientFrame);
    }

    function seedDetailAmbient() {
        const heroImg = document.querySelector('.detail-poster, .detail-backdrop img');
        if (heroImg) {
            const applyDetailBleed = () => {
                const titleSeed = document.querySelector('h1')?.textContent || '';
                const [p1, p2] = extractImagePalette(heroImg, titleSeed);
                setAmbientTarget(p1, p2);
            };
            if (heroImg.complete) applyDetailBleed();
            else heroImg.addEventListener('load', applyDetailBleed, {once: true});
        } else {
            renderAmbientFrame();
        }
    }
    seedDetailAmbient();

    /* ----------------------------------------------------------------------
       3. 3D Perspective Tilt & Specular Holographic Glare (60fps GPU)
       ---------------------------------------------------------------------- */
    const TILT_SELECTOR = '.movie-card, .discovery-card, .profile-film-poster, .taste-card';
    let activeTiltEl = null;
    let activeTiltRect = null;
    let lastAmbientShelfCard = null;
    let shelfAmbientTimer = 0;
    const clearTiltRect = () => { activeTiltRect = null; };
    window.addEventListener('scroll', clearTiltRect, {passive: true});
    window.addEventListener('resize', clearTiltRect, {passive: true});

    document.addEventListener('pointermove', event => {
        if (reduceMotion || event.pointerType === 'touch') return;
        const card = event.target.closest(TILT_SELECTOR);
        if (!card || card.closest('.view-shelf')) {
            if (activeTiltEl) {
                activeTiltEl.classList.remove('is-tilting');
                activeTiltEl.style.setProperty('--glare-opacity', '0');
                activeTiltEl = null;
                activeTiltRect = null;
            }
            if (card && card.closest('.view-shelf')) {
                if (lastAmbientShelfCard !== card) {
                    lastAmbientShelfCard = card;
                    clearTimeout(shelfAmbientTimer);
                    // Defer ambient canvas shift until the 200ms book-open animation is already underway
                    // so hover-start frame never stalls on canvas/getImageData readback.
                    const targetCard = card;
                    shelfAmbientTimer = setTimeout(() => {
                        if (lastAmbientShelfCard !== targetCard || !targetCard.isConnected) return;
                        const img = targetCard.querySelector('.shelf-card-backdrop-img, .movie-card-poster, .shelf-spine-art');
                        const seed = targetCard.dataset.title || targetCard.querySelector('h2, h3, strong')?.textContent || '';
                        const [p1, p2] = extractImagePalette(img, seed);
                        setAmbientTarget(p1, p2);
                    }, 90);
                }
            }
            return;
        }
        if (activeTiltEl && activeTiltEl !== card) {
            activeTiltEl.classList.remove('is-tilting');
            activeTiltEl.style.setProperty('--glare-opacity', '0');
            activeTiltRect = null;
        }
        if (activeTiltEl !== card) {
            activeTiltEl = card;
            activeTiltRect = card.getBoundingClientRect();
            const img = card.querySelector('img');
            const seed = card.dataset.title || card.querySelector('h2, h3, strong')?.textContent || '';
            const [p1, p2] = extractImagePalette(img, seed);
            setAmbientTarget(p1, p2);
        }
        const rect = activeTiltRect || (activeTiltRect = card.getBoundingClientRect());
        if (!rect.width || !rect.height) return;
        const px = (event.clientX - rect.left) / rect.width;
        const py = (event.clientY - rect.top) / rect.height;
        const ry = ((px - 0.5) * 9).toFixed(2) + 'deg';
        const rx = ((0.5 - py) * 9).toFixed(2) + 'deg';
        card.classList.add('is-tilting');
        card.style.setProperty('--rx', rx);
        card.style.setProperty('--ry', ry);
        card.style.setProperty('--gx', Math.round(px * 100) + '%');
        card.style.setProperty('--gy', Math.round(py * 100) + '%');
        card.style.setProperty('--glare-opacity', '1');
    }, {passive: true});

    document.addEventListener('pointerleave', () => {
        if (activeTiltEl) {
            activeTiltEl.classList.remove('is-tilting');
            activeTiltEl.style.setProperty('--glare-opacity', '0');
            activeTiltEl = null;
            activeTiltRect = null;
        }
    }, {passive: true});

    // Touch / click support for 3D Spatial Shelf books:
    // - Desktop (hover): hover opens book, click opens detail without sticking
    // - Mobile / touch: 1st tap opens book, 2nd tap on open book navigates to detail, tap outside closes
    const canHoverShelf = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    document.addEventListener('click', event => {
        const shelfCard = event.target.closest('.view-shelf .movie-card');
        if (shelfCard) {
            const list = shelfCard.closest('.view-shelf');
            if (!list) return;
            const detailLink = shelfCard.querySelector('.movie-card-body h2 a[href], .poster-link[href]');
            if (canHoverShelf()) {
                if (event.target.closest('.shelf-spine-face')) {
                    list.querySelectorAll('.movie-card.is-shelf-open').forEach(c => c.classList.remove('is-shelf-open'));
                    if (detailLink) detailLink.click();
                }
                return;
            }
            // Touch / mobile: allow direct taps on action buttons/forms inside an already-open card
            const isActionControl = Boolean(event.target.closest('button, form, input, select, textarea, .movie-card-quick-dock, .public-showcase-action, .public-showcase-saved-pill'));
            const alreadyOpen = shelfCard.classList.contains('is-shelf-open');
            if (!alreadyOpen) {
                event.preventDefault();
                event.stopPropagation();
                list.querySelectorAll('.movie-card.is-shelf-open').forEach(c => c.classList.remove('is-shelf-open'));
                shelfCard.classList.add('is-shelf-open');
                const img = shelfCard.querySelector('.shelf-card-backdrop-img, .movie-card-poster, .shelf-spine-art');
                const seed = shelfCard.dataset.title || shelfCard.querySelector('h2, h3, strong')?.textContent || '';
                const [p1, p2] = extractImagePalette(img, seed);
                setAmbientTarget(p1, p2);
                return;
            }
            if (isActionControl) return;
            // 2nd tap anywhere on the opened book → go straight to movie detail page
            if (detailLink) {
                event.preventDefault();
                event.stopPropagation();
                shelfCard.classList.remove('is-shelf-open');
                softNavigate(detailLink.href, {push: true, preview: extractNavPreview(detailLink)});
            }
            return;
        }
        const openCards = document.querySelectorAll('.view-shelf .movie-card.is-shelf-open');
        if (openCards.length) {
            openCards.forEach(c => c.classList.remove('is-shelf-open'));
        }
    }, true);

    /* ----------------------------------------------------------------------
       4. Zero-Cut Cinema Shared-Element FLIP Poster Transitions
       ---------------------------------------------------------------------- */
    const FLIP_KEY = 'mml-poster-flip';
    document.addEventListener('click', event => {
        if (reduceMotion || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
        const link = event.target.closest('a[href*="/movie/"], a[href*="/catalog_movie/"]');
        if (!link) return;
        const card = link.closest('.movie-card, .discovery-card, .catalog-card, .profile-film, .lobby-hero');
        const img = card?.querySelector('img');
        if (!img) return;
        const rect = img.getBoundingClientRect();
        if (rect.width < 20 || rect.height < 20) return;
        try {
            sessionStorage.setItem(FLIP_KEY, JSON.stringify({
                href: new URL(link.href, location.origin).pathname,
                left: rect.left,
                top: rect.top,
                width: rect.width,
                height: rect.height,
                ts: Date.now()
            }));
        } catch (_) {}
    });

    function playFlipPoster() {
        if (reduceMotion) return;
        let saved = null;
        try {
            const raw = sessionStorage.getItem(FLIP_KEY);
            if (raw) {
                sessionStorage.removeItem(FLIP_KEY);
                saved = JSON.parse(raw);
            }
        } catch (_) {}
        if (!saved || Date.now() - saved.ts > 2500 || saved.href !== location.pathname) return;
        const target = document.querySelector('.detail-poster');
        if (!target) return;
        const end = target.getBoundingClientRect();
        if (!end.width || !end.height) return;
        const dx = saved.left - end.left;
        const dy = saved.top - end.top;
        const sw = saved.width / end.width;
        const sh = saved.height / end.height;
        target.animate([
            {transformOrigin: 'top left', transform: `translate(${dx}px, ${dy}px) scale(${sw}, ${sh})`, borderRadius: '9px'},
            {transformOrigin: 'top left', transform: 'translate(0, 0) scale(1, 1)', borderRadius: '14px'}
        ], {
            duration: 320,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)'
        });
    }
    playFlipPoster();

    /* ----------------------------------------------------------------------
       5. Sliding Pill Filter Capsule Indicator
       ---------------------------------------------------------------------- */
    let pillRaf = 0;
    function positionSlidingPillNow(group, pill, active, createdNow) {
        if (!group?.isConnected || !pill?.isConnected) return;
        if (!active) {
            pill.style.setProperty('opacity', '0');
            delete pill.dataset.positionedFor;
            if (createdNow) {
                void pill.offsetWidth;
                pill.style.transition = '';
            }
            return;
        }
        group.classList.add('has-sliding-pill');
        const gRect = group.getBoundingClientRect();
        const aRect = active.getBoundingClientRect();
        if (!aRect.width || !aRect.height) return;
        const x = aRect.left - gRect.left - 5;
        const y = aRect.top - gRect.top - 5;
        pill.style.setProperty('width', `${aRect.width}px`);
        pill.style.setProperty('height', `${aRect.height}px`);
        pill.style.setProperty('transform', `translate(${x}px, ${y}px)`);
        pill.style.setProperty('opacity', '1');
        pill.dataset.positionedFor = `${active.getAttribute('href') || '1'}|${window.innerWidth}`;
        if (createdNow) {
            void pill.offsetWidth;
            pill.style.transition = '';
        }
    }

    function updateSlidingPill(root = document, {sync = false, force = false} = {}) {
        const scope = root && typeof root.querySelector === 'function' ? root : document;
        const group = scope.querySelector('.filter-group');
        if (!group) return;
        let pill = group.querySelector('.filter-pill-indicator');
        const createdNow = !pill;
        if (!pill) {
            pill = document.createElement('span');
            pill.className = 'filter-pill-indicator';
            pill.setAttribute('aria-hidden', 'true');
            pill.style.transition = 'none';
            group.prepend(pill);
        }
        const active = group.querySelector('.active-filter');
        const targetKey = active ? `${active.getAttribute('href') || '1'}|${window.innerWidth}` : '';
        if (!force && !createdNow && active && pill.dataset.positionedFor === targetKey && pill.style.opacity === '1') {
            return;
        }
        if (sync) {
            positionSlidingPillNow(group, pill, active, createdNow);
            return;
        }
        if (pillRaf) cancelAnimationFrame(pillRaf);
        pillRaf = requestAnimationFrame(() => {
            pillRaf = 0;
            positionSlidingPillNow(group, pill, active, createdNow);
        });
    }
    updateSlidingPill(document, {sync: false});
    window.addEventListener('resize', () => updateSlidingPill(document, {sync: false, force: true}), {passive: true});

    /* ----------------------------------------------------------------------
       6. Micro-Particle Heart Burst on Person / Movie Favorite Toggle
       ---------------------------------------------------------------------- */
    const particleCanvas = document.getElementById('particle-canvas');
    const particles = [];
    let particleRaf = 0;

    function tickParticles() {
        if (!particleCanvas) { particleRaf = 0; return; }
        const ctx = particleCanvas.getContext('2d');
        particleCanvas.width = window.innerWidth;
        particleCanvas.height = window.innerHeight;
        ctx.clearRect(0, 0, particleCanvas.width, particleCanvas.height);
        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.x += p.vx;
            p.y += p.vy;
            p.vy += 0.14;
            p.life -= 0.026;
            if (p.life <= 0) {
                particles.splice(i, 1);
                continue;
            }
            ctx.globalAlpha = Math.max(0, p.life);
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
        }
        particleRaf = particles.length ? requestAnimationFrame(tickParticles) : 0;
    }

    function spawnHeartBurst(originEl) {
        if (reduceMotion || !particleCanvas || !originEl) return;
        const rect = originEl.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const colors = ['#ff7695', '#ebd096', '#cbb9ff', '#ff9eb5'];
        for (let i = 0; i < 16; i++) {
            const angle = (Math.PI * 2 * i) / 16 + (Math.random() - 0.5) * 0.3;
            const speed = 1.8 + Math.random() * 3.2;
            particles.push({
                x: cx,
                y: cy,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - 1.2,
                size: 2 + Math.random() * 2.5,
                color: colors[i % colors.length],
                life: 1
            });
        }
        if (!particleRaf) particleRaf = requestAnimationFrame(tickParticles);
    }

    document.addEventListener('click', event => {
        const favBtn = event.target.closest('.person-favorite-button, form[action*="/favorite/"] button');
        if (favBtn && favBtn.getAttribute('aria-pressed') !== 'true') {
            spawnHeartBurst(favBtn);
        }
    });

    /* ----------------------------------------------------------------------
       7. Scrollytelling Counters & Reveal Observer (/stats & Lists)
       ---------------------------------------------------------------------- */
    function animateCounters() {
        document.querySelectorAll('[data-count-target]').forEach(node => {
            if (node.dataset.counted) return;
            node.dataset.counted = '1';
            const raw = Number(node.dataset.countTarget);
            if (!Number.isFinite(raw) || reduceMotion || raw === 0) return;
            const decimals = Number(node.dataset.countDecimals || '0');
            const prefix = node.dataset.countPrefix || '';
            const suffix = node.dataset.countSuffix || '';
            const start = performance.now();
            const duration = 760;
            const step = now => {
                const progress = Math.min(1, (now - start) / duration);
                const eased = 1 - Math.pow(1 - progress, 3);
                const current = (raw * eased).toFixed(decimals);
                node.textContent = `${prefix}${current}${suffix}`;
                if (progress < 1) requestAnimationFrame(step);
                else node.textContent = `${prefix}${raw.toFixed(decimals).replace(/\.0$/, decimals ? '.0' : '')}${suffix}`;
            };
            requestAnimationFrame(step);
        });
    }
    animateCounters();

    /* ----------------------------------------------------------------------
       8. Discovery Dial ("Keşif Kadranı") — owned directly by recommendations.js
       ---------------------------------------------------------------------- */
    function initDiscoveryTuner() {}

    /* ----------------------------------------------------------------------
       9. Explore Cinema Lobby — Live Hero Showcase & Hide-Library Switch
       ---------------------------------------------------------------------- */
    let activeLobbyHeroTimer = 0;
    function applyLobbyHideCurrent() {
        const toggle = document.querySelector('[data-lobby-hide-library]');
        if (!toggle) return;
        const hide = toggle.checked;
        document.querySelectorAll('.discovery-home .discovery-card').forEach(card => {
            const inLib = Boolean(card.querySelector('.in-library, .discovery-library-badge'));
            card.classList.toggle('is-hidden-by-toggle', hide && inLib);
        });
    }
    document.addEventListener('library-movie-added', () => setTimeout(applyLobbyHideCurrent, 40));

    function initExploreLobby() {
        clearInterval(activeLobbyHeroTimer);
        const lobbyHero = document.querySelector('[data-lobby-hero]');
        if (lobbyHero) {
            if (lobbyHero.dataset.cinemaBound !== '1') {
                lobbyHero.dataset.cinemaBound = '1';
                let heroItems = [];
                let heroIdx = 0;
                let hydratedFromTrending = false;

                function startHeroTimer() {
                    clearInterval(activeLobbyHeroTimer);
                    if (!reduceMotion && heroItems.length > 1 && lobbyHero.isConnected) {
                        activeLobbyHeroTimer = setInterval(() => {
                            if (!document.hidden && lobbyHero.isConnected) renderHeroSlide(heroIdx + 1);
                        }, 6500);
                    }
                }

                function renderHeroSlide(idx) {
                    if (!heroItems.length) return;
                    heroIdx = (idx + heroItems.length) % heroItems.length;
                    const item = heroItems[heroIdx];
                    const titleEl = lobbyHero.querySelector('[data-hero-title]');
                    const metaEl = lobbyHero.querySelector('[data-hero-meta]');
                    const linkEl = lobbyHero.querySelector('[data-hero-open]');
                    const posterLinkEl = lobbyHero.querySelector('[data-hero-poster-link]');
                    const posterImgEl = lobbyHero.querySelector('[data-hero-poster]');
                    const bgImgEl = lobbyHero.querySelector('[data-hero-bg]');
                    if (titleEl) titleEl.textContent = item.title;
                    if (metaEl) metaEl.textContent = item.meta;
                    if (linkEl) linkEl.href = item.href;
                    if (posterLinkEl) posterLinkEl.href = item.href;
                    if (posterImgEl) {
                        if (item.posterSrc) {
                            posterImgEl.src = item.posterSrc;
                            posterImgEl.alt = item.title;
                            posterImgEl.hidden = false;
                        } else {
                            posterImgEl.hidden = true;
                        }
                    }
                    if (bgImgEl) {
                        if (item.posterSrc) {
                            bgImgEl.src = item.posterSrc;
                            bgImgEl.hidden = false;
                        } else {
                            bgImgEl.hidden = true;
                        }
                    }
                    if (item.posterSrc && lobbyHero.isConnected) {
                        const img = lobbyHero.querySelector(`[data-hero-slide="${heroIdx}"] img`);
                        const [p1, p2] = extractImagePalette(img, item.title);
                        setAmbientTarget(p1, p2);
                    }
                    lobbyHero.querySelectorAll('[data-hero-slide]').forEach((btn, i) => {
                        btn.classList.toggle('is-active', i === heroIdx);
                        btn.setAttribute('aria-pressed', String(i === heroIdx));
                    });
                }

                function collectHeroCards() {
                    for (const sel of ['#discovery-trending', '#discovery-popular', '#discovery-top-rated']) {
                        const found = [...document.querySelectorAll(`${sel} .discovery-card`)].slice(0, 5);
                        if (found.length) return found;
                    }
                    return [];
                }

                function hydrateHeroFromTrending() {
                    const trendingCards = [...document.querySelectorAll('#discovery-trending .discovery-card')].slice(0, 5);
                    const cards = trendingCards.length ? trendingCards : collectHeroCards();
                    if (!cards.length) return;
                    const nextItems = cards.map(card => {
                        const titleLink = card.querySelector('h3 a');
                        const img = card.querySelector('.discovery-poster img');
                        const meta = card.querySelector('.discovery-card-meta')?.textContent.replace(/\s+/g, ' ').trim() || '';
                        return {
                            title: titleLink?.textContent.trim() || '',
                            href: titleLink?.getAttribute('href') || '/search',
                            posterSrc: img?.getAttribute('src') || '',
                            meta
                        };
                    }).filter(x => x.title);
                    if (!nextItems.length) return;
                    heroItems = nextItems;
                    hydratedFromTrending = trendingCards.length > 0;
                    const thumbsWrap = lobbyHero.querySelector('[data-hero-thumbs]');
                    if (thumbsWrap) {
                        thumbsWrap.replaceChildren(...heroItems.map((item, idx) => {
                            const btn = document.createElement('button');
                            btn.type = 'button';
                            btn.className = 'lobby-hero-thumb' + (idx === 0 ? ' is-active' : '');
                            btn.dataset.heroSlide = String(idx);
                            btn.setAttribute('aria-label', item.title);
                            btn.setAttribute('aria-pressed', String(idx === 0));
                            if (item.posterSrc) {
                                const im = document.createElement('img');
                                im.src = item.posterSrc;
                                im.alt = '';
                                im.loading = 'lazy';
                                btn.append(im);
                            } else {
                                btn.textContent = '◈';
                            }
                            btn.addEventListener('click', () => {
                                clearInterval(activeLobbyHeroTimer);
                                renderHeroSlide(idx);
                            });
                            return btn;
                        }));
                    }
                    renderHeroSlide(0);
                    lobbyHero.hidden = false;
                    startHeroTimer();
                }

                lobbyHero._rehydrateHero = () => {
                    const titleText = lobbyHero.querySelector('[data-hero-title]')?.textContent.trim();
                    if (!heroItems.length || !titleText) {
                        hydrateHeroFromTrending();
                    } else {
                        renderHeroSlide(heroIdx);
                        lobbyHero.hidden = false;
                        startHeroTimer();
                    }
                };

                const feeds = ['#discovery-trending', '#discovery-popular', '#discovery-top-rated']
                    .map(sel => document.querySelector(`${sel} [data-discovery-feed]`))
                    .filter(Boolean);
                if (feeds.length) {
                    const mo = new MutationObserver(records => {
                        const trendingChanged = records.some(r => r.target.closest?.('#discovery-trending'));
                        if (!hydratedFromTrending || trendingChanged) hydrateHeroFromTrending();
                    });
                    feeds.forEach(f => mo.observe(f, {childList: true}));
                    hydrateHeroFromTrending();
                }
            } else if (typeof lobbyHero._rehydrateHero === 'function') {
                lobbyHero._rehydrateHero();
            }
        }

        const lobbyHideToggle = document.querySelector('[data-lobby-hide-library]');
        if (lobbyHideToggle && lobbyHideToggle.dataset.cinemaBound !== '1') {
            lobbyHideToggle.dataset.cinemaBound = '1';
            lobbyHideToggle.addEventListener('change', applyLobbyHideCurrent);
        }
    }
    initExploreLobby();

    /* ----------------------------------------------------------------------
       9b. Home Cinema Spotlight Switcher
       ---------------------------------------------------------------------- */
    function initHomeSpotlight() {
        const homeSpotlight = document.querySelector('[data-home-spotlight]');
        if (!homeSpotlight || homeSpotlight.dataset.cinemaBound === '1') return;
        homeSpotlight.dataset.cinemaBound = '1';
        const bgImg = homeSpotlight.querySelector('[data-spotlight-bg]');
        const ambientBgImg = document.getElementById('home-ambient-bg-img');
        const titleEl = homeSpotlight.querySelector('[data-spotlight-title]');
        const metaEl = homeSpotlight.querySelector('[data-spotlight-meta]');
        const overviewEl = homeSpotlight.querySelector('[data-spotlight-overview]');
        const linkEl = homeSpotlight.querySelector('[data-spotlight-link]');
        const picks = [...homeSpotlight.querySelectorAll('[data-spotlight-pick]')];

        const activatePick = btn => {
            if (!btn) return;
            picks.forEach(p => {
                const active = p === btn;
                p.classList.toggle('is-active', active);
                p.setAttribute('aria-pressed', String(active));
            });
            const title = btn.dataset.title || '';
            const year = btn.dataset.year || '';
            const rating = btn.dataset.rating || '';
            const overview = btn.dataset.overview || '';
            const href = btn.dataset.href || '/search';
            const backdrop = btn.dataset.backdrop || '';
            if (titleEl) titleEl.textContent = title;
            if (metaEl) {
                metaEl.textContent = [year, rating ? `★ ${rating}` : ''].filter(Boolean).join(' · ');
            }
            if (overviewEl) {
                overviewEl.textContent = overview;
                overviewEl.hidden = !overview;
            }
            if (linkEl) linkEl.href = href;
            if (backdrop) {
                if (bgImg) bgImg.src = backdrop;
                if (ambientBgImg) ambientBgImg.src = backdrop;
            }
            const img = btn.querySelector('img');
            const [p1, p2] = extractImagePalette(img, title);
            setAmbientTarget(p1, p2);
        };

        picks.forEach(btn => {
            btn.addEventListener('click', () => activatePick(btn));
        });
    }
    initHomeSpotlight();

    /* ----------------------------------------------------------------------
       10. Live Public/Private Showcase Visibility Matrix & Drag-Drop Booth
       ---------------------------------------------------------------------- */
    function initImportBooth() {
        const importCard = document.getElementById('external-import');
        if (!importCard || importCard.dataset.cinemaBound === '1') return;
        importCard.dataset.cinemaBound = '1';
        const fileInput = document.getElementById('external-import-file');
        const booth = importCard.querySelector('[data-import-booth]');
        const fileReadout = importCard.querySelector('[data-import-filename]');
        const form = importCard.querySelector('form');

        if (fileInput && fileReadout) {
            fileInput.addEventListener('change', () => {
                const f = fileInput.files?.[0];
                if (f) fileReadout.textContent = `${f.name} (${Math.max(1, Math.round(f.size / 1024))} KB)`;
            });
        }
        if (booth && fileInput) {
            booth.addEventListener('click', e => {
                if (e.target === fileInput || e.target.closest('label')) return;
                fileInput.click();
            });
            booth.addEventListener('dragover', e => { e.preventDefault(); booth.classList.add('is-dragover'); });
            booth.addEventListener('dragleave', () => booth.classList.remove('is-dragover'));
            booth.addEventListener('drop', e => {
                e.preventDefault();
                booth.classList.remove('is-dragover');
                if (e.dataTransfer?.files?.length) {
                    fileInput.files = e.dataTransfer.files;
                    fileInput.dispatchEvent(new Event('change', {bubbles: true}));
                }
            });
        }
        if (form) {
            form.addEventListener('submit', () => {
                importCard.classList.add('is-importing');
            });
        }
    }

    let settingsScrollToken = 0;
    function scrollIntoViewAsync(element, options) {
        const result = element.scrollIntoView(options);
        if (result instanceof Promise) return result;
        return new Promise(resolve => {
            let timeoutId;
            const finish = () => {
                clearTimeout(timeoutId);
                window.removeEventListener('scrollend', finish);
                window.removeEventListener('scroll', onScroll);
                resolve();
            };
            const onScroll = () => {
                clearTimeout(timeoutId);
                timeoutId = setTimeout(finish, 110);
            };
            window.addEventListener('scrollend', finish, {once: true});
            window.addEventListener('scroll', onScroll, {passive: true});
            timeoutId = setTimeout(finish, 110);
        });
    }

    document.addEventListener('click', async event => {
        const pill = event.target.closest('.settings-jump-pills a[href^="#"], a.profile-private-jump[href^="#"]');
        if (!pill) return;
        const hash = pill.getAttribute('href');
        if (!hash || hash.length < 2) return;
        const target = document.getElementById(decodeURIComponent(hash.slice(1)));
        if (!target) return;
        event.preventDefault();
        const token = ++settingsScrollToken;
        document.querySelectorAll('.is-jump-highlight').forEach(el => el.classList.remove('is-jump-highlight'));
        const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
        try { history.replaceState(history.state, '', hash); } catch (_) {}
        await scrollIntoViewAsync(target, {behavior: reduceMotion ? 'auto' : 'smooth', block: 'start'});
        if (token !== settingsScrollToken) return;
        target.classList.add('is-jump-highlight');
        const heading = target.querySelector('h2, h3');
        if (heading) {
            if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
            heading.focus({preventScroll: true});
        }
        setTimeout(() => {
            if (token === settingsScrollToken) target.classList.remove('is-jump-highlight');
        }, 1600);
    });

    const showcaseForm = document.querySelector('[data-showcase-editor]');
    if (showcaseForm) {
        const syncVisibilityPreview = () => {
            const showRatings = showcaseForm.querySelector('input[name="show_ratings"]')?.checked;
            const showStats = showcaseForm.querySelector('input[name="show_stats"]')?.checked;
            const showPeople = showcaseForm.querySelector('input[name="show_people"]')?.checked;
            const showStudios = showcaseForm.querySelector('input[name="show_studios"]')?.checked;
            const showShelves = showcaseForm.querySelector('input[name="show_shelves"]')?.checked;
            const ratingItem = document.querySelector('[data-vis-item="ratings"]');
            const statsItem = document.querySelector('[data-vis-item="stats"]');
            const peopleItem = document.querySelector('[data-vis-item="people"]');
            const studiosItem = document.querySelector('[data-vis-item="studios"]');
            const shelvesItem = document.querySelector('[data-vis-item="shelves"]');
            const shelvesPicker = showcaseForm.querySelector('[data-showcase-shelves-picker]');
            if (ratingItem) ratingItem.dataset.visOff = String(!showRatings);
            if (statsItem) statsItem.dataset.visOff = String(!showStats);
            if (peopleItem) peopleItem.dataset.visOff = String(!showPeople);
            if (studiosItem) studiosItem.dataset.visOff = String(!showStudios);
            if (shelvesItem) shelvesItem.dataset.visOff = String(!showShelves);
            if (shelvesPicker) shelvesPicker.classList.toggle('is-disabled', !showShelves);
        };
        showcaseForm.addEventListener('change', event => {
            const target = event.target;
            if (target instanceof HTMLInputElement && target.name === 'shared_shelf_ids' && target.checked) {
                const master = showcaseForm.querySelector('input[name="show_shelves"]');
                if (master && !master.checked) master.checked = true;
            }
            syncVisibilityPreview();
        });
        syncVisibilityPreview();
    }

    let publicShelvesBound = false;
    function initPublicProfileShelves() {
        const getLists = () => [...document.querySelectorAll('[data-public-shelf-list]')];
        const lists = getLists();
        if (!lists.length) return;
        const packList = list => {
            const cards = [...list.querySelectorAll('.movie-card')];
            if (!cards.length) return;
            cards.forEach((c, i) => { if (!c.dataset.origIndex) c.dataset.origIndex = String(i); });
            cards.sort((a, b) => Number(a.dataset.origIndex || 0) - Number(b.dataset.origIndex || 0));
            if (!list.classList.contains('view-shelf')) {
                const frag = document.createDocumentFragment();
                cards.forEach(c => frag.appendChild(c));
                list.replaceChildren(frag);
                delete list.dataset.packedPerRow;
                return;
            }
            const styles = getComputedStyle(list);
            const padX = (parseFloat(styles.paddingLeft) || 0) + (parseFloat(styles.paddingRight) || 0);
            const available = Math.max(260, (list.clientWidth || window.innerWidth) - padX - 4);
            const narrow = window.innerWidth <= 680;
            const collapsed = narrow ? 52 : 64;
            const gap = narrow ? 6 : 8;
            const perRow = Math.max(1, Math.floor((available + gap) / (collapsed + gap)));
            if (list.dataset.packedPerRow === String(perRow) && list.querySelector(':scope > .shelf-row')) return;
            list.dataset.packedPerRow = String(perRow);
            const frag = document.createDocumentFragment();
            for (let i = 0; i < cards.length; i += perRow) {
                const row = document.createElement('div');
                row.className = 'shelf-row';
                const end = Math.min(i + perRow, cards.length);
                if (end - i === perRow && perRow >= 4) row.classList.add('is-full-row');
                for (let j = i; j < end; j++) row.appendChild(cards[j]);
                frag.appendChild(row);
            }
            list.replaceChildren(frag);
        };
        const applyMode = (section, mode) => {
            const active = mode === 'posters' ? 'posters' : 'shelf';
            getLists().forEach(list => {
                if ((list.dataset.publicSection || 'shelves') !== section) return;
                list.classList.toggle('view-shelf', active === 'shelf');
                list.classList.toggle('view-posters', active === 'posters');
                packList(list);
            });
            document.querySelectorAll(`[data-public-view][data-public-target="${section}"]`).forEach(btn => {
                btn.setAttribute('aria-pressed', String(btn.dataset.publicView === active));
            });
        };
        applyMode('featured', 'posters');
        applyMode('shelves', 'shelf');
        if (!publicShelvesBound) {
            publicShelvesBound = true;
            document.addEventListener('click', event => {
                const btn = event.target.closest('[data-public-view]');
                if (!btn) return;
                const target = btn.dataset.publicTarget || 'shelves';
                applyMode(target, btn.dataset.publicView);
            });
            window.addEventListener('resize', () => {
                getLists().forEach(list => {
                    if (list.classList.contains('view-shelf')) packList(list);
                });
            }, {passive: true});
        }
    }
    initPublicProfileShelves();
    initImportBooth();

    /* ----------------------------------------------------------------------
       11. Universal Ctrl+K / ⌘K Spotlight Command Palette
       ---------------------------------------------------------------------- */
    const dialog = document.getElementById('command-palette');
    if (dialog) {
        const cmdInput = document.getElementById('command-palette-input');
        const cmdBody = document.getElementById('command-palette-body');
        let cmdIndex = 0;
        let cmdRows = [];
        let cmdTimer = 0;
        let cmdController = null;
        let lastSearchCache = {q: '', library: [], catalog: []};

        function getStaticCommands() {
            const LANG_CYCLE = [
                ['en', 'English (EN)'],
                ['tr', 'Türkçe (TR)'],
                ['es', 'Español (ES)'],
                ['de', 'Deutsch (DE)'],
                ['pt', 'Português (PT)'],
                ['fr', 'Français (FR)'],
                ['it', 'Italiano (IT)'],
                ['sv', 'Svenska (SV)'],
            ];
            const currentLang = (document.documentElement.lang || 'en').toLowerCase().slice(0, 2);
            const curIdx = Math.max(0, LANG_CYCLE.findIndex(([c]) => c === currentLang));
            const [nextLang, nextLangLabel] = LANG_CYCLE[(curIdx + 1) % LANG_CYCLE.length];
            return [
                {
                    group: t('Quick actions'),
                    title: t('3D Spatial Shelf view'),
                    subtitle: t('View your collection as physical 3D spines'),
                    badge: '1',
                    run: () => switchViewCommand('shelf')
                },
                {
                    group: t('Quick actions'),
                    title: t('Cinematic Poster Grid'),
                    subtitle: t('Portrait posters with dynamic glare & note badges'),
                    badge: '2',
                    run: () => switchViewCommand('posters')
                },
                {
                    group: t('Quick actions'),
                    title: t("Critic's Editorial List"),
                    subtitle: t('Filmstrip dossier with director, date & journal'),
                    badge: '3',
                    run: () => switchViewCommand('cards')
                },
                {
                    group: t('Quick actions'),
                    title: `${t('Switch interface language')} → ${nextLangLabel}`,
                    subtitle: t('Instant bilingual interface switch'),
                    badge: nextLang.toUpperCase(),
                    run: () => switchLanguageCommand(nextLang)
                },
                {
                    group: t('Navigate'),
                    title: t('Home'),
                    subtitle: t('Featured Cinema Showcase'),
                    badge: 'G H',
                    run: () => softNavigate('/home')
                },
                {
                    group: t('Navigate'),
                    title: t('Library'),
                    subtitle: t('Your personal collection'),
                    badge: 'G L',
                    run: () => softNavigate('/')
                },
                {
                    group: t('Navigate'),
                    title: t('Explore'),
                    subtitle: t('Trending, top rated & genre portals'),
                    badge: 'G E',
                    run: () => { dialog.close(); softNavigate('/search'); }
                },
                {
                    group: t('Navigate'),
                    title: t('For you'),
                    subtitle: t('3-mode personal discovery frequency dial'),
                    badge: 'G R',
                    run: () => { dialog.close(); softNavigate('/recommendations'); }
                },
                {
                    group: t('Navigate'),
                    title: t('Cinema stats'),
                    subtitle: t('Constellation radar, heatmap & auteur podium'),
                    badge: 'G S',
                    run: () => { dialog.close(); softNavigate('/stats'); }
                },
                {
                    group: t('Navigate'),
                    title: t('Social'),
                    subtitle: t('Public showcases & watched this week'),
                    badge: 'G C',
                    run: () => { dialog.close(); softNavigate('/social'); }
                },
                {
                    group: t('Navigate'),
                    title: t('Feed'),
                    subtitle: t('Community feed & film posts'),
                    badge: 'G F',
                    run: () => { dialog.close(); softNavigate('/feed'); }
                },
                {
                    group: t('Navigate'),
                    title: t('Favorite people'),
                    subtitle: t('Private actors & directors collection'),
                    badge: 'G P',
                    run: () => { dialog.close(); softNavigate('/people/favorites'); }
                },
                {
                    group: t('Navigate'),
                    title: t('Import from Letterboxd or IMDb'),
                    subtitle: t('Bring .zip or .csv history into your vault'),
                    badge: '↗',
                    run: () => { dialog.close(); softNavigate('/settings#external-import'); }
                }
            ];
        }

        function switchViewCommand(mode) {
            try { localStorage.setItem('mml-library-view', mode); } catch (_) {}
            dialog.close();
            const btn = document.querySelector(`[data-library-view="${mode}"]`);
            if (btn) btn.click();
            else softNavigate('/');
        }

        async function switchLanguageCommand(lang) {
            const fd = new FormData();
            fd.set('language', lang);
            fd.set('stay', '1');
            try {
                const res = await window.MovieListHTTP.fetch('/settings/language', {
                    method: 'POST',
                    body: fd,
                    headers: {'X-CSRF-Token': getCsrf(), 'Accept': 'application/json'}
                });
                if (res.ok) location.reload();
            } catch (_) {}
        }

        async function quickAddFromSpotlight(tmdbId, watched, buttonEl) {
            buttonEl.disabled = true;
            const fd = new FormData();
            fd.set('movie_id', String(tmdbId));
            fd.set('next', location.pathname + location.search);
            try {
                const endpoint = watched ? '/add_watched_from_catalog' : '/add_from_catalog';
                const res = await window.MovieListHTTP.fetch(endpoint, {
                    method: 'POST',
                    body: fd,
                    headers: {'X-CSRF-Token': getCsrf(), 'Accept': 'application/json'}
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || 'Error');
                const parent = buttonEl.closest('.command-inline-actions');
                if (parent) {
                    const badge = document.createElement('span');
                    badge.className = 'command-mini-btn is-saved';
                    badge.textContent = watched ? `✓ ${t('Watched')}` : `✓ ${t('In your library')}`;
                    parent.replaceChildren(badge);
                }
                const hit = lastSearchCache.catalog.find(c => c.kind === 'movie' && c.tmdb_id === tmdbId);
                if (hit) hit.library = {id: data.id, status: data.status};
                document.dispatchEvent(new CustomEvent('library-movie-added', {
                    detail: {tmdbId: String(tmdbId), restoreFocus: false, status: data.status, editUrl: data.edit_url}
                }));
            } catch (_) {
                buttonEl.disabled = false;
            }
        }

        function setActiveRow(nextIdx) {
            if (!cmdRows.length) return;
            cmdIndex = (nextIdx + cmdRows.length) % cmdRows.length;
            cmdRows.forEach((r, idx) => {
                r.el.setAttribute('aria-selected', String(idx === cmdIndex));
                if (idx === cmdIndex) r.el.scrollIntoView({block: 'nearest'});
            });
        }

        function renderCommandPalette() {
            const q = (cmdInput?.value || '').trim();
            const qFold = q.toLowerCase();
            cmdBody.replaceChildren();
            cmdRows = [];

            const addSection = (label, items) => {
                if (!items.length) return;
                const heading = document.createElement('div');
                heading.className = 'command-group-label';
                heading.textContent = label;
                const ul = document.createElement('ul');
                ul.className = 'command-list';
                ul.setAttribute('role', 'listbox');
                for (const item of items) {
                    const li = document.createElement('li');
                    li.className = 'command-row';
                    li.setAttribute('role', 'option');
                    li.setAttribute('aria-selected', 'false');

                    const main = document.createElement('div');
                    main.className = 'command-row-main';

                    if (item.image) {
                        const img = document.createElement('img');
                        img.className = 'command-thumb';
                        img.src = item.image;
                        img.alt = '';
                        main.append(img);
                    } else {
                        const chip = document.createElement('span');
                        chip.className = item.isMedia ? 'command-thumb' : 'command-icon-chip';
                        chip.textContent = item.symbol || '✦';
                        main.append(chip);
                    }

                    const text = document.createElement('div');
                    text.className = 'command-row-text';
                    const st = document.createElement('strong');
                    st.textContent = item.title;
                    const sm = document.createElement('small');
                    sm.textContent = item.subtitle || '';
                    text.append(st, sm);
                    main.append(text);
                    li.append(main);

                    const actions = document.createElement('div');
                    actions.className = 'command-inline-actions';
                    if (item.tmdbMovie) {
                        if (item.tmdbMovie.library) {
                            const saved = document.createElement('span');
                            saved.className = 'command-mini-btn is-saved';
                            saved.textContent = item.tmdbMovie.library.status === 'Watched' ? `✓ ${t('Watched')}` : `✓ ${t('In your library')}`;
                            actions.append(saved);
                        } else {
                            const btnWant = document.createElement('button');
                            btnWant.type = 'button';
                            btnWant.className = 'command-mini-btn';
                            btnWant.textContent = `+ ${t('Want to watch')}`;
                            btnWant.addEventListener('click', e => {
                                e.stopPropagation();
                                quickAddFromSpotlight(item.tmdbMovie.tmdb_id, false, btnWant);
                            });
                            const btnWatched = document.createElement('button');
                            btnWatched.type = 'button';
                            btnWatched.className = 'command-mini-btn';
                            btnWatched.textContent = `✓ ${t('Mark watched')}`;
                            btnWatched.addEventListener('click', e => {
                                e.stopPropagation();
                                quickAddFromSpotlight(item.tmdbMovie.tmdb_id, true, btnWatched);
                            });
                            actions.append(btnWant, btnWatched);
                        }
                    } else if (item.badge) {
                        const k = document.createElement('kbd');
                        k.textContent = item.badge;
                        actions.append(k);
                    }
                    li.append(actions);

                    const rowIdx = cmdRows.length;
                    li.addEventListener('pointermove', () => setActiveRow(rowIdx));
                    li.addEventListener('click', () => item.run());
                    cmdRows.push({el: li, run: item.run});
                    ul.append(li);
                }
                cmdBody.append(heading, ul);
            };

            if (q.length >= 2 && lastSearchCache.q === q) {
                addSection(
                    t('Your library'),
                    lastSearchCache.library.map(m => ({
                        isMedia: true,
                        image: m.poster_path,
                        symbol: '◈',
                        title: m.title,
                        subtitle: [m.year, m.status === 'Watched' ? t('Watched') : t('Want to watch'), m.rating ? `★ ${m.rating}/10` : ''].filter(Boolean).join(' · '),
                        badge: '↵',
                        run: () => {
                            dialog.close();
                            softNavigate(m.url, {preview: {title: m.title, poster: m.poster_path || '', year: m.year ? String(m.year) : ''}});
                        }
                    }))
                );
                addSection(
                    t('Catalog · Movies, Filmmakers & Studios'),
                    lastSearchCache.catalog.map(c => c.kind === 'movie' ? ({
                        isMedia: true,
                        image: c.poster_url,
                        symbol: '◈',
                        title: c.title,
                        subtitle: [t('Movie'), c.year, c.score_percent !== null && c.score_percent !== undefined ? `TMDB ${c.score_percent}%` : ''].filter(Boolean).join(' · '),
                        tmdbMovie: c,
                        run: () => {
                            dialog.close();
                            softNavigate(c.url, {preview: {title: c.title, poster: c.poster_url || '', year: c.year ? String(c.year) : '', score: c.score_percent != null ? String(c.score_percent) : ''}});
                        }
                    }) : ({
                        isMedia: true,
                        image: c.image,
                        symbol: '◎',
                        title: c.name,
                        subtitle: [c.role_label, c.subtitle].filter(Boolean).join(' · '),
                        badge: '→',
                        run: () => {
                            dialog.close();
                            softNavigate(c.url, {preview: {title: c.name, avatar: c.image || ''}});
                        }
                    }))
                );
            }

            const commands = getStaticCommands().filter(c =>
                !qFold || c.title.toLowerCase().includes(qFold) || c.subtitle.toLowerCase().includes(qFold)
            );
            const quickGroup = commands.filter(c => c.group === t('Quick actions'));
            const navGroup = commands.filter(c => c.group === t('Navigate'));
            addSection(t('Quick actions'), quickGroup);
            addSection(t('Navigate'), navGroup);

            if (cmdRows.length) setActiveRow(0);
        }

        function scheduleCommandSearch() {
            clearTimeout(cmdTimer);
            cmdController?.abort();
            const q = (cmdInput?.value || '').trim();
            renderCommandPalette();
            if (q.length < 2) return;
            if (lastSearchCache.q === q) {
                renderCommandPalette();
                return;
            }
            cmdTimer = setTimeout(async () => {
                cmdController = new AbortController();
                try {
                    const res = await window.MovieListHTTP.fetch('/api/command-search?' + new URLSearchParams({q}), {
                        signal: cmdController.signal,
                        headers: {'Accept': 'application/json'}
                    });
                    if (!res.ok) return;
                    const data = await res.json();
                    lastSearchCache = {q, library: data.library || [], catalog: data.catalog || []};
                    renderCommandPalette();
                } catch (_) {}
            }, 200);
        }

        function openSpotlight() {
            if (!dialog.open) {
                renderCommandPalette();
                dialog.showModal();
            }
            cmdInput?.focus();
            cmdInput?.select();
        }

        document.querySelectorAll('[data-open-spotlight]').forEach(trigger => {
            trigger.addEventListener('click', event => {
                event.preventDefault();
                openSpotlight();
            });
        });

        document.getElementById('command-palette-close')?.addEventListener('click', () => dialog.close());
        dialog.addEventListener('click', event => {
            if (event.target === dialog) dialog.close();
        });

        cmdInput?.addEventListener('input', scheduleCommandSearch);
        cmdInput?.addEventListener('keydown', event => {
            if (event.key === 'ArrowDown') {
                event.preventDefault();
                setActiveRow(cmdIndex + 1);
            } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActiveRow(cmdIndex - 1);
            } else if (event.key === 'Enter' && cmdRows[cmdIndex]) {
                event.preventDefault();
                cmdRows[cmdIndex].run();
            }
        });

        document.addEventListener('keydown', event => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
                event.preventDefault();
                if (dialog.open) dialog.close();
                else openSpotlight();
            }
        }, true);
    }

    /* ----------------------------------------------------------------------
       12. Full 8-Tab Instant SPA Soft Navigation, Live-DOM Cache & Pre-Warm
       ---------------------------------------------------------------------- */
    const CORE_SCRIPT_NAMES = new Set(['i18n.js', 'script.js', 'country-flags.js', 'account.js', 'cinema_engine.js', 'reviews.js', 'notifications.js', 'messages.js', 'welcome_tour.js']);
    const SOFT_NAV_SCRIPTS = new Set(['discovery.js', 'recommendations.js', 'stats_card.js', 'social.js', 'showcase.js', 'starter.js']);
    const SOFT_NAV_EXCLUDED = /^\/(?:api|static|posters|logout|export|account\/google)(?:\/|$)/;
    const CORE_TAB_PATHS = ['/home', '/', '/search', '/recommendations', '/stats', '/social', '/feed', '/account', '/settings'];
    const PREFETCH_TTL_MS = 120000;
    const LIVE_VIEW_TTL_MS = 180000;
    const prefetchCache = new Map();
    const liveViewCache = new Map();
    const inflightPrefetch = new Map();
    const loadedScriptPaths = new Set(
        [...document.querySelectorAll('script[src]')].map(s => new URL(s.getAttribute('src') || '', location.origin).pathname)
    );
    const loadingScriptPromises = new Map();
    let activeNavController = null;
    let navSeq = 0;

    const REC_WARM_KEY = 'mml-rec-warm-v1';
    let prebuildEpoch = 0;
    function clearPrefetchCache() {
        ++prebuildEpoch;
        cancelBackgroundWarmTasks();
        prefetchCache.clear();
        liveViewCache.clear();
        try { sessionStorage.removeItem(REC_WARM_KEY); } catch (_) {}
    }
    document.addEventListener('mml-invalidate-prefetch', clearPrefetchCache);
    document.addEventListener('library-movie-added', clearPrefetchCache);
    document.addEventListener('submit', event => {
        const form = event.target;
        if (form instanceof HTMLFormElement && (form.method || 'get').toLowerCase() !== 'get') {
            clearPrefetchCache();
        }
    }, true);

    function canKeepLiveView(pathname, search) {
        if (!search && CORE_TAB_PATHS.includes(pathname)) return true;
        if (pathname === '/social' && (!search || /^\?view=(?:people|week|feed)$/.test(search))) return true;
        return false;
    }

    function stashCurrentLiveView() {
        const curKey = location.pathname + location.search;
        if (!canKeepLiveView(location.pathname, location.search)) return;
        const curMain = document.getElementById('main');
        if (!curMain || curMain.dataset.isSkeleton === '1') return;
        const curBackdrop = document.querySelector('.page-cinema-backdrop');
        const activeHrefs = [...document.querySelectorAll('.app-nav a[aria-current="page"]')].map(a => a.getAttribute('href'));
        if (liveViewCache.size >= 10 && !liveViewCache.has(curKey)) {
            liveViewCache.delete(liveViewCache.keys().next().value);
        }
        liveViewCache.set(curKey, {
            mainEl: curMain,
            backdropEl: curBackdrop || null,
            title: document.title,
            activeHrefs,
            scrollY: window.scrollY || 0,
            expires: Date.now() + LIVE_VIEW_TTL_MS
        });
    }

    function syncBackdropElement(nextBackdrop) {
        const curBackdrop = document.querySelector('.page-cinema-backdrop');
        if (curBackdrop && nextBackdrop) {
            if (curBackdrop !== nextBackdrop) curBackdrop.replaceWith(nextBackdrop);
        } else if (curBackdrop && !nextBackdrop) {
            curBackdrop.remove();
        } else if (!curBackdrop && nextBackdrop) {
            const anchor = document.getElementById('ambient-canvas');
            if (anchor) anchor.after(nextBackdrop);
            else document.body.prepend(nextBackdrop);
        }
        const hasBackdrop = Boolean(nextBackdrop);
        const isLibAmbient = Boolean(nextBackdrop?.classList?.contains('is-library-ambient'));
        document.body.classList.toggle('has-cinema-backdrop', hasBackdrop);
        document.body.classList.toggle('has-library-backdrop', isLibAmbient);
    }

    function syncSidebarActiveHrefs(activeHrefSet) {
        document.querySelectorAll('.app-nav a, .mobile-dock-profile').forEach(a => {
            if (activeHrefSet.has(a.getAttribute('href'))) a.setAttribute('aria-current', 'page');
            else a.removeAttribute('aria-current');
        });
    }

    let bgTaskController = null;
    function cancelBackgroundWarmTasks() {
        if (bgTaskController) {
            try { bgTaskController.abort(); } catch (_) {}
            bgTaskController = null;
        }
    }

    function createBackgroundController() {
        cancelBackgroundWarmTasks();
        if (typeof window.TaskController === 'function') {
            bgTaskController = new window.TaskController({priority: 'background'});
        } else if (typeof window.AbortController === 'function') {
            bgTaskController = new window.AbortController();
        } else {
            bgTaskController = {signal: {aborted: false}, abort() { this.signal.aborted = true; }};
        }
        return bgTaskController;
    }

    function scheduleBackgroundTask(fn, signal) {
        if (signal?.aborted) return;
        if (window.scheduler && typeof window.scheduler.postTask === 'function') {
            // Omit explicit `priority` when passing a TaskSignal so TaskController controls priority/abort
            const opts = signal && typeof window.TaskSignal === 'function' && signal instanceof window.TaskSignal
                ? {signal}
                : signal
                    ? {priority: 'background', signal}
                    : {priority: 'background'};
            window.scheduler.postTask(() => {
                if (!signal?.aborted) return fn();
            }, opts).catch(() => {});
        } else {
            setTimeout(() => {
                if (!signal?.aborted) fn();
            }, 0);
        }
    }

    function afterFirstPaint(fn, delayMs = 120) {
        const run = () => {
            requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => scheduleBackgroundTask(fn), delayMs)));
        };
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', run, {once: true});
        } else {
            run();
        }
    }

    function afterInitialPaintAndLoad(fn) {
        const afterFrames = () => {
            requestAnimationFrame(() => requestAnimationFrame(() => scheduleBackgroundTask(fn)));
        };
        if (document.readyState === 'complete') {
            afterFrames();
        } else {
            window.addEventListener('load', afterFrames, {once: true});
        }
    }

    function getVisibleLibraryImageSelector(list, {deferredOnly = false} = {}) {
        const cardSel = deferredOnly ? '.movie-card.is-deferred-card' : '.movie-card:not(.is-deferred-card)';
        if (list.classList.contains('view-shelf')) return `${cardSel} .shelf-spine-art`;
        if (list.classList.contains('view-posters')) return `${cardSel} .movie-card-poster`;
        return `${cardSel} .shelf-card-backdrop-img`;
    }

    // Silently warm below-the-fold Library images for the active view in gentle 4-card waves
    // after the frontmost 12 cards paint, so scrolling feels instant with zero pop-in.
    let libraryWarmEpoch = 0;
    function warmDeferredLibraryPosters() {
        const list = document.getElementById('movie-list');
        if (!list) return;
        const epoch = ++libraryWarmEpoch;
        const selector = getVisibleLibraryImageSelector(list, {deferredOnly: true});
        const urls = [...new Set(
            [...list.querySelectorAll(selector)]
                .filter(img => !img.complete && img.getAttribute('src'))
                .map(img => img.getAttribute('src'))
        )].slice(0, 24);
        if (!urls.length) return;
        let idx = 0;
        function nextWave() {
            if (epoch !== libraryWarmEpoch || !list.isConnected || document.hidden || idx >= urls.length) return;
            const batch = urls.slice(idx, idx + 4);
            idx += 4;
            Promise.allSettled(batch.map(src => new Promise(resolve => {
                const pre = new Image();
                pre.decoding = 'async';
                pre.fetchPriority = 'low';
                pre.onload = pre.onerror = () => resolve();
                pre.src = src;
            }))).then(() => {
                if (epoch === libraryWarmEpoch && idx < urls.length && list.isConnected) {
                    setTimeout(() => scheduleBackgroundTask(nextWave), 90);
                }
            });
        }
        afterFirstPaint(nextWave, 220);
    }
    warmDeferredLibraryPosters();

    let recWarmStarted = false;
    let serverPrewarmTriggered = false;
    function warmRecommendationsInBackground() {
        if (recWarmStarted || location.pathname === '/recommendations') return;
        const scope = document.querySelector('meta[name="library-scope"]')?.content || '';
        const lang = document.documentElement.lang || 'en';
        try {
            const raw = sessionStorage.getItem(REC_WARM_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && parsed.scope === scope && parsed.lang === lang && parsed.expires > Date.now()) {
                    recWarmStarted = true;
                    return;
                }
            }
        } catch (_) {}
        recWarmStarted = true;
        const fetcher = window.MovieListHTTP ? window.MovieListHTTP.fetch : window.fetch;
        fetcher('/api/recommendations', {headers: {Accept: 'application/json'}, priority: 'low'})
            .then(r => (r.ok ? r.json() : null))
            .then(data => {
                if (data && typeof data.html === 'string') {
                    try {
                        sessionStorage.setItem(REC_WARM_KEY, JSON.stringify({
                            scope,
                            lang,
                            html: data.html,
                            expires: Date.now() + 180000
                        }));
                    } catch (_) {}
                }
            })
            .catch(() => { recWarmStarted = false; });
    }

    function triggerServerPrewarm() {
        if (serverPrewarmTriggered) return Promise.resolve();
        serverPrewarmTriggered = true;
        const fetcher = window.MovieListHTTP ? window.MovieListHTTP.fetch : window.fetch;
        return fetcher('/api/prewarm', {headers: {Accept: 'application/json'}, priority: 'low'}).catch(() => {});
    }

    function warmLibraryImagesFromNode(rootEl, backdropEl, epoch) {
        const list = rootEl?.querySelector?.('#movie-list, [data-mml-parked-id="movie-list"]');
        if (!list) return;
        const primarySel = getVisibleLibraryImageSelector(list, {deferredOnly: false});
        const urls = [];
        const bgSrc = backdropEl?.querySelector?.('img')?.getAttribute('src');
        if (bgSrc) urls.push(bgSrc);
        for (const img of list.querySelectorAll(primarySel)) {
            const src = img.getAttribute('src');
            if (src) urls.push(src);
        }
        const uniqueUrls = [...new Set(urls)].slice(0, 14);
        if (!uniqueUrls.length) return;
        let idx = 0;
        function wave() {
            if (epoch !== prebuildEpoch || document.hidden || idx >= uniqueUrls.length) return;
            const batch = uniqueUrls.slice(idx, idx + 4);
            idx += 4;
            Promise.allSettled(batch.map(src => new Promise(resolve => {
                const im = new Image();
                im.decoding = 'async';
                im.fetchPriority = 'low';
                im.onload = im.onerror = () => {
                    if (typeof im.decode === 'function') im.decode().catch(() => {}).finally(resolve);
                    else resolve();
                };
                im.src = src;
            }))).then(() => {
                if (epoch === prebuildEpoch && idx < uniqueUrls.length) {
                    setTimeout(() => scheduleBackgroundTask(wave), 45);
                }
            });
        }
        scheduleBackgroundTask(wave);
    }

    function parkNodeIds(root) {
        const parked = [];
        if (root.id) {
            root.dataset.mmlParkedId = root.id;
            root.removeAttribute('id');
            parked.push(root);
        }
        root.querySelectorAll('[id]').forEach(el => {
            el.dataset.mmlParkedId = el.id;
            el.removeAttribute('id');
            parked.push(el);
        });
        return parked;
    }

    function restoreParkedIds(parked) {
        for (const el of parked) {
            const orig = el.dataset.mmlParkedId;
            if (orig) {
                el.id = orig;
                delete el.dataset.mmlParkedId;
            }
        }
    }

    // Mount adopted <main> into an invisible inert warmup stage for 2 idle frames so Blink
    // primes DirectWrite font shaping, form controls, 3D shelf rows, and sliding pill geometry
    // in the background before the user clicks Library. Zero duplicate IDs remain in document.
    async function warmMainInHiddenStage(mainEl, path, epoch) {
        if (!mainEl || document.hidden) return;
        const stage = document.createElement('div');
        stage.className = 'mml-prewarm-stage';
        stage.setAttribute('aria-hidden', 'true');
        stage.setAttribute('inert', '');
        const parked = parkNodeIds(mainEl);
        try {
            stage.appendChild(mainEl);
            document.body.appendChild(stage);
            window.MovieListScript?.prepareView?.(mainEl);
            updateSlidingPill(mainEl, {sync: true, force: true});
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            if (epoch !== prebuildEpoch || path === (location.pathname + location.search)) {
                return;
            }
        } finally {
            mainEl.remove();
            stage.remove();
            restoreParkedIds(parked);
        }
    }

    const inflightPrebuild = new Map();
    async function prebuildLiveView(path, {warmImages = false, warmLayout = false} = {}) {
        const curKey = location.pathname + location.search;
        if (path === curKey) return;
        const existingLive = liveViewCache.get(path);
        if (existingLive && existingLive.expires > Date.now()) return;
        if (inflightPrebuild.has(path)) return inflightPrebuild.get(path);
        const task = (async () => {
            const epoch = prebuildEpoch;
            const result = await fetchPageHtml(path, undefined, {lowPriority: true}).catch(() => null);
            if (!result || result.fallback || typeof result.text !== 'string') return;
            if (epoch !== prebuildEpoch || path === (location.pathname + location.search)) return;
            const doc = new DOMParser().parseFromString(result.text, 'text/html');
            if (docNeedsFullReload(doc)) return;
            await ensureDocScripts(doc).catch(() => {});
            if (epoch !== prebuildEpoch || path === (location.pathname + location.search)) return;
            const nextMain = doc.getElementById('main');
            if (!nextMain) return;
            nextMain.querySelectorAll('script[src]').forEach(s => s.remove());
            const nextBackdrop = doc.querySelector('.page-cinema-backdrop') || null;
            const activeHrefs = [...doc.querySelectorAll('.app-nav a[aria-current="page"]')].map(a => a.getAttribute('href'));
            const adoptedMain = document.adoptNode(nextMain);
            const adoptedBackdrop = nextBackdrop ? document.adoptNode(nextBackdrop) : null;
            if (warmLayout && path === '/') {
                await warmMainInHiddenStage(adoptedMain, path, epoch);
                if (epoch !== prebuildEpoch || path === (location.pathname + location.search)) return;
            }
            if (liveViewCache.size >= 10 && !liveViewCache.has(path)) {
                liveViewCache.delete(liveViewCache.keys().next().value);
            }
            liveViewCache.set(path, {
                mainEl: adoptedMain,
                backdropEl: adoptedBackdrop,
                title: doc.title || '',
                activeHrefs,
                scrollY: 0,
                expires: Date.now() + LIVE_VIEW_TTL_MS
            });
            if (warmImages && path === '/') {
                warmLibraryImagesFromNode(adoptedMain, adoptedBackdrop, epoch);
            }
        })().finally(() => {
            inflightPrebuild.delete(path);
        });
        inflightPrebuild.set(path, task);
        return task;
    }

    let coreTabsWarmed = false;
    function scheduleTwinPrefetch() {
        const curPath = location.pathname;
        const nextTargets = curPath === '/home'
            ? ['/']
            : curPath === '/'
                ? ['/home']
                : ['/home', '/'];
        // Stage 1: Right after first paint (~120ms), fetch & pre-warm Library/Home live DOM
        // (including hidden-stage Blink layout, 3D shelf packing, sliding pill & active-view images)
        // so the very first click to Library swaps cleanly in a single frame.
        afterFirstPaint(async () => {
            for (const path of nextTargets) {
                if (liveViewCache.has(path)) continue;
                await prebuildLiveView(path, {warmImages: path === '/', warmLayout: path === '/'}).catch(() => {});
            }
        }, 120);
        // Stages 2-4: After full load & two painted frames, pre-warm server caches & remaining core tabs.
        afterInitialPaintAndLoad(async () => {
            // Stage 2: Ask Flask to pre-warm Explore rails, Cinema Stats, For You, Social & Feed
            await triggerServerPrewarm();
            // Stage 3: Warm /api/recommendations HTML fragment into sessionStorage
            setTimeout(() => scheduleBackgroundTask(warmRecommendationsInBackground), 600);
            // Stage 4: Gently background-prebuild remaining tabs under a cancellable background TaskController
            if (!coreTabsWarmed) {
                coreTabsWarmed = true;
                setTimeout(() => {
                    const controller = createBackgroundController();
                    const signal = controller.signal;
                    scheduleBackgroundTask(async () => {
                        const prebuildTabs = new Set(['/search', '/stats', '/settings']);
                        const rest = CORE_TAB_PATHS.filter(p => p !== location.pathname && !nextTargets.includes(p));
                        for (const path of rest) {
                            if (signal.aborted || document.hidden) return;
                            if (liveViewCache.has(path)) continue;
                            if (prebuildTabs.has(path)) {
                                await prebuildLiveView(path).catch(() => {});
                            } else {
                                const cached = prefetchCache.get(path);
                                if (cached && cached.expires > Date.now()) continue;
                                await fetchPageHtml(path, undefined, {lowPriority: true}).catch(() => {});
                            }
                        }
                    }, signal);
                }, 1800);
            }
        });
    }
    scheduleTwinPrefetch();

    function canSoftNavUrl(rawUrl) {
        try {
            const url = new URL(rawUrl, location.origin);
            if (url.origin !== location.origin) return false;
            if (SOFT_NAV_EXCLUDED.test(url.pathname)) return false;
            return true;
        } catch (_) {
            return false;
        }
    }

    function isSamePageHashOnly(url) {
        return url.pathname === location.pathname && url.search === location.search && Boolean(url.hash);
    }

    function fetchPageHtml(urlString, signal, {lowPriority = false} = {}) {
        const now = Date.now();
        const cached = prefetchCache.get(urlString);
        if (cached && cached.expires > now) {
            return Promise.resolve(cached);
        }
        const existing = inflightPrefetch.get(urlString);
        if (existing) return existing;
        const fetcher = window.MovieListHTTP ? window.MovieListHTTP.fetch : window.fetch;
        const options = {
            signal,
            headers: {'Accept': 'text/html'}
        };
        if (lowPriority) options.priority = 'low';
        const promise = fetcher(urlString, options).then(async res => {
            const ctype = res.headers.get('Content-Type') || '';
            if (!res.ok || !ctype.includes('text/html')) {
                return {fallback: true, finalUrl: res.url || urlString};
            }
            const text = await res.text();
            const entry = {text, finalUrl: res.url || urlString, expires: Date.now() + PREFETCH_TTL_MS};
            if (prefetchCache.size > 18) prefetchCache.delete(prefetchCache.keys().next().value);
            prefetchCache.set(urlString, entry);
            return entry;
        }).finally(() => {
            inflightPrefetch.delete(urlString);
        });
        inflightPrefetch.set(urlString, promise);
        return promise;
    }

    function prefetchLink(anchor) {
        if (!anchor || anchor.target || anchor.hasAttribute('download') || anchor.hasAttribute('data-no-softnav')) return;
        const href = anchor.getAttribute('href');
        if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
        if (!canSoftNavUrl(anchor.href)) return;
        const url = new URL(anchor.href, location.origin);
        if (url.pathname === location.pathname && url.search === location.search) return;
        const key = url.pathname + url.search;
        const cached = prefetchCache.get(key);
        if (cached && cached.expires > Date.now()) return;
        fetchPageHtml(key, undefined, {lowPriority: true}).catch(() => {});
    }

    document.addEventListener('pointerover', event => {
        if (event.pointerType === 'touch') return;
        const a = event.target.closest?.('.app-nav a[href], .brand[href], .home-poster-card[href], .home-spotlight-btn[href], .movie-card h2 a[href], .edit-link[href], .add-movie-link[href], .text-button[href], .discovery-card a[href], .recommendation-item a[href], .social-person-card[href], .social-activity-person[href]');
        if (a) prefetchLink(a);
    }, {passive: true});

    document.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        const a = event.target.closest?.('a[href]');
        if (a) prefetchLink(a);
    }, {passive: true});

    function loadScriptOnce(srcUrl) {
        const pathname = new URL(srcUrl, location.origin).pathname;
        if (loadedScriptPaths.has(pathname)) return Promise.resolve();
        if (loadingScriptPromises.has(pathname)) return loadingScriptPromises.get(pathname);
        const promise = new Promise((resolve, reject) => {
            const sc = document.createElement('script');
            sc.src = srcUrl;
            sc.async = false;
            sc.onload = () => {
                loadedScriptPaths.add(pathname);
                loadingScriptPromises.delete(pathname);
                resolve();
            };
            sc.onerror = () => {
                loadingScriptPromises.delete(pathname);
                reject(new Error('Script load failed: ' + pathname));
            };
            document.head.appendChild(sc);
        });
        loadingScriptPromises.set(pathname, promise);
        return promise;
    }

    async function ensureDocScripts(doc) {
        const tasks = [];
        for (const sc of doc.querySelectorAll('script[src]')) {
            const raw = sc.getAttribute('src') || '';
            const p = new URL(raw, location.origin).pathname;
            const file = p.split('/').pop();
            if (file && SOFT_NAV_SCRIPTS.has(file) && !loadedScriptPaths.has(p)) {
                tasks.push(loadScriptOnce(raw));
            }
        }
        if (tasks.length) await Promise.all(tasks);
    }

    function docNeedsFullReload(doc) {
        const curScope = document.querySelector('meta[name="library-scope"]')?.content;
        const nextScope = doc.querySelector('meta[name="library-scope"]')?.content;
        if (!nextScope || nextScope !== curScope) return true;
        if (!doc.getElementById('main')) return true;
        const loadedCss = new Set(
            [...document.head.querySelectorAll('link[rel="stylesheet"]')].map(l => new URL(l.href, location.origin).pathname)
        );
        for (const link of doc.head.querySelectorAll('link[rel="stylesheet"]')) {
            const p = new URL(link.getAttribute('href') || '', location.origin).pathname;
            if (p && !loadedCss.has(p)) return true;
        }
        for (const sc of doc.querySelectorAll('script[src]')) {
            const p = new URL(sc.getAttribute('src') || '', location.origin).pathname;
            const file = p.split('/').pop();
            if (file && !CORE_SCRIPT_NAMES.has(file) && !SOFT_NAV_SCRIPTS.has(file)) return true;
        }
        return false;
    }

    function runAllPageInits() {
        window.MovieListScript?.initPage?.();
        window.MMLCountryFlags?.initSelectors?.();
        initCinemaPage();
        window.MovieListDiscovery?.init?.();
        window.MovieListRecommendations?.init?.();
        window.MovieListStatsCard?.init?.();
        window.MovieListShowcase?.init?.();
        window.MovieListSocial?.init?.();
        window.MovieListAccount?.init?.();
        window.MyMovieListReviews?.scan?.();
        window.MMLNotifications?.initPage?.();
        window.MMLMessages?.initPage?.();
    }

    function initCinemaPage() {
        lastAmbientShelfCard = null;
        clearTimeout(shelfAmbientTimer);
        if (activeTiltEl) {
            activeTiltEl.classList.remove('is-tilting');
            activeTiltEl = null;
            activeTiltRect = null;
        }
        seedDetailAmbient();
        updateSlidingPill();
        animateCounters();
        initDiscoveryTuner();
        initExploreLobby();
        initHomeSpotlight();
        initImportBooth();
        initPublicProfileShelves();
        playFlipPoster();
        warmDeferredLibraryPosters();
    }

    function invalidateCaches() {
        prebuildEpoch++;
        liveViewCache.clear();
        prefetchCache.clear();
        inflightPrebuild.clear();
        cancelBackgroundWarmTasks();
        recWarmStarted = false;
        try { sessionStorage.removeItem(REC_WARM_KEY); } catch (_) {}
    }

    function safePreviewImageUrl(raw) {
        if (!raw || typeof raw !== 'string') return '';
        const trimmed = raw.trim();
        if (!trimmed) return '';
        if (trimmed.startsWith('/')) return trimmed;
        try {
            const u = new URL(trimmed, location.origin);
            if (u.origin === location.origin) return u.pathname + u.search;
            if (u.protocol === 'https:' && u.hostname === 'image.tmdb.org') return u.href;
        } catch (_) {}
        return '';
    }

    function extractNavPreview(anchor) {
        if (!(anchor instanceof Element)) return null;
        const card = anchor.closest(
            '.movie-card, .discovery-card, .home-poster-card, .home-spotlight-pill, .home-spotlight-card, ' +
            '.recommendation-item, .result-card, .catalog-card, .social-person-card, .social-activity-card, ' +
            '.person-card, .cast-card, .feed-card, .review-card, .public-showcase-card'
        );
        const scope = card || anchor;
        const rawTitle = (
            card?.dataset?.displayTitle
            || card?.dataset?.title
            || scope.querySelector('h1, h2, h3, .shelf-spine-title, .home-spotlight-card-title, .home-poster-title, .social-name-row span, strong')?.textContent
            || anchor.getAttribute('aria-label')
            || anchor.textContent
            || ''
        ).replace(/\s+/g, ' ').trim().slice(0, 110);
        const posterImg = scope.querySelector('.poster-wrap img, .discovery-poster img, .home-poster-art img, .result-poster img, .shelf-spine-art, .rec-card-backdrop-img, img[src]');
        const bdImg = scope.querySelector('.shelf-card-backdrop-img, .rec-card-backdrop-img, .social-activity-backdrop img');
        const avatarImg = scope.querySelector('.social-person-avatar-ring img, .review-author img, .social-activity-person img, .person-photo img, img.medallion-avatar');
        const poster = safePreviewImageUrl(card?.dataset?.poster || posterImg?.currentSrc || posterImg?.getAttribute('src') || '');
        const backdrop = safePreviewImageUrl(card?.dataset?.backdrop || bdImg?.currentSrc || bdImg?.getAttribute('src') || '');
        const avatar = safePreviewImageUrl(avatarImg?.currentSrc || avatarImg?.getAttribute('src') || '');
        const year = (card?.dataset?.year || '').trim().slice(0, 10);
        const score = (card?.dataset?.score || '').trim().slice(0, 10);
        if (!rawTitle && !poster && !avatar) return null;
        return {title: rawTitle, poster, backdrop, avatar, year, score};
    }

    function matchNavHrefForPath(pathname) {
        if (pathname === '/home') return '/home';
        if (pathname === '/') return '/';
        if (pathname === '/feed') return '/feed';
        if (pathname === '/search' || pathname.startsWith('/discover')) return '/search';
        if (pathname === '/recommendations' || pathname === '/taste') return '/recommendations';
        if (pathname === '/stats') return '/stats';
        if (pathname === '/social' || pathname.startsWith('/u/')) return '/social';
        if (pathname === '/account' || pathname === '/people') return '/account';
        if (pathname === '/settings') return '/settings';
        return null;
    }

    function skelEl(tag, className, text) {
        const el = document.createElement(tag);
        if (className) el.className = className;
        if (text) el.textContent = text;
        return el;
    }

    function buildSkeletonMain(target, preview) {
        const pathname = target.pathname;
        const main = document.createElement('main');
        main.id = 'main';
        main.tabIndex = -1;
        main.className = 'skeleton-route-main';
        main.dataset.isSkeleton = '1';
        main.setAttribute('aria-busy', 'true');

        const bar = skelEl('div', 'nav-progress-bar');
        bar.setAttribute('aria-hidden', 'true');
        const srStatus = skelEl('p', 'sr-only', t('Loading page…'));
        srStatus.setAttribute('role', 'status');
        main.append(bar, srStatus);

        const wrap = skelEl('div', 'skel-shell');

        if (/^\/(?:catalog\/)?movie\/\d+/.test(pathname)) {
            wrap.classList.add('skel-shell-movie');
            wrap.append(skelEl('span', 'skel-box skel-back-pill'));
            const hero = skelEl('div', 'skel-movie-hero');
            const posterWrap = skelEl('div', 'skel-movie-poster-slot');
            if (preview?.poster) {
                const img = document.createElement('img');
                img.className = 'skel-movie-poster-real';
                img.src = preview.poster;
                img.alt = preview.title || '';
                posterWrap.append(img);
            } else {
                posterWrap.append(skelEl('div', 'skel-box skel-movie-poster'));
            }
            const info = skelEl('div', 'skel-movie-info');
            info.append(skelEl('span', 'skel-box skel-eyebrow'));
            if (preview?.title) {
                info.append(skelEl('h1', 'skel-real-title', preview.title));
            } else {
                info.append(skelEl('div', 'skel-box skel-h1'));
            }
            const metaRow = skelEl('div', 'skel-meta-row');
            if (preview?.year) metaRow.append(skelEl('span', 'skel-real-chip', preview.year));
            if (preview?.score) metaRow.append(skelEl('span', 'skel-real-chip is-gold', `★ ${preview.score}%`));
            metaRow.append(skelEl('span', 'skel-box skel-pill'), skelEl('span', 'skel-box skel-pill is-short'));
            info.append(metaRow);
            const lines = skelEl('div', 'skel-lines');
            lines.append(
                skelEl('div', 'skel-box skel-line'),
                skelEl('div', 'skel-box skel-line'),
                skelEl('div', 'skel-box skel-line is-mid'),
                skelEl('div', 'skel-box skel-line is-short')
            );
            const ctaRow = skelEl('div', 'skel-cta-row');
            ctaRow.append(skelEl('div', 'skel-box skel-btn'), skelEl('div', 'skel-box skel-btn is-secondary'));
            info.append(lines, ctaRow);
            hero.append(posterWrap, info);
            const castStrip = skelEl('div', 'skel-cast-strip');
            for (let i = 0; i < 6; i++) {
                const c = skelEl('div', 'skel-cast-item');
                c.append(skelEl('div', 'skel-box skel-avatar-lg'), skelEl('div', 'skel-box skel-line is-short'));
                castStrip.append(c);
            }
            wrap.append(hero, castStrip);
        } else if (/^\/(?:person|company)\/\d+/.test(pathname)) {
            const hero = skelEl('div', 'skel-person-hero');
            if (preview?.avatar || preview?.poster) {
                const img = document.createElement('img');
                img.className = 'skel-person-photo-real';
                img.src = preview.avatar || preview.poster;
                img.alt = preview.title || '';
                hero.append(img);
            } else {
                hero.append(skelEl('div', 'skel-box skel-person-photo'));
            }
            const info = skelEl('div', 'skel-movie-info');
            if (preview?.title) info.append(skelEl('h1', 'skel-real-title', preview.title));
            else info.append(skelEl('div', 'skel-box skel-h1'));
            info.append(skelEl('div', 'skel-box skel-line'), skelEl('div', 'skel-box skel-line is-mid'));
            hero.append(info);
            const grid = skelEl('div', 'skel-poster-grid');
            for (let i = 0; i < 10; i++) grid.append(skelEl('div', 'skel-box skel-poster-card'));
            wrap.append(hero, grid);
        } else if (pathname.startsWith('/u/') || pathname === '/account') {
            const hero = skelEl('div', 'skel-profile-hero');
            if (preview?.avatar) {
                const img = document.createElement('img');
                img.className = 'skel-profile-avatar-real';
                img.src = preview.avatar;
                img.alt = '';
                hero.append(img);
            } else {
                hero.append(skelEl('div', 'skel-box skel-profile-avatar'));
            }
            const info = skelEl('div', 'skel-movie-info');
            if (preview?.title) info.append(skelEl('h1', 'skel-real-title', preview.title));
            else info.append(skelEl('div', 'skel-box skel-h1 is-short'));
            info.append(skelEl('div', 'skel-box skel-line is-short'));
            hero.append(info);
            const grid = skelEl('div', 'skel-poster-grid');
            for (let i = 0; i < 6; i++) grid.append(skelEl('div', 'skel-box skel-poster-card'));
            wrap.append(hero, grid);
        } else if (pathname === '/recommendations') {
            const head = skelEl('div', 'skel-page-head');
            head.append(skelEl('div', 'skel-box skel-eyebrow'), skelEl('div', 'skel-box skel-h1 is-short'));
            const radio = skelEl('div', 'skel-box skel-radio-bar');
            const deck = skelEl('div', 'skel-rec-grid');
            for (let i = 0; i < 4; i++) deck.append(skelEl('div', 'skel-box skel-rec-card'));
            wrap.append(head, radio, deck);
        } else if (pathname === '/feed' || pathname === '/social') {
            const head = skelEl('div', 'skel-page-head');
            head.append(skelEl('div', 'skel-box skel-eyebrow'), skelEl('div', 'skel-box skel-h1 is-short'));
            const feed = skelEl('div', 'skel-feed-list');
            for (let i = 0; i < 4; i++) {
                const item = skelEl('div', 'skel-feed-card');
                const row = skelEl('div', 'skel-feed-head');
                row.append(skelEl('div', 'skel-box skel-avatar-sm'), skelEl('div', 'skel-box skel-line is-short'));
                item.append(row, skelEl('div', 'skel-box skel-line'), skelEl('div', 'skel-box skel-line is-mid'));
                feed.append(item);
            }
            wrap.append(head, feed);
        } else if (pathname === '/stats' || pathname === '/settings') {
            const head = skelEl('div', 'skel-page-head');
            head.append(skelEl('div', 'skel-box skel-eyebrow'), skelEl('div', 'skel-box skel-h1 is-short'));
            const kpis = skelEl('div', 'skel-kpi-grid');
            for (let i = 0; i < 4; i++) kpis.append(skelEl('div', 'skel-box skel-kpi-card'));
            const panels = skelEl('div', 'skel-panel-grid');
            panels.append(skelEl('div', 'skel-box skel-panel-card'), skelEl('div', 'skel-box skel-panel-card'));
            wrap.append(head, kpis, panels);
        } else {
            const head = skelEl('div', 'skel-page-head');
            head.append(skelEl('div', 'skel-box skel-eyebrow'), skelEl('div', 'skel-box skel-h1 is-short'));
            const grid = skelEl('div', 'skel-poster-grid');
            for (let i = 0; i < 10; i++) grid.append(skelEl('div', 'skel-box skel-poster-card'));
            wrap.append(head, grid);
        }

        main.append(wrap);
        return main;
    }

    async function softNavigate(rawUrl, {push = true, preserveScroll = false, preview = null} = {}) {
        const prevScrollY = preserveScroll ? window.scrollY : 0;
        const target = new URL(rawUrl, location.origin);
        if (!canSoftNavUrl(target.href)) {
            location.assign(target.href);
            return;
        }
        const seq = ++navSeq;
        cancelBackgroundWarmTasks();
        if (document.activeElement?.matches?.('textarea[data-autosave-url]')) {
            document.activeElement.blur();
        }
        activeNavController?.abort();
        activeNavController = new AbortController();
        const key = target.pathname + target.search;

        // Instant Live-DOM swap when switching to a pre-warmed or recently visited core tab
        const liveHit = liveViewCache.get(key);
        if (liveHit && liveHit.expires > Date.now() && key !== (location.pathname + location.search)) {
            const cmdDialog = document.getElementById('command-palette');
            if (cmdDialog?.open) cmdDialog.close();
            document.querySelectorAll('details.account-menu[open]').forEach(d => { d.open = false; });

            stashCurrentLiveView();
            liveViewCache.delete(key);

            if (liveHit.title) document.title = liveHit.title;
            syncBackdropElement(liveHit.backdropEl);
            syncSidebarActiveHrefs(new Set(liveHit.activeHrefs));

            const curMain = document.getElementById('main');
            if (curMain && liveHit.mainEl) {
                liveHit.mainEl.classList.remove('is-soft-entering');
                curMain.replaceWith(liveHit.mainEl);
                if (!liveHit.mainEl.querySelector('[autofocus]') && (!document.activeElement || document.activeElement === document.body)) {
                    liveHit.mainEl.focus({preventScroll: true});
                }
                if (push) {
                    const fullHref = target.pathname + target.search + (target.hash || '');
                    history.pushState({softNav: true}, '', fullHref);
                }
                // Sync page handlers cleanly without forcing synchronous full-document layout
                runAllPageInits();
                if (target.hash && target.hash.length > 1) {
                    const anchorEl = document.getElementById(decodeURIComponent(target.hash.slice(1)));
                    if (anchorEl) anchorEl.scrollIntoView({behavior: 'auto'});
                    else window.scrollTo(0, 0);
                } else {
                    window.scrollTo(0, push ? 0 : (liveHit.scrollY || 0));
                }
                return;
            }
        }

        // 0 ms Optimistic Skeleton Transition when target HTML is not already in prefetchCache
        const warmPrefetch = prefetchCache.get(key);
        const hasWarmPrefetch = Boolean(warmPrefetch && warmPrefetch.expires > Date.now());
        let showedSkeleton = false;
        let pushedOptimistically = false;

        if (!hasWarmPrefetch && !preserveScroll) {
            const curMain = document.getElementById('main');
            if (curMain) {
                const cmdDialog = document.getElementById('command-palette');
                if (cmdDialog?.open) cmdDialog.close();
                document.querySelectorAll('details.account-menu[open]').forEach(d => { d.open = false; });
                document.getElementById('mobile-quick-sheet')?.close?.();

                if (key !== (location.pathname + location.search)) {
                    stashCurrentLiveView();
                }

                const navHref = matchNavHrefForPath(target.pathname);
                if (navHref) syncSidebarActiveHrefs(new Set([navHref]));

                const skelMain = buildSkeletonMain(target, preview);
                curMain.replaceWith(skelMain);
                showedSkeleton = true;

                if (push) {
                    const fullHref = target.pathname + target.search + (target.hash || '');
                    history.pushState({softNav: true}, '', fullHref);
                    pushedOptimistically = true;
                }
                window.scrollTo(0, 0);
            }
        }

        try {
            const result = await fetchPageHtml(key, activeNavController.signal);
            if (seq !== navSeq) return;
            if (result.fallback || typeof result.text !== 'string') {
                if (pushedOptimistically) location.replace(result.finalUrl || target.href);
                else location.assign(target.href);
                return;
            }
            const finalUrl = new URL(result.finalUrl || target.href, location.origin);
            if (!canSoftNavUrl(finalUrl.href)) {
                if (pushedOptimistically) location.replace(finalUrl.href);
                else location.assign(finalUrl.href);
                return;
            }
            const doc = new DOMParser().parseFromString(result.text, 'text/html');
            if (docNeedsFullReload(doc)) {
                if (pushedOptimistically) location.replace(finalUrl.href);
                else location.assign(finalUrl.href);
                return;
            }
            await ensureDocScripts(doc);
            if (seq !== navSeq) return;

            // Close any open command dialog / account dropdown before swapping
            const cmdDialog = document.getElementById('command-palette');
            if (cmdDialog?.open) cmdDialog.close();
            document.querySelectorAll('details.account-menu[open]').forEach(d => { d.open = false; });

            // Stash current live DOM (/home, /, /settings) if not already stashed before skeleton
            if (!showedSkeleton && (finalUrl.pathname + finalUrl.search) !== (location.pathname + location.search)) {
                stashCurrentLiveView();
            }

            // Sync CSRF token, auth body flags & title
            const nextCsrf = doc.querySelector('meta[name="csrf-token"]')?.content;
            const curCsrfMeta = document.querySelector('meta[name="csrf-token"]');
            if (nextCsrf && curCsrfMeta) curCsrfMeta.content = nextCsrf;
            if (doc.body?.dataset?.signedIn !== undefined) {
                document.body.dataset.signedIn = doc.body.dataset.signedIn;
            }
            if (doc.body?.dataset?.isPublic !== undefined) {
                document.body.dataset.isPublic = doc.body.dataset.isPublic;
            }
            if (doc.body?.dataset?.accountOwner !== undefined) {
                document.body.dataset.accountOwner = doc.body.dataset.accountOwner;
            }
            if (doc.body?.dataset?.username !== undefined) {
                document.body.dataset.username = doc.body.dataset.username;
            }
            if (doc.body?.dataset?.firstPostPending !== undefined) {
                document.body.dataset.firstPostPending = doc.body.dataset.firstPostPending;
            }
            if (doc.title) document.title = doc.title;

            // Sync full-bleed ambient page backdrop cleanly
            syncBackdropElement(doc.querySelector('.page-cinema-backdrop'));

            // Sync optional first-launch title language banner
            const curBanner = document.querySelector('.title-lang-banner');
            const nextBanner = doc.querySelector('.title-lang-banner');
            if (curBanner && !nextBanner) curBanner.remove();
            else if (!curBanner && nextBanner) document.getElementById('main')?.before(nextBanner);

            // Sync active sidebar nav pill
            const activeHrefs = new Set(
                [...doc.querySelectorAll('.app-nav a[aria-current="page"]')].map(a => a.getAttribute('href'))
            );
            syncSidebarActiveHrefs(activeHrefs);

            // Swap <main> (strip <script src> tags inside incoming main since ensureDocScripts loaded them once)
            const curMain = document.getElementById('main');
            const nextMain = doc.getElementById('main');
            if (!curMain || !nextMain) {
                if (pushedOptimistically) location.replace(finalUrl.href);
                else location.assign(finalUrl.href);
                return;
            }
            nextMain.querySelectorAll('script[src]').forEach(s => s.remove());
            curMain.replaceWith(nextMain);
            if (!nextMain.querySelector('[autofocus]') && (!document.activeElement || document.activeElement === document.body)) {
                nextMain.focus({preventScroll: true});
            }

            const fullHref = finalUrl.pathname + finalUrl.search + (target.hash || finalUrl.hash || '');
            if (pushedOptimistically) {
                if (fullHref !== (location.pathname + location.search + location.hash)) {
                    history.replaceState({softNav: true}, '', fullHref);
                }
            } else if (push) {
                history.pushState({softNav: true}, '', fullHref);
            }

            // Synchronously rebuild 3D shelf rows & page handlers BEFORE first paint (zero FOUC)
            runAllPageInits();

            if (!reduceMotion) {
                nextMain.classList.add('is-soft-entering');
                nextMain.addEventListener('animationend', () => nextMain.classList.remove('is-soft-entering'), {once: true});
            }

            if (preserveScroll) {
                window.scrollTo(0, prevScrollY);
            } else {
                const hash = target.hash || finalUrl.hash;
                if (hash && hash.length > 1) {
                    const anchorEl = document.getElementById(decodeURIComponent(hash.slice(1)));
                    if (anchorEl) anchorEl.scrollIntoView({behavior: 'auto'});
                    else window.scrollTo(0, 0);
                } else if (!showedSkeleton) {
                    window.scrollTo(0, 0);
                }
            }
            scheduleTwinPrefetch();
        } catch (err) {
            if (err?.name === 'AbortError') return;
            if (pushedOptimistically) location.replace(target.href);
            else location.assign(target.href);
        }
    }

    document.addEventListener('click', event => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const a = event.target.closest('a[href]');
        if (!a) return;
        if (a.target || a.hasAttribute('download') || a.hasAttribute('data-no-softnav') || a.hasAttribute('data-open-spotlight')) return;
        if (a.closest('.filter-group, .custom-shelf-bar') || a.hasAttribute('data-library-filter-link')) return;
        if (a.closest('.stats-grid') && document.getElementById('library-results') && new URL(a.href, location.origin).pathname === '/') return;
        const href = a.getAttribute('href');
        if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
        const url = new URL(a.href, location.origin);
        if (isSamePageHashOnly(url)) return;
        if (!canSoftNavUrl(url.href)) return;
        event.preventDefault();
        softNavigate(url.href, {push: true, preview: extractNavPreview(a)});
    });

    window.addEventListener('popstate', () => {
        if (canSoftNavUrl(location.href)) {
            softNavigate(location.href, {push: false});
        } else {
            location.reload();
        }
    });

    function refreshCurrent({preserveScroll = true} = {}) {
        invalidateCaches();
        return softNavigate(location.href, {push: false, preserveScroll});
    }

    // 7. Mobile Pull-to-Refresh + Accessible Single-Tap Refresh
    (() => {
        const indicator = document.getElementById('ptr-indicator');
        const labelEl = indicator?.querySelector('[data-ptr-label]');
        if (!indicator) return;

        const THRESHOLD = 66;
        const MAX_PULL = 96;
        let isRefreshing = false;
        let tracking = false;
        let pulling = false;
        let armed = false;
        let startX = 0;
        let startY = 0;
        let lastPull = 0;

        function hasScrolledAncestor(target) {
            let el = target instanceof Element ? target : null;
            while (el && el !== document.body && el !== document.documentElement) {
                if (el.scrollTop > 0) {
                    const oy = getComputedStyle(el).overflowY;
                    if (oy === 'auto' || oy === 'scroll') return true;
                }
                el = el.parentElement;
            }
            return false;
        }

        function setVisual(pullPx, stateClass) {
            const clamped = Math.max(0, Math.min(MAX_PULL, pullPx));
            const y = Math.round(-68 + clamped * 1.18);
            const rot = Math.round((clamped / THRESHOLD) * 210);
            indicator.style.setProperty('--ptr-y', `${y}px`);
            indicator.style.setProperty('--ptr-rot', `${rot}deg`);
            indicator.classList.toggle('is-pulling', stateClass === 'pulling');
            indicator.classList.toggle('is-armed', stateClass === 'armed');
            indicator.classList.toggle('is-refreshing', stateClass === 'refreshing');
            indicator.classList.toggle('is-done', stateClass === 'done');
        }

        function resetIndicator() {
            indicator.classList.remove('is-pulling', 'is-armed', 'is-refreshing', 'is-done');
            indicator.style.removeProperty('--ptr-y');
            indicator.style.removeProperty('--ptr-rot');
            if (labelEl) labelEl.textContent = '';
        }

        async function runPageRefresh() {
            if (isRefreshing) return;
            isRefreshing = true;
            const triggers = Array.from(document.querySelectorAll('[data-ptr-trigger]'));
            triggers.forEach(btn => {
                btn.classList.add('is-spinning');
                btn.disabled = true;
            });
            setVisual(62, 'refreshing');
            if (labelEl) labelEl.textContent = indicator.dataset.loadingText || 'Refreshing…';

            try {
                const csrf = document.querySelector('meta[name="csrf-token"]')?.content || '';
                const fetcher = window.MovieListHTTP?.fetch || window.fetch.bind(window);
                let signedIn = false;
                try {
                    const res = await fetcher('/api/refresh', {
                        method: 'POST',
                        headers: {
                            'Accept': 'application/json',
                            'X-CSRF-Token': csrf,
                        },
                    });
                    if (res.ok) {
                        const data = await res.json().catch(() => ({}));
                        signedIn = Boolean(data?.signed_in);
                    }
                } catch (_) {}
                if (signedIn) {
                    await new Promise(resolve => setTimeout(resolve, 260));
                }
                if (canSoftNavUrl(location.href)) {
                    await refreshCurrent({preserveScroll: false});
                } else {
                    location.reload();
                    return;
                }
                setVisual(56, 'done');
                if (labelEl) labelEl.textContent = indicator.dataset.doneText || 'Up to date';
                await new Promise(resolve => setTimeout(resolve, 420));
            } finally {
                resetIndicator();
                triggers.forEach(btn => {
                    btn.classList.remove('is-spinning');
                    btn.disabled = false;
                });
                isRefreshing = false;
            }
        }

        document.addEventListener('click', event => {
            const btn = event.target.closest('[data-ptr-trigger]');
            if (!btn) return;
            event.preventDefault();
            runPageRefresh();
        });

        document.addEventListener('touchstart', event => {
            if (isRefreshing || event.touches.length !== 1) return;
            if (window.scrollY > 1) return;
            if (document.querySelector('dialog[open]')) return;
            if (document.body.classList.contains('is-shelf-dragging')) return;
            if (event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
            if (hasScrolledAncestor(event.target)) return;
            const touch = event.touches[0];
            tracking = true;
            pulling = false;
            armed = false;
            lastPull = 0;
            startX = touch.clientX;
            startY = touch.clientY;
        }, {passive: true});

        document.addEventListener('touchmove', event => {
            if (!tracking || isRefreshing || event.touches.length !== 1) return;
            if (document.body.classList.contains('is-shelf-dragging') || document.querySelector('dialog[open]')) {
                tracking = false;
                pulling = false;
                resetIndicator();
                return;
            }
            const touch = event.touches[0];
            const dx = touch.clientX - startX;
            const dy = touch.clientY - startY;
            if (!pulling) {
                if (dy < 10) {
                    if (dy < -6 || Math.abs(dx) > 14) tracking = false;
                    return;
                }
                if (dy <= Math.abs(dx) * 1.35 || window.scrollY > 1) {
                    tracking = false;
                    return;
                }
                pulling = true;
            }
            if (dy <= 0) {
                lastPull = 0;
                resetIndicator();
                return;
            }
            event.preventDefault();
            lastPull = Math.min(MAX_PULL, dy * 0.48);
            const nowArmed = lastPull >= THRESHOLD;
            if (nowArmed && !armed) {
                try { navigator.vibrate?.(12); } catch (_) {}
            }
            armed = nowArmed;
            setVisual(lastPull, armed ? 'armed' : 'pulling');
            if (labelEl) {
                labelEl.textContent = armed
                    ? (indicator.dataset.releaseText || 'Release to refresh')
                    : (indicator.dataset.pullText || 'Pull to refresh');
            }
        }, {passive: false});

        function finishTouch() {
            if (!tracking) return;
            const shouldRefresh = pulling && armed;
            tracking = false;
            pulling = false;
            armed = false;
            lastPull = 0;
            if (shouldRefresh) {
                runPageRefresh();
            } else {
                resetIndicator();
            }
        }

        document.addEventListener('touchend', finishTouch, {passive: true});
        document.addEventListener('touchcancel', () => {
            tracking = false;
            pulling = false;
            armed = false;
            lastPull = 0;
            if (!isRefreshing) resetIndicator();
        }, {passive: true});
    })();

    /* ----------------------------------------------------------------------
       14. Native App Touch Polish (Block Accidental Link/Poster Drag & Callout)
       ---------------------------------------------------------------------- */
    (function initNativeTouchPolish() {
        document.addEventListener('dragstart', event => {
            const el = event.target instanceof Element ? event.target : event.target?.parentElement;
            if (!el) return;
            const explicitDraggable = el.closest('[draggable="true"]');
            if (explicitDraggable && !explicitDraggable.matches('a, img')) return;
            if (el.closest('a, img, .movie-card, .poster-wrap, .poster-card, .poster-link, .shelf-spine-face, .account-menu')) {
                event.preventDefault();
            }
        }, true);

        const isTouchLike = () =>
            Boolean(window.matchMedia?.('(pointer: coarse)')?.matches) ||
            document.documentElement.classList.contains('is-android-app');
        document.addEventListener('contextmenu', event => {
            const el = event.target instanceof Element ? event.target : event.target?.parentElement;
            if (!el || el.closest('input, textarea, [contenteditable="true"]')) return;
            if (isTouchLike() && el.closest('a, img, button, summary, .movie-card, .poster-wrap, .poster-card, .poster-link, .shelf-spine-face, .account-menu')) {
                event.preventDefault();
            }
        });
    })();

    // Expose refresh & soft navigation hooks
    window.MovieListCinema = Object.freeze({
        refreshSlidingPill: () => updateSlidingPill(document, {sync: false, force: true}),
        invalidateCaches,
        refreshCurrent,
        softNavigate
    });
})();
