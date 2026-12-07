/* Android First-Launch Welcome Tour (native <dialog> + CSS scroll-snap carousel) */
(() => {
    'use strict';

    const SEEN_KEY = 'mml_welcome_seen_v1';
    let seenPersisted = false;

    function persistWelcomeSeen() {
        try { localStorage.setItem(SEEN_KEY, '1'); } catch (_) {}
        if (seenPersisted) return;
        seenPersisted = true;
        const csrf = document.querySelector('meta[name="csrf-token"]')?.content || '';
        const fetcher = window.MovieListHTTP?.fetch || window.fetch.bind(window);
        fetcher('/api/welcome-seen', {
            method: 'POST',
            headers: {
                'Accept': 'application/json',
                'X-CSRF-Token': csrf,
            },
            keepalive: true,
        }).catch(() => { seenPersisted = false; });
    }

    function initWelcomeTour() {
        const dialog = document.getElementById('android-welcome-dialog');
        if (!dialog || dialog.dataset.welcomeBound === '1') return;
        dialog.dataset.welcomeBound = '1';

        const track = dialog.querySelector('[data-welcome-track]');
        const slides = Array.from(track?.querySelectorAll('.welcome-slide') || []);
        const markers = Array.from(dialog.querySelectorAll('[data-welcome-slide]'));
        const prevBtn = dialog.querySelector('[data-welcome-prev]');
        const nextBtn = dialog.querySelector('[data-welcome-next]');
        const stepActions = dialog.querySelector('[data-welcome-step-actions]');
        const finalActions = dialog.querySelector('[data-welcome-final-actions]');
        const finishBtn = dialog.querySelector('[data-welcome-finish]');
        const statusEl = dialog.querySelector('[data-welcome-status]');
        if (!track || !slides.length) return;

        const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
        let settledIndex = 0;
        let activeMarkerIndex = 0;
        let pendingTarget = null;
        let pendingFromLeft = null;
        let rafId = 0;
        let settleTimer = 0;

        function nearestSlideIndex() {
            const center = track.scrollLeft + track.clientWidth / 2;
            let best = 0;
            let bestDist = Infinity;
            slides.forEach((slide, idx) => {
                const sc = slide.offsetLeft + slide.offsetWidth / 2;
                const dist = Math.abs(sc - center);
                if (dist < bestDist) {
                    bestDist = dist;
                    best = idx;
                }
            });
            return best;
        }

        function setActiveMarker(idx) {
            if (idx === activeMarkerIndex) return;
            activeMarkerIndex = idx;
            markers.forEach((btn, i) => {
                if (i === idx) btn.setAttribute('aria-current', 'true');
                else btn.removeAttribute('aria-current');
            });
        }

        function syncControls(idx, announce) {
            const isFirst = idx === 0;
            const isLast = idx === slides.length - 1;
            const prevHadFocus = document.activeElement === prevBtn;
            const nextHadFocus = document.activeElement === nextBtn;

            if (prevBtn) prevBtn.disabled = isFirst;
            if (stepActions) stepActions.hidden = isLast;
            if (finalActions) finalActions.hidden = !isLast;

            if (isFirst && prevHadFocus && nextBtn && !isLast) {
                nextBtn.focus();
            } else if (isLast && nextHadFocus && finishBtn) {
                finishBtn.focus();
            }

            setActiveMarker(idx);
            if (announce && idx !== settledIndex && statusEl) {
                const tmpl = dialog.dataset.slideAnnounce || 'Slide {n} of {total}';
                statusEl.textContent = tmpl
                    .replace('{n}', String(idx + 1))
                    .replace('{total}', String(slides.length));
            }
            settledIndex = idx;
        }

        function scrollToSlide(idx) {
            const target = Math.max(0, Math.min(slides.length - 1, idx));
            const slide = slides[target];
            if (!slide) return;
            const targetCenter = slide.offsetLeft + slide.offsetWidth / 2;
            const trackCenter = track.scrollLeft + track.clientWidth / 2;
            const delta = targetCenter - trackCenter;
            pendingTarget = target;
            pendingFromLeft = track.scrollLeft;
            setActiveMarker(target);
            if (Math.abs(delta) < 1) {
                pendingTarget = null;
                pendingFromLeft = null;
                syncControls(target, true);
                return;
            }
            track.scrollBy({
                left: delta,
                behavior: reduceMotion() ? 'auto' : 'smooth',
            });
        }

        function handleSettled() {
            if (
                pendingTarget !== null &&
                pendingFromLeft !== null &&
                Math.abs(track.scrollLeft - pendingFromLeft) < 1
            ) {
                return;
            }
            const idx = nearestSlideIndex();
            pendingTarget = null;
            pendingFromLeft = null;
            syncControls(idx, true);
        }

        track.addEventListener('scroll', () => {
            if (pendingTarget === null && !rafId) {
                rafId = requestAnimationFrame(() => {
                    rafId = 0;
                    setActiveMarker(nearestSlideIndex());
                });
            }
            if (!('onscrollend' in window)) {
                clearTimeout(settleTimer);
                settleTimer = setTimeout(handleSettled, 140);
            }
        }, {passive: true});

        if ('onscrollend' in window) {
            track.addEventListener('scrollend', handleSettled);
        }

        prevBtn?.addEventListener('click', () => {
            const base = pendingTarget !== null ? pendingTarget : nearestSlideIndex();
            scrollToSlide(base - 1);
        });
        nextBtn?.addEventListener('click', () => {
            const base = pendingTarget !== null ? pendingTarget : nearestSlideIndex();
            scrollToSlide(base + 1);
        });
        markers.forEach((btn, idx) => {
            btn.addEventListener('click', () => scrollToSlide(idx));
        });

        const starterUrl = (dialog.dataset.starterUrl || '').trim();

        function closeTour(markSeen = true, goStarter = false) {
            if (markSeen) persistWelcomeSeen();
            if (dialog.open) dialog.close(goStarter ? 'starter' : 'dismissed');
            if (goStarter && starterUrl) {
                location.assign(starterUrl);
            }
        }

        dialog.querySelectorAll('[data-welcome-close], [data-welcome-finish]').forEach(btn => {
            btn.addEventListener('click', () => closeTour(true, Boolean(starterUrl)));
        });
        dialog.querySelector('[data-welcome-signin]')?.addEventListener('click', ev => {
            persistWelcomeSeen();
            if (dialog.open) dialog.close('signin');
            if (window.MyMovieListAuthModal?.open?.('signin')) {
                ev.preventDefault();
            }
        });

        dialog.addEventListener('close', () => {
            persistWelcomeSeen();
            dialog.returnValue = '';
        });

        function initDemoShelf() {
            const shelf = dialog.querySelector('[data-welcome-demo-shelf]');
            const pill = dialog.querySelector('[data-welcome-demo-pill]');
            if (!shelf || shelf.dataset.demoBound === '1') return;
            shelf.dataset.demoBound = '1';

            const HOLD_MS = 175;
            const MOVE_CANCEL_PX = 9;
            const SPRING_EASE = 'cubic-bezier(0.22, 1.12, 0.36, 1)';
            let holdTimer = 0;
            let pending = null;
            let drag = null;
            let suppressClickUntil = 0;

            function moveNode(parent, item, ref) {
                if ('moveBefore' in Element.prototype) {
                    try { parent.moveBefore(item, ref); return; } catch (_) {}
                }
                if (ref) ref.before(item);
                else parent.append(item);
            }

            function renumber() {
                shelf.querySelectorAll('.welcome-demo-book').forEach((book, idx) => {
                    const num = book.querySelector('.welcome-demo-num');
                    if (num) num.textContent = '#0' + (idx + 1);
                });
            }

            function setPill(mode) {
                if (!pill) return;
                if (mode === 'reordered') {
                    pill.textContent = pill.dataset.reorderedText || pill.textContent;
                    pill.classList.add('is-celebrate');
                } else if (mode === 'opened') {
                    if (!pill.classList.contains('is-celebrate')) {
                        pill.textContent = pill.dataset.openedText || pill.textContent;
                    }
                } else {
                    pill.textContent = pill.dataset.idleText || pill.textContent;
                    pill.classList.remove('is-celebrate');
                }
            }

            function toggleOpen(book) {
                const wasOpen = book.classList.contains('is-open');
                shelf.querySelectorAll('.welcome-demo-book.is-open').forEach(b => {
                    b.classList.remove('is-open');
                    b.setAttribute('aria-expanded', 'false');
                });
                if (!wasOpen) {
                    book.classList.add('is-open');
                    book.setAttribute('aria-expanded', 'true');
                    setPill('opened');
                }
            }

            function flipMove(book, targetRef) {
                const siblings = [...shelf.querySelectorAll('.welcome-demo-book')];
                const before = new Map(siblings.map(b => [b, b.getBoundingClientRect()]));
                moveNode(shelf, book, targetRef);
                renumber();
                if (reduceMotion()) return;
                for (const b of siblings) {
                    if (b === book) continue;
                    const prev = before.get(b);
                    const next = b.getBoundingClientRect();
                    const dx = prev.left - next.left;
                    if (Math.abs(dx) > 0.5) {
                        b.getAnimations?.().forEach(a => a.cancel());
                        b.animate(
                            [{transform: `translate3d(${dx}px, 0, 0)`}, {transform: 'none'}],
                            {duration: 240, easing: SPRING_EASE}
                        );
                    }
                }
            }

            function applyDragTransform() {
                if (!drag) return;
                drag.raf = 0;
                const {book, dx, dy, tilt} = drag;
                book.style.transform = `translate3d(${dx.toFixed(1)}px, ${(dy - 10).toFixed(1)}px, 0) rotate(${tilt.toFixed(2)}deg) scale(1.07)`;
            }

            function activateDrag(book, pid, x, y) {
                book.classList.remove('is-hold-arming');
                const openBefore = shelf.querySelector('.welcome-demo-book.is-open');
                if (openBefore) {
                    openBefore.classList.remove('is-open');
                    openBefore.setAttribute('aria-expanded', 'false');
                }
                const origOrder = [...shelf.querySelectorAll('.welcome-demo-book')];
                shelf.classList.add('is-dragging');
                track.classList.add('is-demo-dragging');
                const startRect = book.getBoundingClientRect();
                book.classList.add('is-dragging-item');
                try { book.setPointerCapture(pid); } catch (_) {}
                try { navigator.vibrate?.(16); } catch (_) {}
                drag = {
                    book,
                    pid,
                    origOrder,
                    anchorX: startRect.left + startRect.width / 2,
                    anchorY: startRect.top + startRect.height / 2,
                    lastX: x,
                    dx: x - (startRect.left + startRect.width / 2),
                    dy: Math.max(-24, Math.min(24, y - (startRect.top + startRect.height / 2))),
                    tilt: 0,
                    moved: false,
                    raf: 0,
                };
                applyDragTransform();
                suppressClickUntil = Date.now() + 700;
            }

            function endDrag(cancel) {
                if (!drag) return;
                const {book, pid, origOrder, moved, raf} = drag;
                if (raf) cancelAnimationFrame(raf);
                drag = null;

                const releaseRect = book.getBoundingClientRect();
                if (cancel) {
                    origOrder.forEach(b => shelf.append(b));
                    renumber();
                }
                book.style.transform = '';
                book.classList.remove('is-dragging-item');
                shelf.classList.remove('is-dragging');
                track.classList.remove('is-demo-dragging');
                try { if (book.hasPointerCapture?.(pid)) book.releasePointerCapture(pid); } catch (_) {}

                const finalRect = book.getBoundingClientRect();
                const fdx = releaseRect.left - finalRect.left;
                const fdy = releaseRect.top - finalRect.top;
                if (!reduceMotion() && (Math.abs(fdx) > 0.5 || Math.abs(fdy) > 0.5)) {
                    book.animate(
                        [
                            {transform: `translate3d(${fdx}px, ${fdy}px, 0) scale(1.06)`},
                            {transform: 'none'}
                        ],
                        {duration: 320, easing: SPRING_EASE}
                    );
                }
                if (!cancel && moved) {
                    setPill('reordered');
                    if (statusEl) {
                        const pos = [...shelf.querySelectorAll('.welcome-demo-book')].indexOf(book) + 1;
                        statusEl.textContent = `${book.dataset.demoTitle || ''} → #0${pos}`;
                    }
                }
                suppressClickUntil = Date.now() + 360;
            }

            shelf.addEventListener('pointerdown', ev => {
                if (ev.pointerType === 'mouse' && ev.button !== 0) return;
                if (drag) return;
                const book = ev.target.closest('.welcome-demo-book');
                if (!book) return;
                ev.stopPropagation();
                clearTimeout(holdTimer);
                const pid = ev.pointerId;
                const sx = ev.clientX;
                const sy = ev.clientY;
                book.classList.add('is-hold-arming');
                pending = {book, pid, sx, sy, lx: sx, ly: sy};
                holdTimer = setTimeout(() => {
                    if (!pending || pending.pid !== pid || !book.isConnected) return;
                    const cur = pending;
                    pending = null;
                    activateDrag(cur.book, cur.pid, cur.lx, cur.ly);
                }, HOLD_MS);
            });

            document.addEventListener('pointermove', ev => {
                if (pending && ev.pointerId === pending.pid) {
                    pending.lx = ev.clientX;
                    pending.ly = ev.clientY;
                    if (Math.hypot(ev.clientX - pending.sx, ev.clientY - pending.sy) > MOVE_CANCEL_PX) {
                        clearTimeout(holdTimer);
                        pending.book.classList.remove('is-hold-arming');
                        pending = null;
                    }
                    return;
                }
                if (!drag || ev.pointerId !== drag.pid) return;
                const vx = ev.clientX - drag.lastX;
                drag.lastX = ev.clientX;
                drag.tilt = drag.tilt * 0.72 + Math.max(-7, Math.min(7, vx * 0.42)) * 0.28;

                // Live midpoint swap with hysteresis so neighboring books glide smoothly aside
                const siblings = [...shelf.querySelectorAll('.welcome-demo-book')];
                const curIdx = siblings.indexOf(drag.book);
                let targetRef = undefined;
                if (curIdx > 0) {
                    const prev = siblings[curIdx - 1];
                    const pr = prev.getBoundingClientRect();
                    if (ev.clientX < pr.left + pr.width * 0.55) {
                        targetRef = prev;
                    }
                }
                if (targetRef === undefined && curIdx >= 0 && curIdx < siblings.length - 1) {
                    const next = siblings[curIdx + 1];
                    const nr = next.getBoundingClientRect();
                    if (ev.clientX > nr.left + nr.width * 0.45) {
                        targetRef = next.nextElementSibling;
                    }
                }
                if (targetRef !== undefined) {
                    const beforeAnchor = drag.book.getBoundingClientRect();
                    flipMove(drag.book, targetRef);
                    if (!drag.book.hasPointerCapture?.(drag.pid)) {
                        try { drag.book.setPointerCapture(drag.pid); } catch (_) {}
                    }
                    // Update layout anchor after DOM move so lifted book stays glued to finger
                    const savedT = drag.book.style.transform;
                    drag.book.style.transform = 'none';
                    const fresh = drag.book.getBoundingClientRect();
                    drag.book.style.transform = savedT;
                    drag.anchorX = fresh.left + fresh.width / 2;
                    drag.anchorY = fresh.top + fresh.height / 2;
                    drag.moved = true;
                    void beforeAnchor;
                }

                drag.dx = ev.clientX - drag.anchorX;
                drag.dy = Math.max(-28, Math.min(28, ev.clientY - drag.anchorY));
                if (!drag.raf) drag.raf = requestAnimationFrame(applyDragTransform);
            });

            shelf.addEventListener('touchmove', ev => {
                if (drag && ev.cancelable) ev.preventDefault();
            }, {passive: false});

            const finish = (ev, cancel) => {
                if (pending && ev.pointerId === pending.pid) {
                    clearTimeout(holdTimer);
                    pending.book.classList.remove('is-hold-arming');
                    pending = null;
                }
                if (drag && ev.pointerId === drag.pid) {
                    endDrag(cancel);
                }
            };
            document.addEventListener('pointerup', ev => finish(ev, false));
            document.addEventListener('pointercancel', ev => finish(ev, true));
            document.addEventListener('keydown', ev => {
                if (ev.key === 'Escape' && drag) {
                    ev.preventDefault();
                    ev.stopPropagation();
                    endDrag(true);
                }
            }, true);

            shelf.addEventListener('click', ev => {
                if (Date.now() < suppressClickUntil) {
                    ev.preventDefault();
                    ev.stopPropagation();
                    return;
                }
                const book = ev.target.closest('.welcome-demo-book');
                if (book) toggleOpen(book);
            });

            shelf.addEventListener('keydown', ev => {
                const book = ev.target.closest('.welcome-demo-book');
                if (!book) return;
                if (ev.key === 'Enter' || ev.key === ' ') {
                    ev.preventDefault();
                    toggleOpen(book);
                    return;
                }
                if (ev.altKey && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight')) {
                    ev.preventDefault();
                    const list = [...shelf.querySelectorAll('.welcome-demo-book')];
                    const idx = list.indexOf(book);
                    if (ev.key === 'ArrowLeft' && idx > 0) {
                        flipMove(book, list[idx - 1]);
                        book.focus({preventScroll: true});
                        setPill('reordered');
                    } else if (ev.key === 'ArrowRight' && idx >= 0 && idx < list.length - 1) {
                        flipMove(book, list[idx + 1].nextElementSibling);
                        book.focus({preventScroll: true});
                        setPill('reordered');
                    }
                }
            });

            shelf.addEventListener('contextmenu', ev => {
                if (pending || drag) ev.preventDefault();
            });
            shelf.addEventListener('dragstart', ev => ev.preventDefault());
        }
        initDemoShelf();

        function initSlideDemos() {
            // Slide 1: Interactive view-mode preview switcher
            const fan = dialog.querySelector('[data-welcome-fan]');
            const modeBtns = [...dialog.querySelectorAll('[data-welcome-mode]')];
            modeBtns.forEach(btn => {
                btn.addEventListener('click', () => {
                    const mode = btn.dataset.welcomeMode || 'shelf';
                    modeBtns.forEach(b => {
                        const active = b === btn;
                        b.classList.toggle('is-active', active);
                        b.setAttribute('aria-pressed', String(active));
                    });
                    if (fan) {
                        fan.classList.remove('is-mode-shelf', 'is-mode-cards', 'is-mode-posters');
                        fan.classList.add('is-mode-' + mode);
                    }
                });
            });

            // Slide 3: 1-tap recommendation save toggle
            const recBtn = dialog.querySelector('[data-welcome-rec-add]');
            recBtn?.addEventListener('click', () => {
                const next = recBtn.getAttribute('aria-pressed') !== 'true';
                recBtn.setAttribute('aria-pressed', String(next));
                recBtn.classList.toggle('is-saved', next);
                recBtn.textContent = next ? (recBtn.dataset.saved || '✓') : (recBtn.dataset.idle || '+');
            });

            // Slide 4: Live Interactive Social Feed + DM Demo
            const socialWrap = dialog.querySelector('[data-welcome-social-demo]');
            const socialPill = dialog.querySelector('[data-welcome-social-pill]');
            if (!socialWrap) return;

            const celebrateSocial = () => {
                if (!socialPill || socialPill.classList.contains('is-celebrate')) return;
                socialPill.textContent = socialPill.dataset.doneText || socialPill.textContent;
                socialPill.classList.add('is-celebrate');
            };

            const spoilerBtn = socialWrap.querySelector('[data-welcome-spoiler-btn]');
            const spoilerText = socialWrap.querySelector('[data-welcome-spoiler-text]');
            spoilerBtn?.addEventListener('click', () => {
                const revealed = spoilerBtn.getAttribute('aria-pressed') !== 'true';
                spoilerBtn.setAttribute('aria-pressed', String(revealed));
                spoilerText?.classList.toggle('is-blurred', !revealed);
                spoilerBtn.textContent = revealed ? (spoilerBtn.dataset.hide || 'Hide') : (spoilerBtn.dataset.show || 'Reveal');
                celebrateSocial();
            });

            const likeBtn = socialWrap.querySelector('[data-welcome-like-btn]');
            const likeCountEl = socialWrap.querySelector('[data-welcome-like-count]');
            likeBtn?.addEventListener('click', () => {
                const liked = likeBtn.getAttribute('aria-pressed') !== 'true';
                likeBtn.setAttribute('aria-pressed', String(liked));
                likeBtn.classList.toggle('is-liked', liked);
                if (likeCountEl) likeCountEl.textContent = liked ? '25' : '24';
                if (!reduceMotion()) {
                    const svg = likeBtn.querySelector('.welcome-like-svg');
                    svg?.animate(
                        liked
                            ? [{transform: 'scale(1)'}, {transform: 'scale(.72)', offset: 0.2}, {transform: 'scale(1.36)', offset: 0.55}, {transform: 'scale(1)'}]
                            : [{transform: 'scale(1)'}, {transform: 'scale(.86)'}, {transform: 'scale(1)'}],
                        {duration: liked ? 480 : 220, easing: 'ease-out'}
                    );
                    if (liked) {
                        const ring = likeBtn.querySelector('.welcome-like-ring');
                        ring?.animate([{transform: 'scale(.4)', opacity: 0.9}, {transform: 'scale(1.85)', opacity: 0}], {duration: 480, easing: 'cubic-bezier(.2,.7,.3,1)'});
                        likeBtn.querySelectorAll('.welcome-like-sparks i').forEach((sp, i, all) => {
                            const angle = (i / all.length) * Math.PI * 2 + 0.2;
                            const dist = i % 2 ? 15 : 20;
                            sp.animate(
                                [{transform: 'translate(0, 0) scale(1)', opacity: 1}, {transform: `translate(${Math.cos(angle) * dist}px, ${Math.sin(angle) * dist}px) scale(.2)`, opacity: 0}],
                                {duration: 500, delay: 40, easing: 'cubic-bezier(.15,.75,.3,1)'}
                            );
                        });
                    }
                }
                celebrateSocial();
            });

            const sendBtn = socialWrap.querySelector('[data-welcome-send-btn]');
            const sendLbl = socialWrap.querySelector('[data-welcome-send-label]');
            const dmCard = socialWrap.querySelector('[data-welcome-dm-card]');
            sendBtn?.addEventListener('click', () => {
                const plane = sendBtn.querySelector('.welcome-send-plane');
                if (!reduceMotion() && plane) {
                    plane.animate(
                        [{transform: 'none', opacity: 1}, {transform: 'translate(-3px, 2px) rotate(8deg)', opacity: 1, offset: 0.2}, {transform: 'translate(42px, -28px) rotate(-14deg) scale(.5)', opacity: 0}],
                        {duration: 460, easing: 'cubic-bezier(.5,0,.75,0)'}
                    );
                }
                sendBtn.classList.add('is-sent');
                if (sendLbl) sendLbl.textContent = sendLbl.dataset.sent || 'Sent!';
                dmCard?.classList.add('is-pulsed');
                setTimeout(() => {
                    dmCard?.classList.remove('is-pulsed');
                    sendBtn.classList.remove('is-sent');
                    if (sendLbl) sendLbl.textContent = sendLbl.dataset.idle || 'Send';
                }, 1400);
                celebrateSocial();
            });

            const dmReactBtn = socialWrap.querySelector('[data-welcome-dm-react]');
            const dmHeartEl = socialWrap.querySelector('[data-welcome-dm-heart]');
            const dmCountEl = socialWrap.querySelector('[data-welcome-dm-rcount]');
            const toggleDmReaction = forceOn => {
                if (!dmReactBtn) return;
                const next = typeof forceOn === 'boolean' ? forceOn : (dmReactBtn.getAttribute('aria-pressed') !== 'true');
                dmReactBtn.setAttribute('aria-pressed', String(next));
                dmReactBtn.classList.toggle('is-reacted', next);
                if (dmHeartEl) dmHeartEl.textContent = next ? '❤️' : '♡';
                if (dmCountEl) dmCountEl.hidden = !next;
                if (!reduceMotion() && next) {
                    dmReactBtn.animate(
                        [{transform: 'scale(0.8)'}, {transform: 'scale(1.22)', offset: 0.5}, {transform: 'scale(1)'}],
                        {duration: 320, easing: 'cubic-bezier(.22,1.2,.36,1)'}
                    );
                }
                celebrateSocial();
            };
            dmReactBtn?.addEventListener('click', () => toggleDmReaction());
            dmCard?.addEventListener('dblclick', ev => {
                if (ev.target.closest('button')) return;
                toggleDmReaction(true);
            });

            const dmAddBtn = socialWrap.querySelector('[data-welcome-dm-add]');
            dmAddBtn?.addEventListener('click', () => {
                const saved = dmAddBtn.getAttribute('aria-pressed') !== 'true';
                dmAddBtn.setAttribute('aria-pressed', String(saved));
                dmAddBtn.classList.toggle('is-saved', saved);
                dmAddBtn.textContent = saved ? (dmAddBtn.dataset.saved || '✓') : (dmAddBtn.dataset.idle || '+');
                celebrateSocial();
            });

            // TR Slide: "The Godfather mı, Baba mı?" live title & poster preference saver
            const tlangBtns = [...dialog.querySelectorAll('[data-welcome-title-lang]')];
            const tlangPill = dialog.querySelector('[data-welcome-tlang-pill]');
            tlangBtns.forEach(btn => {
                btn.addEventListener('click', async () => {
                    const mode = btn.dataset.welcomeTitleLang;
                    if (mode !== 'original' && mode !== 'localized') return;
                    tlangBtns.forEach(b => {
                        const on = b === btn;
                        b.classList.toggle('is-selected', on);
                        b.setAttribute('aria-pressed', String(on));
                    });
                    if (tlangPill) {
                        const tt = m => (window.MovieListI18n ? window.MovieListI18n.t(m) : m);
                        tlangPill.textContent = mode === 'localized'
                            ? (tlangPill.dataset.savedLocalized || tt('✓ Localized selected'))
                            : (tlangPill.dataset.savedOriginal || tt('✓ Original selected'));
                        tlangPill.classList.add('is-celebrate');
                    }
                    document.querySelectorAll('.title-lang-banner').forEach(el => el.remove());
                    try {
                        const fd = new FormData();
                        fd.append('csrf_token', document.querySelector('meta[name="csrf-token"]')?.content || '');
                        fd.append('mode', mode);
                        fd.append('stay', '1');
                        const fetcher = window.MovieListHTTP?.fetch || window.fetch.bind(window);
                        await fetcher('/settings/title-language', {
                            method: 'POST',
                            body: fd,
                            headers: {'Accept': 'application/json'},
                        });
                    } catch (_) {}
                });
            });
        }
        initSlideDemos();

        function openTour() {
            if (dialog.open) return;
            settledIndex = 0;
            activeMarkerIndex = -1;
            pendingTarget = null;
            pendingFromLeft = null;
            dialog.showModal();
            track.scrollTo({left: 0, behavior: 'auto'});
            syncControls(0, false);
        }

        document.addEventListener('click', event => {
            const trigger = event.target.closest('[data-open-welcome-tour]');
            if (!trigger) return;
            event.preventDefault();
            openTour();
        });

        const forcedByQuery = new URLSearchParams(location.search).get('welcome') === '1';
        let locallySeen = false;
        try { locallySeen = localStorage.getItem(SEEN_KEY) === '1'; } catch (_) {}
        if (forcedByQuery || (dialog.dataset.autoOpen === '1' && !locallySeen)) {
            requestAnimationFrame(() => openTour());
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initWelcomeTour, {once: true});
    } else {
        initWelcomeTour();
    }
})();
