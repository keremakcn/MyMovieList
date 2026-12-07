(() => {
    const uiLang = () => (document.documentElement.lang || 'en').toLowerCase().slice(0, 2);
    const msg = (trStr, enStr, vals) => (window.MovieListI18n ? window.MovieListI18n.t(enStr, vals) : (uiLang() === 'tr' ? trStr : enStr));
    const csrf = () => document.querySelector('meta[name="csrf-token"]')?.content || '';
    const isSignedIn = () => document.body?.dataset?.signedIn === '1';
    const isAndroid = () => document.documentElement?.dataset?.androidApp === '1';
    const hasNativePopover = Object.hasOwn(HTMLElement.prototype, 'popover');

    const REACT_EMOJIS = ['❤️', '😂', '😮', '😢', '🔥', '👏', '🎬'];
    let pollTimer = 0;
    let currentPeer = '';
    let lastMsgIso = '';
    let renderedMsgIds = new Set();
    let attachedFilm = null;
    let dmPolicyCache = 'mutual';
    let dmPushCache = true;

    async function apiGet(url) {
        const fetcher = window.MovieListHTTP?.fetch || window.fetch.bind(window);
        const res = await fetcher(url, {headers: {'Accept': 'application/json'}});
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw Object.assign(new Error(data.error || 'request_failed'), {status: res.status, code: data.error});
        return data;
    }

    async function apiPost(url, payload) {
        const fetcher = window.MovieListHTTP?.fetch || window.fetch.bind(window);
        const res = await fetcher(url, {
            method: 'POST',
            body: JSON.stringify(payload || {}),
            headers: {
                'Accept': 'application/json',
                'Content-Type': 'application/json',
                'X-CSRF-Token': csrf()
            }
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw Object.assign(new Error(data.error || 'request_failed'), {status: res.status, code: data.error});
        return data;
    }

    function wireDialogLightDismiss(dialog) {
        if (!dialog || dialog.dataset.lightDismissBound === '1') return;
        dialog.dataset.lightDismissBound = '1';
        dialog.querySelectorAll('[data-dm-dialog-close]').forEach(btn => {
            btn.addEventListener('click', () => dialog.close());
        });
        if (!('closedBy' in HTMLDialogElement.prototype)) {
            dialog.addEventListener('click', event => {
                if (event.target !== dialog) return;
                const rect = dialog.getBoundingClientRect();
                const inside = (
                    rect.top <= event.clientY &&
                    event.clientY <= rect.top + rect.height &&
                    rect.left <= event.clientX &&
                    event.clientX <= rect.left + rect.width
                );
                if (!inside) dialog.close();
            });
        }
    }

    function formatTime(iso) {
        if (!iso) return '';
        const dt = new Date(iso);
        if (Number.isNaN(dt.getTime())) return '';
        const diffMin = Math.floor((Date.now() - dt.getTime()) / 60000);
        if (diffMin < 1) return msg('Az önce', 'Just now');
        if (diffMin < 60) return msg('{n} dk', '{n}m', {n: diffMin});
        if (diffMin < 1440) return dt.toLocaleTimeString(uiLang(), {hour: '2-digit', minute: '2-digit'});
        return dt.toLocaleDateString(uiLang(), {day: 'numeric', month: 'short'});
    }

    function policyLabel(pol) {
        if (pol === 'everyone') return msg('Herkes', 'Everyone');
        if (pol === 'off') return msg('Kapalı', 'Off');
        return msg('Karşılıklı takip', 'Mutuals');
    }

    function reasonCopy(code) {
        const map = {
            dm_mutual_required: msg('Bu kullanıcı yalnızca karşılıklı takipleştiklerinden mesaj kabul ediyor. Birbirinizi takip ettiğinizde sohbet açılır.', 'This user only accepts messages from mutual followers.'),
            dm_closed: msg('Bu kullanıcı direkt mesaj alımını kapattı.', 'This user has turned off direct messages.'),
            blocked_user: msg('Engelleme nedeniyle bu kullanıcıyla mesajlaşamazsın.', 'You cannot message this user because one of you blocked the other.'),
            comment_banned: msg('Hesabın geçici olarak topluluk kısıtlamasında.', 'Your account is temporarily restricted from community messaging.'),
            choose_username: msg('Mesaj göndermeden önce profilinden bir @kullanıcı_adı seç.', 'Choose a @username in your profile before messaging.'),
            temporarily_limited: msg('Çok hızlı mesaj gönderiyorsun. Biraz bekleyip tekrar dene.', 'You are sending messages too quickly. Please wait a moment.'),
            links_not_allowed: msg('Güvenlik nedeniyle mesajlarda dış bağlantı paylaşılamaz.', 'External links are not allowed in direct messages.'),
            spam_not_allowed: msg('Tekrarlayan spam metin gönderilemez.', 'Repeated-character spam is not allowed.'),
            moderation_blocked: msg('Bu mesaj topluluk kurallarımıza aykırı.', 'This message violates community guidelines.'),
            too_long: msg('Mesaj en fazla 1000 karakter olabilir.', 'Messages can be at most 1000 characters.'),
            empty_message: msg('Göndermek için bir mesaj yaz veya film öner.', 'Write a message or attach a film to send.'),
            not_found: msg('Kullanıcı bulunamadı.', 'User not found.'),
            cannot_dm_self: msg('Kendine mesaj gönderemezsin.', 'You cannot message yourself.')
        };
        return map[code] || msg('İşlem tamamlanamadı. Tekrar dene.', 'Could not complete action. Please try again.');
    }

    function paintBadges(count) {
        const n = Math.max(0, Number(count) || 0);
        document.querySelectorAll('[data-dm-badge]').forEach(el => {
            el.textContent = n > 99 ? '99+' : String(n);
            el.hidden = n <= 0;
        });
    }

    async function refreshUnread() {
        if (!isSignedIn()) {
            paintBadges(0);
            return;
        }
        try {
            const data = await apiGet('/api/dm/unread');
            paintBadges(data.unread_count || 0);
            if (data.dm_policy) dmPolicyCache = data.dm_policy;
            if (typeof data.dm_push === 'boolean') dmPushCache = data.dm_push;
        } catch (_) {}
    }

    function stopPolling() {
        if (pollTimer) {
            clearInterval(pollTimer);
            pollTimer = 0;
        }
    }

    function navigateSoft(url) {
        if (window.MovieListCinema?.softNavigate) window.MovieListCinema.softNavigate(url);
        else location.assign(url);
    }

    /* ----------------------------------------------------------------------
       1. Public Profile "Message" CTA
       ---------------------------------------------------------------------- */
    function initPublicProfileDmBtn() {
        const btn = document.querySelector('[data-profile-dm-btn]');
        if (!btn || !isSignedIn() || btn.dataset.dmBtnBound === '1') return;
        btn.dataset.dmBtnBound = '1';
        const uname = btn.dataset.username || '';
        if (!uname) return;
        apiGet(`/api/dm/can-message?username=${encodeURIComponent(uname)}`)
            .then(data => {
                if (data.setup_required || data.reason === 'blocked_user' || data.reason === 'cannot_dm_self') {
                    btn.hidden = true;
                    return;
                }
                if (data.recipient_policy === 'off' && !data.allowed) {
                    btn.hidden = true;
                    return;
                }
                btn.hidden = false;
                if (!data.allowed && data.reason === 'dm_mutual_required') {
                    btn.title = msg('Karşılıklı takipleşince mesaj gönderebilirsin', 'Message once you follow each other');
                }
            })
            .catch(() => {});
    }

    /* ----------------------------------------------------------------------
       2. Settings DM Privacy & Android DM Push Switch
       ---------------------------------------------------------------------- */
    function initSettingsDm() {
        const wrap = document.querySelector('[data-dm-settings]');
        if (!wrap || !isSignedIn() || wrap.dataset.dmSettingsBound === '1') return;
        wrap.dataset.dmSettingsBound = '1';
        const policyBtns = [...wrap.querySelectorAll('[data-dm-policy-choice]')];
        const pushSwitch = document.querySelector('[data-dm-push-switch]');
        const statusEl = document.querySelector('[data-notif-pref-status]');

        function paint() {
            policyBtns.forEach(b => {
                const on = b.dataset.dmPolicyChoice === dmPolicyCache;
                b.classList.toggle('is-active', on);
                b.setAttribute('aria-pressed', String(on));
            });
            if (pushSwitch) {
                pushSwitch.classList.toggle('is-on', dmPushCache);
                pushSwitch.setAttribute('aria-checked', String(dmPushCache));
                const lbl = pushSwitch.querySelector('[data-switch-label]');
                if (lbl) lbl.textContent = dmPushCache ? msg('Açık', 'On') : msg('Kapalı', 'Off');
            }
        }

        apiGet('/api/dm/unread')
            .then(d => {
                if (d.dm_policy) dmPolicyCache = d.dm_policy;
                if (typeof d.dm_push === 'boolean') dmPushCache = d.dm_push;
                paint();
            })
            .catch(() => {});

        policyBtns.forEach(btn => {
            btn.addEventListener('click', async () => {
                const next = btn.dataset.dmPolicyChoice;
                if (!next || next === dmPolicyCache) return;
                const prev = dmPolicyCache;
                dmPolicyCache = next;
                paint();
                try {
                    const saved = await apiPost('/api/dm/settings', {dm_policy: next});
                    dmPolicyCache = saved.dm_policy || next;
                    paint();
                    if (statusEl) statusEl.textContent = msg('DM gizlilik ayarı kaydedildi.', 'DM privacy saved.');
                } catch (_) {
                    dmPolicyCache = prev;
                    paint();
                    if (statusEl) statusEl.textContent = msg('Kaydedilemedi. Lütfen tekrar dene.', 'Could not save. Please try again.');
                }
            });
        });

        pushSwitch?.addEventListener('click', async () => {
            if (!isAndroid()) return;
            const prev = dmPushCache;
            dmPushCache = !dmPushCache;
            paint();
            if (dmPushCache && window.MMLNativePush?.hasPermission && !window.MMLNativePush.hasPermission()) {
                window.MMLNativePush.requestPermission?.();
            }
            try {
                const saved = await apiPost('/api/dm/settings', {dm_push: dmPushCache});
                dmPushCache = Boolean(saved.dm_push);
                paint();
                if (statusEl) statusEl.textContent = msg('DM bildirim tercihi kaydedildi.', 'DM notification preference saved.');
            } catch (_) {
                dmPushCache = prev;
                paint();
            }
        });
    }

    /* ----------------------------------------------------------------------
       3. Messages Page (/messages & /messages/<username>)
       ---------------------------------------------------------------------- */
    function initMessagesPage() {
        stopPolling();
        const shell = document.querySelector('[data-dm-shell]');
        if (!shell || !isSignedIn()) return;
        if (shell.dataset.dmBound === '1') {
            if (currentPeer) startPolling();
            return;
        }
        shell.dataset.dmBound = '1';

        const threadListEl = shell.querySelector('[data-dm-thread-list]');
        const policyBadge = shell.querySelector('[data-dm-policy-badge]');
        const newBtn = document.querySelector('[data-dm-new-btn]');
        const newBox = shell.querySelector('[data-dm-new-box]');
        const newForm = shell.querySelector('[data-dm-new-form]');
        const quickFriends = shell.querySelector('[data-dm-quick-friends]');
        const emptyStage = shell.querySelector('[data-dm-empty-stage]');
        const chatView = shell.querySelector('[data-dm-chat-view]');
        const backBtn = shell.querySelector('[data-dm-back]');
        const peerLink = shell.querySelector('[data-dm-peer-link]');
        const peerAvatar = shell.querySelector('[data-dm-peer-avatar]');
        const peerName = shell.querySelector('[data-dm-peer-name]');
        const peerHandle = shell.querySelector('[data-dm-peer-handle]');
        const menuPop = shell.querySelector('[data-dm-menu]');
        const streamEl = shell.querySelector('[data-dm-stream]');
        const policyBanner = shell.querySelector('[data-dm-policy-banner]');
        const composerForm = shell.querySelector('[data-dm-composer]');
        const textarea = shell.querySelector('[data-dm-input]');
        const sendBtn = shell.querySelector('[data-dm-send-btn]');
        const errEl = shell.querySelector('[data-dm-error]');
        const emojiPop = shell.querySelector('[data-dm-emoji-popover]');
        const openFilmBtn = shell.querySelector('[data-dm-open-film]');
        const attachedWrap = shell.querySelector('[data-dm-attached-film]');
        const attachedPoster = shell.querySelector('[data-dm-attached-poster]');
        const attachedTitle = shell.querySelector('[data-dm-attached-title]');
        const attachedRemove = shell.querySelector('[data-dm-attached-remove]');

        const filmDialog = document.querySelector('[data-dm-film-dialog]');
        const filmSearchInput = filmDialog?.querySelector('[data-dm-film-search]');
        const filmResultsEl = filmDialog?.querySelector('[data-dm-film-results]');
        const reportDialog = document.querySelector('[data-dm-report-dialog]');
        const reportForm = reportDialog?.querySelector('[data-dm-report-form]');
        const reportIdInput = reportDialog?.querySelector('[data-dm-report-id]');

        wireDialogLightDismiss(filmDialog);
        wireDialogLightDismiss(reportDialog);

        currentPeer = (shell.dataset.initialPeer || '').trim().toLowerCase();
        attachedFilm = null;
        lastMsgIso = '';
        renderedMsgIds = new Set();

        function showError(text) {
            if (!errEl) return;
            errEl.textContent = text || '';
            errEl.hidden = !text;
        }

        function setAttachedFilm(film) {
            attachedFilm = film || null;
            if (!attachedWrap) return;
            if (!attachedFilm) {
                attachedWrap.hidden = true;
                return;
            }
            attachedTitle.textContent = attachedFilm.year
                ? `${attachedFilm.title} (${attachedFilm.year})`
                : attachedFilm.title;
            if (attachedFilm.poster_url) {
                attachedPoster.src = attachedFilm.poster_url;
                attachedPoster.hidden = false;
            } else {
                attachedPoster.hidden = true;
            }
            attachedWrap.hidden = false;
        }
        attachedRemove?.addEventListener('click', () => setAttachedFilm(null));

        function closePopover(el) {
            if (!el) return;
            if (hasNativePopover && el.matches?.(':popover-open')) {
                try { el.hidePopover(); } catch (_) {}
            } else {
                el.classList.remove('is-popover-fallback-open');
            }
        }

        // Quick emoji insertion at textarea cursor
        emojiPop?.addEventListener('click', event => {
            const btn = event.target.closest('[data-dm-emoji]');
            if (!btn || !textarea) return;
            const em = btn.dataset.dmEmoji || '';
            const start = textarea.selectionStart ?? textarea.value.length;
            const end = textarea.selectionEnd ?? textarea.value.length;
            textarea.value = textarea.value.slice(0, start) + em + textarea.value.slice(end);
            const pos = start + em.length;
            textarea.setSelectionRange?.(pos, pos);
            textarea.focus();
            closePopover(emojiPop);
        });

        // IME-safe Enter-to-submit (modern-web-guidance: ime-safe-enter-submit)
        textarea?.addEventListener('keydown', event => {
            if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                if (event.isComposing || event.keyCode === 229) return;
                composerForm?.requestSubmit();
            }
        });

        function renderFilmCard(item) {
            const card = document.createElement('div');
            card.className = 'dm-film-card';
            const link = document.createElement('a');
            link.className = 'dm-film-card-main';
            link.href = item.movie_href || `/catalog/movie/${item.movie_tmdb_id}`;
            if (item.movie_poster_url) {
                const img = document.createElement('img');
                img.className = 'dm-film-card-poster';
                img.src = item.movie_poster_url;
                img.width = 46;
                img.height = 69;
                img.loading = 'lazy';
                img.alt = '';
                link.append(img);
            } else {
                const ph = document.createElement('span');
                ph.className = 'dm-film-card-ph';
                ph.textContent = '🎬';
                link.append(ph);
            }
            const info = document.createElement('div');
            info.className = 'dm-film-card-info';
            const kicker = document.createElement('span');
            kicker.className = 'dm-film-card-kicker';
            kicker.textContent = msg('Film Önerisi', 'Film Recommendation');
            const title = document.createElement('strong');
            title.textContent = item.movie_title || `TMDB #${item.movie_tmdb_id}`;
            const year = document.createElement('small');
            year.textContent = item.movie_year ? String(item.movie_year) : '';
            info.append(kicker, title);
            if (item.movie_year) info.append(year);
            link.append(info);
            link.addEventListener('click', ev => {
                if (window.MovieListCinema?.softNavigate && ev.button === 0 && !ev.metaKey && !ev.ctrlKey) {
                    ev.preventDefault();
                    navigateSoft(link.href);
                }
            });
            card.append(link);

            const actionBtn = document.createElement('button');
            actionBtn.type = 'button';
            actionBtn.className = 'dm-film-card-add' + (item.movie_in_library ? ' is-saved' : '');
            actionBtn.textContent = item.movie_in_library
                ? msg('✓ Kütüphanende', '✓ In library')
                : msg('+ İzlemek istiyorum', '+ Want to watch');
            actionBtn.disabled = Boolean(item.movie_in_library);
            if (!item.movie_in_library) {
                actionBtn.addEventListener('click', async () => {
                    actionBtn.disabled = true;
                    try {
                        const fd = new FormData();
                        fd.set('csrf_token', csrf());
                        fd.set('movie_id', String(item.movie_tmdb_id));
                        fd.set('next', location.pathname);
                        const fetcher = window.MovieListHTTP?.fetch || window.fetch.bind(window);
                        const r = await fetcher('/add_from_catalog', {
                            method: 'POST',
                            body: fd,
                            headers: {'X-CSRF-Token': csrf(), 'Accept': 'application/json'}
                        });
                        if (r.ok) {
                            item.movie_in_library = true;
                            actionBtn.classList.add('is-saved');
                            actionBtn.textContent = msg('✓ Kütüphanene eklendi', '✓ Added to library');
                        } else {
                            actionBtn.disabled = false;
                        }
                    } catch (_) {
                        actionBtn.disabled = false;
                    }
                });
            }
            card.append(actionBtn);
            return card;
        }

        let openReactTray = null;
        function closeReactTray() {
            if (openReactTray) {
                openReactTray.remove();
                openReactTray = null;
            }
        }
        document.addEventListener('click', ev => {
            if (openReactTray && !openReactTray.contains(ev.target) && !ev.target.closest('.dm-msg-react-btn')) {
                closeReactTray();
            }
        });
        document.addEventListener('keydown', ev => {
            if (ev.key === 'Escape' && openReactTray) closeReactTray();
        });

        function paintReactionsRow(rowEl, reactions) {
            if (!rowEl) return;
            const list = Array.isArray(reactions) ? reactions : [];
            let host = rowEl.querySelector('.dm-reactions-row');
            if (!list.length) {
                host?.remove();
                return;
            }
            if (!host) {
                host = document.createElement('div');
                host.className = 'dm-reactions-row';
                rowEl.querySelector('.dm-bubble')?.append(host);
            }
            const msgId = rowEl.dataset.msgId;
            host.replaceChildren(...list.map(r => {
                const pill = document.createElement('button');
                pill.type = 'button';
                pill.className = 'dm-reaction-pill' + (r.mine ? ' is-mine' : '');
                pill.title = msg('Tepkiyi değiştir veya kaldır', 'Toggle reaction');
                pill.textContent = r.count > 1 ? `${r.emoji} ${r.count}` : r.emoji;
                pill.addEventListener('click', ev => {
                    ev.stopPropagation();
                    toggleReaction(msgId, r.emoji, rowEl);
                });
                return pill;
            }));
        }

        function flashHeart(bubbleEl, emoji = '❤️') {
            if (!bubbleEl) return;
            const burst = document.createElement('span');
            burst.className = 'dm-heart-burst';
            burst.setAttribute('aria-hidden', 'true');
            burst.textContent = emoji;
            bubbleEl.append(burst);
            setTimeout(() => burst.remove(), 620);
        }

        async function toggleReaction(msgId, emoji, rowEl) {
            if (!msgId) return;
            closeReactTray();
            const bubbleEl = rowEl?.querySelector('.dm-bubble');
            if (emoji) flashHeart(bubbleEl, emoji);
            try {
                const res = await apiPost('/api/dm/react', {message_id: msgId, emoji});
                if (res && Array.isArray(res.reactions)) {
                    paintReactionsRow(rowEl, res.reactions);
                }
            } catch (_) {}
        }

        function openReactionPicker(rowEl, msgId) {
            closeReactTray();
            const bubbleEl = rowEl?.querySelector('.dm-bubble');
            if (!bubbleEl) return;
            const tray = document.createElement('div');
            tray.className = 'dm-react-bar';
            tray.setAttribute('role', 'group');
            tray.setAttribute('aria-label', msg('Mesaja tepki ver', 'React to message'));
            const mineEmojis = new Set(
                [...rowEl.querySelectorAll('.dm-reaction-pill.is-mine')].map(el => el.textContent.trim().split(' ')[0])
            );
            for (const em of REACT_EMOJIS) {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'dm-react-opt' + (mineEmojis.has(em) ? ' is-selected' : '');
                b.textContent = em;
                b.setAttribute('aria-label', em);
                b.addEventListener('click', ev => {
                    ev.stopPropagation();
                    toggleReaction(msgId, em, rowEl);
                });
                tray.append(b);
            }
            bubbleEl.append(tray);
            openReactTray = tray;
        }

        function buildMessageNode(item) {
            const row = document.createElement('article');
            row.className = 'dm-msg ' + (item.is_mine ? 'is-mine' : 'is-peer');
            row.dataset.msgId = item.id;

            const bubble = document.createElement('div');
            bubble.className = 'dm-bubble';

            if (item.movie_tmdb_id) {
                bubble.append(renderFilmCard(item));
            }
            if (item.body) {
                const p = document.createElement('p');
                p.className = 'dm-bubble-text';
                p.textContent = item.body;
                bubble.append(p);
            }

            const foot = document.createElement('div');
            foot.className = 'dm-bubble-foot';
            const tm = document.createElement('time');
            tm.dateTime = item.created_at || '';
            tm.textContent = formatTime(item.created_at);
            foot.append(tm);

            if (item.id) {
                const reactBtn = document.createElement('button');
                reactBtn.type = 'button';
                reactBtn.className = 'dm-msg-react-btn';
                reactBtn.title = msg('Tepki bırak (çift tık: ❤️)', 'React (double-tap: ❤️)');
                reactBtn.setAttribute('aria-label', msg('Mesaja tepki bırak', 'React to message'));
                reactBtn.textContent = '☺';
                reactBtn.addEventListener('click', ev => {
                    ev.stopPropagation();
                    if (openReactTray && bubble.contains(openReactTray)) closeReactTray();
                    else openReactionPicker(row, item.id);
                });
                foot.append(reactBtn);
            }

            if (!item.is_mine && item.id) {
                const rep = document.createElement('button');
                rep.type = 'button';
                rep.className = 'dm-msg-report-btn';
                rep.title = msg('Mesajı şikayet et', 'Report message');
                rep.setAttribute('aria-label', msg('Mesajı şikayet et', 'Report message'));
                rep.textContent = '⚑';
                rep.addEventListener('click', () => {
                    if (reportIdInput) reportIdInput.value = item.id;
                    reportDialog?.showModal();
                });
                foot.append(rep);
            }
            bubble.append(foot);

            // Instagram-style double-click / double-tap ❤️ + long-press emoji reaction bar
            if (item.id) {
                bubble.addEventListener('dblclick', ev => {
                    if (ev.target.closest('a, button')) return;
                    ev.preventDefault();
                    window.getSelection?.()?.removeAllRanges?.();
                    toggleReaction(item.id, '❤️', row);
                });
                let holdTimer = 0;
                let lastTapAt = 0;
                let startX = 0;
                let startY = 0;
                let held = false;
                bubble.addEventListener('touchstart', ev => {
                    if (ev.target.closest('a, button') || ev.touches.length !== 1) return;
                    held = false;
                    startX = ev.touches[0].clientX;
                    startY = ev.touches[0].clientY;
                    clearTimeout(holdTimer);
                    holdTimer = setTimeout(() => {
                        held = true;
                        openReactionPicker(row, item.id);
                    }, 420);
                }, {passive: true});
                bubble.addEventListener('touchmove', ev => {
                    if (!holdTimer || !ev.touches.length) return;
                    if (Math.hypot(ev.touches[0].clientX - startX, ev.touches[0].clientY - startY) > 10) {
                        clearTimeout(holdTimer);
                        holdTimer = 0;
                    }
                }, {passive: true});
                bubble.addEventListener('touchend', ev => {
                    clearTimeout(holdTimer);
                    holdTimer = 0;
                    if (held || ev.target.closest('a, button')) return;
                    const now = Date.now();
                    if (now - lastTapAt < 300) {
                        lastTapAt = 0;
                        toggleReaction(item.id, '❤️', row);
                    } else {
                        lastTapAt = now;
                    }
                }, {passive: true});
            }

            row.append(bubble);
            if (Array.isArray(item.reactions) && item.reactions.length) {
                paintReactionsRow(row, item.reactions);
            }
            return row;
        }

        function scrollStreamToBottom() {
            if (!streamEl) return;
            streamEl.scrollTop = streamEl.scrollHeight;
        }

        async function loadThreads() {
            if (!threadListEl) return;
            try {
                const data = await apiGet('/api/dm/threads?limit=40');
                paintBadges(data.unread_count || 0);
                if (data.dm_policy) {
                    dmPolicyCache = data.dm_policy;
                    if (policyBadge) policyBadge.textContent = policyLabel(dmPolicyCache);
                }
                if (data.setup_required) {
                    const p = document.createElement('p');
                    p.className = 'dm-empty-note';
                    p.textContent = msg('DM sistemi için 019_direct_messages.sql veritabanı kurulumu bekleniyor.', 'Database migration 019_direct_messages.sql is pending.');
                    threadListEl.replaceChildren(p);
                    return;
                }
                const threads = Array.isArray(data.threads) ? data.threads : [];
                if (!threads.length) {
                    const p = document.createElement('p');
                    p.className = 'dm-empty-note';
                    p.textContent = msg('Henüz sohbetin yok. "Yeni mesaj" ile karşılıklı takipleştiğin bir arkadaşınla konuşmaya başla.', 'No conversations yet. Click New message to chat with a mutual friend.');
                    threadListEl.replaceChildren(p);
                    return;
                }
                threadListEl.replaceChildren(...threads.map(th => {
                    const peer = th.peer || {};
                    const uname = peer.username || '';
                    const a = document.createElement('button');
                    a.type = 'button';
                    a.className = 'dm-thread-item' + (uname === currentPeer ? ' is-active' : '') + (th.unread ? ' is-unread' : '');
                    a.dataset.peer = uname;

                    const img = document.createElement('img');
                    img.className = 'dm-thread-avatar';
                    img.src = `/static/avatars/${peer.avatar_id || 'cat-luna'}.svg`;
                    img.width = 40;
                    img.height = 40;
                    img.alt = '';

                    const copy = document.createElement('div');
                    copy.className = 'dm-thread-copy';
                    const top = document.createElement('div');
                    top.className = 'dm-thread-top';
                    const name = document.createElement('strong');
                    name.textContent = peer.display_name || (uname ? `@${uname}` : 'MyMovieList');
                    const tm = document.createElement('span');
                    tm.className = 'dm-thread-time';
                    tm.textContent = formatTime(th.last_message_at);
                    top.append(name, tm);

                    const ex = document.createElement('p');
                    ex.className = 'dm-thread-excerpt';
                    ex.textContent = (th.last_sender_is_me ? msg('Sen: ', 'You: ') : '') + (th.last_excerpt || (th.last_movie_tmdb_id ? '🎬' : ''));
                    copy.append(top, ex);

                    a.append(img, copy);
                    if (th.unread) {
                        const dot = document.createElement('span');
                        dot.className = 'dm-unread-dot';
                        dot.setAttribute('aria-hidden', 'true');
                        a.append(dot);
                    }
                    a.addEventListener('click', () => openPeer(uname, true));
                    return a;
                }));
            } catch (_) {
                const p = document.createElement('p');
                p.className = 'dm-empty-note';
                p.textContent = msg('Sohbet listesi şu an yüklenemedi.', 'Could not load conversations right now.');
                threadListEl.replaceChildren(p);
            }
        }

        async function loadQuickFriends() {
            if (!quickFriends) return;
            try {
                const data = await apiGet('/api/follows/mine?tab=following&limit=30');
                const mutuals = (data.rows || []).filter(r => r.follows_me && r.username);
                if (!mutuals.length) {
                    quickFriends.replaceChildren();
                    return;
                }
                const label = document.createElement('p');
                label.className = 'dm-quick-label';
                label.textContent = msg('Karşılıklı takipleştiklerin', 'Mutual friends');
                const chips = document.createElement('div');
                chips.className = 'dm-quick-chips';
                for (const m of mutuals.slice(0, 10)) {
                    const b = document.createElement('button');
                    b.type = 'button';
                    b.className = 'dm-quick-chip';
                    b.textContent = `@${m.username}`;
                    b.addEventListener('click', () => {
                        if (newBox) newBox.hidden = true;
                        openPeer(m.username, true);
                    });
                    chips.append(b);
                }
                quickFriends.replaceChildren(label, chips);
            } catch (_) {}
        }

        async function fetchMessages(incremental = false) {
            if (!currentPeer || !streamEl) return;
            const qs = new URLSearchParams({username: currentPeer, limit: '50'});
            if (incremental && lastMsgIso) qs.set('after', lastMsgIso);
            try {
                const data = await apiGet(`/api/dm/messages?${qs}`);
                paintBadges(data.unread_count || 0);
                const peer = data.peer || {};
                if (peerName) peerName.textContent = peer.display_name || `@${currentPeer}`;
                if (peerHandle) peerHandle.textContent = `@${peer.username || currentPeer}`;
                if (peerAvatar) peerAvatar.src = `/static/avatars/${peer.avatar_id || 'cat-luna'}.svg`;
                if (peerLink) peerLink.href = `/profiles/u/${peer.username || currentPeer}`;

                const canSend = Boolean(data.can_send);
                if (policyBanner) {
                    if (!canSend && data.reason) {
                        policyBanner.textContent = reasonCopy(data.reason);
                        policyBanner.hidden = false;
                    } else {
                        policyBanner.hidden = true;
                    }
                }
                if (composerForm) composerForm.hidden = !canSend;

                const msgs = Array.isArray(data.messages) ? data.messages : [];
                if (!incremental) {
                    renderedMsgIds = new Set();
                    lastMsgIso = '';
                    if (!msgs.length) {
                        const p = document.createElement('p');
                        p.className = 'dm-empty-note';
                        p.textContent = canSend
                            ? msg('Henüz mesaj yok. Merhaba de veya 🎬 ile bir film öner!', 'No messages yet. Say hello or recommend a film with 🎬!')
                            : msg('Bu sohbette henüz mesaj yok.', 'No messages in this conversation yet.');
                        streamEl.replaceChildren(p);
                    } else {
                        const nodes = [];
                        for (const item of msgs) {
                            renderedMsgIds.add(item.id);
                            if (item.created_at) lastMsgIso = item.created_at;
                            nodes.push(buildMessageNode(item));
                        }
                        streamEl.replaceChildren(...nodes);
                        scrollStreamToBottom();
                    }
                } else if (msgs.length) {
                    const wasNearBottom = (streamEl.scrollHeight - streamEl.scrollTop - streamEl.clientHeight) < 120;
                    streamEl.querySelector('.dm-empty-note')?.remove();
                    let added = 0;
                    for (const item of msgs) {
                        if (renderedMsgIds.has(item.id)) continue;
                        renderedMsgIds.add(item.id);
                        if (item.created_at) lastMsgIso = item.created_at;
                        streamEl.append(buildMessageNode(item));
                        added++;
                    }
                    if (added > 0) {
                        if (wasNearBottom) scrollStreamToBottom();
                        loadThreads();
                    }
                }
                if (data.reactions_map && typeof data.reactions_map === 'object') {
                    streamEl.querySelectorAll('.dm-msg[data-msg-id]').forEach(rowEl => {
                        const mid = rowEl.dataset.msgId;
                        paintReactionsRow(rowEl, data.reactions_map[mid] || []);
                    });
                }
            } catch (err) {
                if (!incremental) {
                    const p = document.createElement('p');
                    p.className = 'dm-empty-note';
                    p.textContent = reasonCopy(err.code);
                    streamEl.replaceChildren(p);
                    if (composerForm) composerForm.hidden = true;
                }
            }
        }

        function startPolling() {
            stopPolling();
            if (!currentPeer) return;
            pollTimer = setInterval(() => {
                if (!document.querySelector('[data-dm-shell]')) {
                    stopPolling();
                    return;
                }
                if (document.visibilityState === 'visible' && currentPeer) {
                    fetchMessages(true);
                }
            }, 4000);
        }

        async function openPeer(handle, pushUrl = false) {
            const clean = String(handle || '').trim().replace(/^@+/, '').toLowerCase();
            if (!clean) return;
            currentPeer = clean;
            lastMsgIso = '';
            renderedMsgIds = new Set();
            setAttachedFilm(null);
            showError('');
            shell.classList.add('has-active-peer');
            if (emptyStage) emptyStage.hidden = true;
            if (chatView) chatView.hidden = false;
            if (pushUrl && location.pathname !== `/messages/${clean}`) {
                history.pushState(null, '', `/messages/${clean}`);
            }
            threadListEl?.querySelectorAll('.dm-thread-item').forEach(el => {
                const on = el.dataset.peer === clean;
                el.classList.toggle('is-active', on);
                if (on) {
                    el.classList.remove('is-unread');
                    el.querySelector('.dm-unread-dot')?.remove();
                }
            });
            await fetchMessages(false);
            loadThreads();
            startPolling();
        }

        backBtn?.addEventListener('click', () => {
            stopPolling();
            currentPeer = '';
            shell.classList.remove('has-active-peer');
            if (chatView) chatView.hidden = true;
            if (emptyStage) emptyStage.hidden = false;
            if (location.pathname !== '/messages') history.pushState(null, '', '/messages');
            loadThreads();
        });

        newBtn?.addEventListener('click', () => {
            if (!newBox) return;
            newBox.hidden = !newBox.hidden;
            if (!newBox.hidden) {
                loadQuickFriends();
                newForm?.querySelector('input')?.focus();
            }
        });

        newForm?.addEventListener('submit', event => {
            event.preventDefault();
            const raw = (newForm.elements.username?.value || '').trim().replace(/^@+/, '').toLowerCase();
            if (!/^[a-z][a-z0-9_]{2,23}$/.test(raw)) {
                showError(msg('Geçerli bir @kullanıcı_adı gir.', 'Enter a valid @username.'));
                return;
            }
            newForm.reset();
            if (newBox) newBox.hidden = true;
            openPeer(raw, true);
        });

        composerForm?.addEventListener('submit', async event => {
            event.preventDefault();
            if (!currentPeer) return;
            const text = (textarea?.value || '').trim();
            if (!text && !attachedFilm) {
                showError(reasonCopy('empty_message'));
                return;
            }
            showError('');
            if (sendBtn) sendBtn.disabled = true;
            try {
                const payload = {username: currentPeer, body: text};
                if (attachedFilm) {
                    payload.movie_tmdb_id = attachedFilm.tmdb_id;
                    payload.movie_title = attachedFilm.title;
                    payload.movie_year = attachedFilm.year;
                    payload.movie_poster_path = attachedFilm.poster_path;
                }
                const res = await apiPost('/api/dm/send', payload);
                if (textarea) textarea.value = '';
                setAttachedFilm(null);
                if (res.message && !renderedMsgIds.has(res.message.id)) {
                    streamEl?.querySelector('.dm-empty-note')?.remove();
                    renderedMsgIds.add(res.message.id);
                    if (res.message.created_at) lastMsgIso = res.message.created_at;
                    streamEl?.append(buildMessageNode(res.message));
                    scrollStreamToBottom();
                }
                loadThreads();
            } catch (err) {
                showError(reasonCopy(err.code));
            } finally {
                if (sendBtn) sendBtn.disabled = false;
                textarea?.focus();
            }
        });

        // Chat menu actions (Hide thread / Block user)
        menuPop?.addEventListener('click', async event => {
            const btn = event.target.closest('[data-dm-action]');
            if (!btn || !currentPeer) return;
            const action = btn.dataset.dmAction;
            closePopover(menuPop);
            if (action === 'hide') {
                try {
                    const res = await apiPost('/api/dm/hide', {username: currentPeer});
                    paintBadges(res.unread_count || 0);
                    backBtn?.click();
                } catch (_) {}
            } else if (action === 'block') {
                try {
                    await apiPost('/api/blocks/set', {username: currentPeer, blocked: true});
                    backBtn?.click();
                } catch (_) {}
            }
        });

        // Film Picker Modal
        let filmSearchTimer = 0;
        async function runFilmSearch(q) {
            if (!filmResultsEl) return;
            try {
                const data = await apiGet(`/api/dm/film-search?q=${encodeURIComponent(q || '')}`);
                const items = Array.isArray(data.items) ? data.items : [];
                if (!items.length) {
                    const p = document.createElement('p');
                    p.className = 'dm-empty-note';
                    p.textContent = msg('Eşleşen film bulunamadı.', 'No matching films found.');
                    filmResultsEl.replaceChildren(p);
                    return;
                }
                filmResultsEl.replaceChildren(...items.map(f => {
                    const b = document.createElement('button');
                    b.type = 'button';
                    b.className = 'dm-film-pick-row';
                    if (f.poster_url) {
                        const img = document.createElement('img');
                        img.src = f.poster_url;
                        img.width = 34;
                        img.height = 51;
                        img.alt = '';
                        b.append(img);
                    } else {
                        const ph = document.createElement('span');
                        ph.className = 'dm-film-card-ph is-sm';
                        ph.textContent = '🎬';
                        b.append(ph);
                    }
                    const meta = document.createElement('div');
                    meta.className = 'dm-film-pick-meta';
                    const t = document.createElement('strong');
                    t.textContent = f.title;
                    const s = document.createElement('small');
                    s.textContent = [f.year || '', f.in_library ? msg('Kütüphanenden', 'From library') : 'TMDB'].filter(Boolean).join(' · ');
                    meta.append(t, s);
                    b.append(meta);
                    b.addEventListener('click', () => {
                        setAttachedFilm(f);
                        filmDialog?.close();
                        textarea?.focus();
                    });
                    return b;
                }));
            } catch (_) {
                const p = document.createElement('p');
                p.className = 'dm-empty-note';
                p.textContent = msg('Arama yapılamadı.', 'Search failed.');
                filmResultsEl.replaceChildren(p);
            }
        }

        openFilmBtn?.addEventListener('click', () => {
            filmDialog?.showModal();
            if (filmSearchInput) filmSearchInput.value = '';
            runFilmSearch('');
            setTimeout(() => filmSearchInput?.focus(), 40);
        });
        filmSearchInput?.addEventListener('input', () => {
            clearTimeout(filmSearchTimer);
            filmSearchTimer = setTimeout(() => runFilmSearch(filmSearchInput.value.trim()), 260);
        });

        // Message report form
        reportForm?.addEventListener('submit', async event => {
            event.preventDefault();
            const messageId = reportIdInput?.value || '';
            const reason = reportForm.elements.reason?.value || 'other';
            const details = (reportForm.elements.details?.value || '').trim();
            if (!messageId) return;
            try {
                await apiPost('/api/dm/report', {message_id: messageId, reason, details});
                reportForm.reset();
                reportDialog?.close();
                showError('');
                if (policyBanner && policyBanner.hidden) {
                    policyBanner.textContent = msg('Şikayetin kaydedildi. İncelemeye alındı.', 'Your report was submitted for review.');
                    policyBanner.hidden = false;
                    setTimeout(() => { if (policyBanner) policyBanner.hidden = true; }, 4000);
                }
            } catch (_) {}
        });

        loadThreads();
        if (currentPeer) openPeer(currentPeer, false);
    }

    function initPage() {
        initPublicProfileDmBtn();
        initSettingsDm();
        initMessagesPage();
    }

    window.addEventListener('mml-push-received', () => {
        refreshUnread();
    });

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            initPage();
            refreshUnread();
        }, {once: true});
    } else {
        initPage();
        refreshUnread();
    }

    window.MMLMessages = Object.freeze({
        initPage,
        refreshUnread,
        stopPolling
    });
})();
