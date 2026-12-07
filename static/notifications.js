(() => {
    const uiLang = () => (document.documentElement.lang || 'en').toLowerCase().slice(0, 2);
    const msg = (trStr, enStr, vals) => (window.MovieListI18n ? window.MovieListI18n.t(enStr, vals) : (uiLang() === 'tr' ? trStr : enStr));
    const csrf = () => document.querySelector('meta[name="csrf-token"]')?.content || '';
    const isSignedIn = () => document.body?.dataset?.signedIn === '1';
    const isAndroid = () => document.documentElement?.dataset?.androidApp === '1';
    const visibleLevel = level => (!isAndroid() && level === 'push' ? 'in_app' : (level || 'in_app'));
    const hasNativePopover = Object.hasOwn(HTMLElement.prototype, 'popover');

    const SVG_NS = 'http://www.w3.org/2000/svg';
    function makeIcon(kind, size = 15) {
        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('width', String(size));
        svg.setAttribute('height', String(size));
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '1.75');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');
        const paths = kind === 'push'
            ? ['M6 2.5h12a2.5 2.5 0 0 1 2.5 2.5v14a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 19V5A2.5 2.5 0 0 1 6 2.5z', 'M11 18h2']
            : kind === 'off'
                ? ['M13.73 21a2 2 0 0 1-3.46 0', 'M18.63 13A17.89 17.89 0 0 1 18 8', 'M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14', 'M18 8a6 6 0 0 0-9.33-5', 'm2 2 20 20']
                : ['M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9', 'M13.73 21a2 2 0 0 1-3.46 0'];
        for (const d of paths) {
            const p = document.createElementNS(SVG_NS, 'path');
            p.setAttribute('d', d);
            svg.append(p);
        }
        return svg;
    }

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

    function formatRelativeTime(iso) {
        if (!iso) return '';
        const ms = Date.now() - Date.parse(iso);
        if (!Number.isFinite(ms) || ms < 0) return '';
        const mins = Math.floor(ms / 60000);
        if (mins < 1) return msg('Az önce', 'Just now');
        if (mins < 60) return msg('{n} dk', '{n}m', {n: mins});
        const hrs = Math.floor(mins / 60);
        if (hrs < 24) return msg('{n} sa', '{n}h', {n: hrs});
        const days = Math.floor(hrs / 24);
        if (days < 30) return msg('{n} g', '{n}d', {n: days});
        return new Date(iso).toLocaleDateString(uiLang(), {day: 'numeric', month: 'short'});
    }

    function bellLevelLabel(level) {
        const eff = visibleLevel(level);
        if (eff === 'push') return msg('Telefon', 'Phone');
        if (eff === 'off') return msg('Sessiz', 'Off');
        return msg('Uygulama içi', 'In-app');
    }

    function closePopover(el) {
        if (!el) return;
        if (hasNativePopover && el.matches?.(':popover-open')) {
            try { el.hidePopover(); } catch (_) {}
        } else {
            el.classList.remove('is-popover-fallback-open');
        }
    }

    function wirePopoverFallback(trigger, panel) {
        if (!trigger || !panel || hasNativePopover || trigger.dataset.popFallbackBound === '1') return;
        trigger.dataset.popFallbackBound = '1';
        trigger.addEventListener('click', event => {
            event.preventDefault();
            const opening = !panel.classList.contains('is-popover-fallback-open');
            panel.classList.toggle('is-popover-fallback-open', opening);
            if (opening) panel.dispatchEvent(new Event('mml-popover-open'));
        });
        document.addEventListener('click', event => {
            if (!panel.classList.contains('is-popover-fallback-open')) return;
            if (!panel.contains(event.target) && !trigger.contains(event.target)) {
                panel.classList.remove('is-popover-fallback-open');
            }
        });
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && panel.classList.contains('is-popover-fallback-open')) {
                panel.classList.remove('is-popover-fallback-open');
            }
        });
    }

    function requestAndroidPushIfNeeded() {
        const bridge = window.MMLNativePush;
        if (!bridge) return;
        try {
            if (typeof bridge.hasPermission === 'function' && !bridge.hasPermission()) {
                bridge.requestPermission?.();
            }
            syncPushToken();
        } catch (_) {}
    }

    let lastRegisteredToken = '';
    async function syncPushToken(explicitToken) {
        if (!isAndroid() || !isSignedIn()) return;
        const bridge = window.MMLNativePush;
        let token = typeof explicitToken === 'string' ? explicitToken.trim() : '';
        if (!token && bridge && typeof bridge.getToken === 'function') {
            try { token = String(bridge.getToken() || '').trim(); } catch (_) {}
        }
        if (!token || token.length < 20 || token === lastRegisteredToken) return;
        try {
            await apiPost('/api/push/register', {
                token,
                platform: 'android',
                locale: uiLang()
            });
            lastRegisteredToken = token;
        } catch (_) {}
    }

    /* ----------------------------------------------------------------------
       1. Topbar Notification Center (Zero polling — loads unread once on boot
          and full list on popover open or native push arrival)
       ---------------------------------------------------------------------- */
    let currentUnread = 0;
    let cachedPrefs = {
        reply_push: true,
        reply_in_app: true,
        thread_reply_in_app: true,
        thread_reply_push: true,
        like_in_app: true,
        like_push: true,
        follow_in_app: true,
        follow_push: true,
        dm_push: true,
        dm_reaction_push: true
    };

    function updateUnreadBadge(count) {
        currentUnread = Math.max(0, Number(count) || 0);
        const badge = document.querySelector('[data-notif-badge]');
        if (!badge) return;
        if (currentUnread > 0) {
            badge.textContent = currentUnread > 99 ? '99+' : String(currentUnread);
            badge.hidden = false;
        } else {
            badge.textContent = '0';
            badge.hidden = true;
        }
        const markAllBtn = document.querySelector('[data-notif-mark-all]');
        if (markAllBtn) markAllBtn.hidden = currentUnread <= 0;
    }

    async function refreshUnread() {
        if (!isSignedIn()) {
            updateUnreadBadge(0);
            return;
        }
        try {
            const data = await apiGet('/api/notifications/unread');
            updateUnreadBadge(data.unread_count || 0);
        } catch (_) {}
    }

    function notifActionText(item) {
        const kind = item.kind;
        if (kind === 'reply') return msg('gönderine yanıt verdi', 'replied to your post');
        if (kind === 'thread_reply') return msg('katıldığın sohbete yanıt verdi', 'replied in a thread you joined');
        if (kind === 'like') return msg('gönderini beğendi ❤️', 'liked your post ❤️');
        if (kind === 'dm_reaction') return msg('mesajına tepki bıraktı', 'reacted to your message');
        if (kind === 'review') return msg('yeni bir film yorumu yazdı', 'wrote a new film review');
        if (kind === 'follow') return msg('seni takip etmeye başladı', 'started following you');
        return msg('yeni bir paylaşım yaptı', 'shared a new post');
    }

    function renderNotificationItems(listEl, data) {
        if (!listEl) return;
        updateUnreadBadge(data.unread_count || 0);
        if (data.prefs) {
            cachedPrefs = {...cachedPrefs, ...data.prefs};
            const quickCheck = document.querySelector('[data-notif-quick-reply-push]');
            if (quickCheck) quickCheck.checked = Boolean(cachedPrefs.reply_push);
        }
        if (data.setup_required) {
            const p = document.createElement('p');
            p.className = 'notif-empty';
            p.textContent = msg('Bildirim sistemi veritabanı kurulumu bekliyor.', 'Notification system setup is pending.');
            listEl.replaceChildren(p);
            return;
        }
        const items = Array.isArray(data.items) ? data.items : [];
        if (!items.length) {
            const p = document.createElement('p');
            p.className = 'notif-empty';
            p.textContent = msg('Henüz bildirimin yok. Takip ettiğin kişilerin bildirim zilini açabilirsin.', 'No notifications yet. Enable the bell on people you follow.');
            listEl.replaceChildren(p);
            return;
        }
        const pop = document.querySelector('[data-notif-popover]');
        listEl.replaceChildren(...items.map(item => {
            const actor = item.actor || {};
            const row = document.createElement('a');
            row.className = 'notif-item' + (item.read ? '' : ' is-unread');
            row.href = item.route || '/feed';

            const img = document.createElement('img');
            img.className = 'notif-item-avatar';
            img.src = `/static/avatars/${actor.avatar_id || 'cat-luna'}.svg`;
            img.width = 34;
            img.height = 34;
            img.alt = '';

            const copy = document.createElement('div');
            copy.className = 'notif-item-copy';

            const line = document.createElement('p');
            line.className = 'notif-item-line';
            const strong = document.createElement('strong');
            strong.textContent = actor.display_name || (actor.username ? `@${actor.username}` : 'MyMovieList');
            const actionSpan = document.createElement('span');
            actionSpan.textContent = ` ${notifActionText(item)}`;
            line.append(strong, actionSpan);
            copy.append(line);

            if (item.excerpt) {
                const ex = document.createElement('p');
                ex.className = 'notif-item-excerpt';
                ex.textContent = `“${item.excerpt}”`;
                copy.append(ex);
            }

            const meta = document.createElement('div');
            meta.className = 'notif-item-meta';
            const tm = document.createElement('span');
            tm.textContent = formatRelativeTime(item.created_at);
            meta.append(tm);
            if (item.send_push && isAndroid()) {
                const tag = document.createElement('span');
                tag.className = 'notif-push-chip';
                tag.textContent = msg('Telefon', 'Push');
                meta.append(tag);
            }
            copy.append(meta);

            row.append(img, copy);
            if (!item.read) {
                const dot = document.createElement('span');
                dot.className = 'notif-unread-dot';
                dot.setAttribute('aria-hidden', 'true');
                row.append(dot);
            }

            row.addEventListener('click', event => {
                closePopover(pop);
                if (!item.read && item.id) {
                    item.read = true;
                    row.classList.remove('is-unread');
                    updateUnreadBadge(Math.max(0, currentUnread - 1));
                    apiPost('/api/notifications/read', {ids: [item.id]}).catch(() => {});
                }
                if (window.MovieListCinema?.softNavigate && event.button === 0 && !event.metaKey && !event.ctrlKey) {
                    event.preventDefault();
                    window.MovieListCinema.softNavigate(row.href);
                }
            });
            return row;
        }));
    }

    async function loadNotificationPopover() {
        const listEl = document.querySelector('[data-notif-list]');
        if (!listEl || !isSignedIn()) return;
        try {
            const data = await apiGet('/api/notifications?limit=30');
            renderNotificationItems(listEl, data);
        } catch (_) {
            const p = document.createElement('p');
            p.className = 'notif-empty';
            p.textContent = msg('Bildirimler şu an yüklenemedi.', 'Could not load notifications right now.');
            listEl.replaceChildren(p);
        }
    }

    function bindTopbarNotifications() {
        const bellBtn = document.querySelector('[data-notif-bell]');
        const pop = document.querySelector('[data-notif-popover]');
        if (!bellBtn || !pop || bellBtn.dataset.notifBound === '1') return;
        bellBtn.dataset.notifBound = '1';

        wirePopoverFallback(bellBtn, pop);
        if (hasNativePopover) {
            pop.addEventListener('toggle', event => {
                if (event.newState === 'open') loadNotificationPopover();
            });
        } else {
            pop.addEventListener('mml-popover-open', loadNotificationPopover);
        }

        const markAllBtn = pop.querySelector('[data-notif-mark-all]');
        markAllBtn?.addEventListener('click', async () => {
            markAllBtn.disabled = true;
            try {
                const res = await apiPost('/api/notifications/read', {});
                updateUnreadBadge(res.unread_count || 0);
                pop.querySelectorAll('.notif-item.is-unread').forEach(el => {
                    el.classList.remove('is-unread');
                    el.querySelector('.notif-unread-dot')?.remove();
                });
            } catch (_) {} finally {
                markAllBtn.disabled = false;
            }
        });

        const quickReplyCheck = pop.querySelector('[data-notif-quick-reply-push]');
        quickReplyCheck?.addEventListener('change', async () => {
            const want = Boolean(quickReplyCheck.checked);
            if (want) requestAndroidPushIfNeeded();
            cachedPrefs.reply_push = want;
            try {
                await apiPost('/api/notifications/prefs', cachedPrefs);
            } catch (_) {
                quickReplyCheck.checked = !want;
                cachedPrefs.reply_push = !want;
            }
        });

        pop.querySelector('[data-notif-follows-link]')?.addEventListener('click', () => closePopover(pop));
        pop.querySelector('[data-notif-settings-link]')?.addEventListener('click', () => closePopover(pop));
    }

    const fmtCount = n => {
        const num = Math.max(0, Number(n) || 0);
        try { return new Intl.NumberFormat(uiLang()).format(num); }
        catch (_) { return String(num); }
    };

    /* ----------------------------------------------------------------------
       2. Public Profile Follow + Per-User 3-Level Bell
       ---------------------------------------------------------------------- */
    function initPublicProfileFollow() {
        const bar = document.querySelector('[data-profile-follow]');
        const followRow = document.querySelector('[data-public-follow-row]');
        const countsEl = document.querySelector('[data-follow-counts]');
        const username = bar?.dataset?.username || document.querySelector('.profile-handle')?.textContent?.replace(/^@/, '')?.trim() || '';
        if (!username || (!bar && !followRow && !countsEl)) return;
        const guardEl = bar || followRow || countsEl;
        if (guardEl.dataset.followBound === '1') return;
        guardEl.dataset.followBound = '1';

        const toggleBtn = bar?.querySelector('[data-follow-toggle]');
        const labelEl = bar?.querySelector('[data-follow-label]');
        const bellWrap = bar?.querySelector('[data-follow-bell-wrap]');
        const bellBtn = bar?.querySelector('[data-follow-bell-btn]');
        const bellIco = bar?.querySelector('[data-follow-bell-ico]');
        const bellText = bar?.querySelector('[data-follow-bell-text]');
        const bellPop = bar?.querySelector('[data-follow-bell-popover]');

        if (bellBtn && bellPop) wirePopoverFallback(bellBtn, bellPop);

        const state = {
            following: false,
            notify_level: 'in_app',
            follower_count: 0,
            following_count: 0,
            can_follow: false,
            blocked: false
        };

        function paint() {
            const fNum = Math.max(0, Number(state.follower_count) || 0);
            const ingNum = Math.max(0, Number(state.following_count) || 0);
            const fCntEl = document.querySelector('[data-follow-followers-count]');
            const fLblEl = document.querySelector('[data-follow-followers-label]');
            const ingCntEl = document.querySelector('[data-follow-following-count]');
            const ingLblEl = document.querySelector('[data-follow-following-label]');
            if (fCntEl) fCntEl.textContent = fmtCount(fNum);
            const fWord = fNum === 1 ? msg('takipçi', 'follower') : msg('takipçi', 'followers');
            const ingWord = msg('takip', 'following');
            if (fLblEl) fLblEl.textContent = fWord;
            if (ingCntEl) ingCntEl.textContent = fmtCount(ingNum);
            if (ingLblEl) ingLblEl.textContent = ingWord;
            if (countsEl) {
                countsEl.textContent = `${fmtCount(fNum)} ${fWord} · ${fmtCount(ingNum)} ${ingWord}`;
                countsEl.hidden = false;
            }
            if (!bar || !toggleBtn) return;
            if (state.blocked) {
                bar.hidden = true;
                return;
            }
            bar.hidden = false;
            toggleBtn.disabled = false;
            toggleBtn.classList.toggle('is-following', state.following);
            toggleBtn.setAttribute('aria-pressed', String(state.following));
            if (labelEl) {
                labelEl.textContent = state.following
                    ? msg('Takip ediliyor', 'Following')
                    : msg('Takip et', 'Follow');
            }
            if (bellWrap) bellWrap.hidden = !state.following;
            const shownLevel = visibleLevel(state.notify_level);
            if (bellBtn) {
                bellBtn.dataset.level = shownLevel;
                if (bellIco) bellIco.replaceChildren(makeIcon(shownLevel, 15));
                if (bellText) bellText.textContent = bellLevelLabel(shownLevel);
            }
            if (bellPop) {
                bellPop.querySelectorAll('[data-bell-choice]').forEach(opt => {
                    const active = opt.dataset.bellChoice === shownLevel;
                    opt.classList.toggle('is-active', active);
                    opt.setAttribute('aria-pressed', String(active));
                });
            }
        }

        apiGet(`/api/follows/status?username=${encodeURIComponent(username)}`)
            .then(data => {
                if (data.setup_required) return;
                Object.assign(state, data);
                paint();
            })
            .catch(() => {});

        toggleBtn?.addEventListener('click', async () => {
            if (!isSignedIn()) {
                const target = '/account?flow=signin';
                if (window.MovieListCinema?.softNavigate) window.MovieListCinema.softNavigate(target);
                else location.assign(target);
                return;
            }
            toggleBtn.disabled = true;
            const nextFollowing = !state.following;
            try {
                const res = await apiPost('/api/follows/set', {
                    username,
                    following: nextFollowing,
                    notify_level: nextFollowing ? (state.notify_level || 'in_app') : undefined
                });
                Object.assign(state, res);
                clearOwnFollowCache();
                paint();
            } catch (_) {
                toggleBtn.disabled = false;
            }
        });

        bellPop?.querySelectorAll('[data-bell-choice]').forEach(opt => {
            opt.addEventListener('click', async () => {
                const level = opt.dataset.bellChoice;
                if (!level) return;
                if (level === 'push') requestAndroidPushIfNeeded();
                closePopover(bellPop);
                try {
                    const res = await apiPost('/api/follows/set', {
                        username,
                        following: true,
                        notify_level: level
                    });
                    Object.assign(state, res);
                    paint();
                } catch (_) {}
            });
        });
    }

    /* ----------------------------------------------------------------------
       3. Own Profile Followers / Following Tab + Instagram Hero Counters
       ---------------------------------------------------------------------- */
    const OWN_FOLLOW_CACHE_PREFIX = 'mml-own-follows:';
    let ownFollowCache = null;

    function ownFollowCacheKey() {
        const handle = document.querySelector('[data-profile-username]')?.textContent?.trim()?.toLowerCase() || '';
        return handle ? OWN_FOLLOW_CACHE_PREFIX + handle : '';
    }

    function readOwnFollowCache() {
        const key = ownFollowCacheKey();
        if (ownFollowCache && (!key || ownFollowCache.key === key)) return ownFollowCache;
        if (!key) return null;
        try {
            const raw = sessionStorage.getItem(key);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && Number.isFinite(parsed.followers) && Number.isFinite(parsed.following)) {
                    ownFollowCache = {key, followers: parsed.followers, following: parsed.following};
                    return ownFollowCache;
                }
            }
        } catch (_) {}
        return null;
    }

    function writeOwnFollowCache(followers, following) {
        const key = ownFollowCacheKey();
        ownFollowCache = {key, followers, following};
        if (key) {
            try { sessionStorage.setItem(key, JSON.stringify({followers, following})); } catch (_) {}
        }
    }

    function clearOwnFollowCache() {
        const key = ownFollowCache?.key || ownFollowCacheKey();
        ownFollowCache = null;
        if (key) {
            try { sessionStorage.removeItem(key); } catch (_) {}
        }
    }

    function updateOwnProfileFollowBadges(followerCount, followingCount, {persist = true} = {}) {
        const fNum = Math.max(0, Number(followerCount) || 0);
        const ingNum = Math.max(0, Number(followingCount) || 0);
        if (persist) writeOwnFollowCache(fNum, ingNum);

        const fCnt = document.querySelector('[data-own-follower-count]');
        const fLbl = document.querySelector('[data-own-follower-label]');
        const ingCnt = document.querySelector('[data-own-following-count]');
        const ingLbl = document.querySelector('[data-own-following-label]');
        if (fCnt) fCnt.textContent = fmtCount(fNum);
        if (fLbl) fLbl.textContent = fNum === 1 ? msg('takipçi', 'follower') : msg('takipçi', 'followers');
        if (ingCnt) ingCnt.textContent = fmtCount(ingNum);
        if (ingLbl) ingLbl.textContent = msg('takip', 'following');

        const tabCnt = document.querySelector('[data-own-follow-tab-count]');
        if (tabCnt) {
            tabCnt.textContent = String(ingNum + fNum);
            tabCnt.hidden = (ingNum + fNum) === 0;
        }
        const fTab = document.querySelector('[data-follows-count-followers]');
        const ingTab = document.querySelector('[data-follows-count-following]');
        if (fTab) fTab.textContent = fmtCount(fNum);
        if (ingTab) ingTab.textContent = fmtCount(ingNum);
    }

    function initOwnProfileFollows() {
        const heroRow = document.querySelector('[data-own-follow-row]');
        const section = document.querySelector('[data-profile-follows]');
        if (!heroRow && !section) return;

        // Paint cached counts immediately at 0ms so SPA revisits never flicker back to 0
        const cached = readOwnFollowCache();
        if (cached) {
            updateOwnProfileFollowBadges(cached.followers, cached.following, {persist: false});
        }

        if (!section) {
            if (heroRow && heroRow.dataset.ownFollowsFetched !== '1') {
                heroRow.dataset.ownFollowsFetched = '1';
                apiGet('/api/follows/mine?tab=following&limit=1')
                    .then(data => {
                        if (data.setup_required) return;
                        updateOwnProfileFollowBadges(data.follower_count || 0, data.following_count || 0);
                    })
                    .catch(() => {});
            }
            return;
        }

        if (section.dataset.followsBound === '1') return;
        section.dataset.followsBound = '1';

        const tabs = [...section.querySelectorAll('[data-follows-tab]')];
        const panels = [...section.querySelectorAll('[data-follows-panel]')];
        let activeTab = section.dataset.initialTab === 'followers' ? 'followers' : 'following';
        const fHeroLink = document.querySelector('[data-own-follower-pill]');
        const ingHeroLink = document.querySelector('[data-own-following-pill]');

        function syncHeroActive() {
            fHeroLink?.classList.toggle('is-active', activeTab === 'followers');
            ingHeroLink?.classList.toggle('is-active', activeTab === 'following');
        }

        function selectTab(nextTab, {focusTab = false, syncUrl = false} = {}) {
            activeTab = nextTab === 'followers' ? 'followers' : 'following';
            syncHeroActive();
            tabs.forEach(tab => {
                const selected = tab.dataset.followsTab === activeTab;
                tab.setAttribute('aria-selected', String(selected));
                tab.tabIndex = selected ? 0 : -1;
                if (selected) {
                    tab.scrollIntoView?.({block: 'nearest', inline: 'nearest', container: 'nearest'});
                    if (focusTab) tab.focus();
                }
            });
            panels.forEach(panel => {
                panel.hidden = panel.dataset.followsPanel !== activeTab;
            });
            if (syncUrl && location.pathname === '/account') {
                const u = new URL(location.href);
                u.searchParams.set('view', 'follows');
                u.searchParams.set('tab', activeTab);
                history.replaceState(history.state, '', u.pathname + u.search);
            }
            loadTab(activeTab);
        }

        if (fHeroLink && fHeroLink.dataset.heroTabBound !== '1') {
            fHeroLink.dataset.heroTabBound = '1';
            fHeroLink.addEventListener('click', event => {
                if (!document.querySelector('[data-profile-follows]')) return;
                event.preventDefault();
                selectTab('followers', {syncUrl: true});
            });
        }
        if (ingHeroLink && ingHeroLink.dataset.heroTabBound !== '1') {
            ingHeroLink.dataset.heroTabBound = '1';
            ingHeroLink.addEventListener('click', event => {
                if (!document.querySelector('[data-profile-follows]')) return;
                event.preventDefault();
                selectTab('following', {syncUrl: true});
            });
        }

        tabs.forEach((tab, idx) => {
            tab.addEventListener('click', () => selectTab(tab.dataset.followsTab, {syncUrl: true}));
            tab.addEventListener('keydown', event => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                event.preventDefault();
                const nextIdx = event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                        ? tabs.length - 1
                        : (idx + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
                selectTab(tabs[nextIdx].dataset.followsTab, {focusTab: true, syncUrl: true});
            });
        });

        function renderRows(tabName, rows, setupRequired = false) {
            const host = section.querySelector(`[data-follows-list="${tabName}"]`);
            if (!host) return;
            if (setupRequired) {
                const p = document.createElement('p');
                p.className = 'follows-empty-hint';
                p.textContent = msg('Takip sistemi veritabanı kurulumu bekliyor.', 'Follow system database setup is pending.');
                host.replaceChildren(p);
                return;
            }
            if (!rows.length) {
                const box = document.createElement('div');
                box.className = 'follows-empty-card';
                const p = document.createElement('p');
                p.textContent = tabName === 'following'
                    ? msg('Henüz kimseyi takip etmiyorsun. Sosyal sekmesinden sinemaseverleri keşfedip takip edebilirsin.', 'You are not following anyone yet. Explore Social to find film lovers to follow.')
                    : msg('Henüz takipçin yok. Vitrinini herkese açık yapıp Akış’ta paylaştıkça takipçilerin burada görünür.', 'No followers yet. Share your showcase and post in the Feed to connect with film lovers.');
                const link = document.createElement('a');
                link.className = 'secondary-button';
                link.href = '/social';
                link.textContent = msg('Sosyal’ı keşfet', 'Explore Social');
                box.append(p, link);
                host.replaceChildren(box);
                return;
            }
            const grid = document.createElement('div');
            grid.className = 'follows-person-list';
            for (const person of rows) {
                const card = document.createElement('article');
                card.className = 'follow-person-card';

                const main = document.createElement(person.is_public ? 'a' : 'div');
                main.className = 'follow-person-main';
                if (person.is_public && person.username) {
                    main.href = `/profiles/u/${person.username}`;
                }

                const img = document.createElement('img');
                img.className = 'follow-person-avatar';
                img.src = `/static/avatars/${person.avatar_id || 'cat-luna'}.svg`;
                img.width = 44;
                img.height = 44;
                img.alt = '';

                const meta = document.createElement('div');
                meta.className = 'follow-person-meta';
                const nameRow = document.createElement('div');
                nameRow.className = 'follow-person-name-row';
                const strong = document.createElement('strong');
                strong.textContent = person.display_name || person.username;
                nameRow.append(strong);
                if (person.country_code && window.MMLCountryFlags?.flagHtml) {
                    const flagWrap = document.createElement('span');
                    flagWrap.innerHTML = window.MMLCountryFlags.flagHtml(person.country_code, 'sm');
                    if (flagWrap.firstElementChild) nameRow.append(flagWrap.firstElementChild);
                }
                const handle = document.createElement('span');
                handle.className = 'follow-person-handle';
                handle.textContent = `@${person.username}`;
                meta.append(nameRow, handle);
                main.append(img, meta);

                const controls = document.createElement('div');
                controls.className = 'follow-person-controls';

                if (tabName === 'following') {
                    // Inline 3-level notification bell segmented control right inside own profile!
                    const bellGroup = document.createElement('div');
                    bellGroup.className = 'inline-bell-group';
                    bellGroup.setAttribute('role', 'group');
                    bellGroup.setAttribute('aria-label', msg('{user} bildirim seviyesi', 'Notifications for {user}', {user: person.username}));

                    const levels = isAndroid()
                        ? [
                            {id: 'off', label: msg('Bildirim yok', 'Off')},
                            {id: 'in_app', label: msg('Uygulama içi', 'In-app')},
                            {id: 'push', label: msg('Telefon bildirimi', 'Phone')}
                        ]
                        : [
                            {id: 'off', label: msg('Bildirim yok', 'Off')},
                            {id: 'in_app', label: msg('Uygulama içi', 'In-app')}
                        ];
                    let currentLevel = visibleLevel(person.notify_level || 'in_app');
                    const levelBtns = levels.map(lv => {
                        const b = document.createElement('button');
                        b.type = 'button';
                        b.className = 'inline-bell-btn' + (currentLevel === lv.id ? ' is-active' : '');
                        b.dataset.level = lv.id;
                        b.title = lv.label;
                        b.setAttribute('aria-label', lv.label);
                        b.setAttribute('aria-pressed', String(currentLevel === lv.id));
                        b.append(makeIcon(lv.id, 14));
                        const sp = document.createElement('span');
                        sp.textContent = lv.id === 'push' ? msg('Telefon', 'Phone') : lv.id === 'off' ? msg('Yok', 'Off') : msg('İçi', 'App');
                        b.append(sp);
                        b.addEventListener('click', async () => {
                            if (lv.id === 'push') requestAndroidPushIfNeeded();
                            const prev = currentLevel;
                            currentLevel = lv.id;
                            levelBtns.forEach(btn => {
                                const on = btn.dataset.level === currentLevel;
                                btn.classList.toggle('is-active', on);
                                btn.setAttribute('aria-pressed', String(on));
                            });
                            try {
                                await apiPost('/api/follows/set', {
                                    username: person.username,
                                    following: true,
                                    notify_level: currentLevel
                                });
                            } catch (_) {
                                currentLevel = prev;
                                levelBtns.forEach(btn => {
                                    const on = btn.dataset.level === currentLevel;
                                    btn.classList.toggle('is-active', on);
                                    btn.setAttribute('aria-pressed', String(on));
                                });
                            }
                        });
                        return b;
                    });
                    bellGroup.append(...levelBtns);

                    const unfollowBtn = document.createElement('button');
                    unfollowBtn.type = 'button';
                    unfollowBtn.className = 'follow-action-btn is-muted';
                    unfollowBtn.textContent = msg('Çık', 'Unfollow');
                    unfollowBtn.addEventListener('click', async () => {
                        unfollowBtn.disabled = true;
                        try {
                            await apiPost('/api/follows/set', {username: person.username, following: false});
                            card.remove();
                            loadTab('following');
                        } catch (_) {
                            unfollowBtn.disabled = false;
                        }
                    });
                    controls.append(bellGroup, unfollowBtn);
                } else {
                    let iFollow = Boolean(person.i_follow);
                    const fbBtn = document.createElement('button');
                    fbBtn.type = 'button';
                    const syncBtn = () => {
                        fbBtn.className = 'follow-action-btn' + (iFollow ? ' is-following' : '');
                        fbBtn.textContent = iFollow ? msg('Takip ediliyor', 'Following') : msg('Geri takip et', 'Follow back');
                        fbBtn.setAttribute('aria-pressed', String(iFollow));
                    };
                    syncBtn();
                    fbBtn.addEventListener('click', async () => {
                        fbBtn.disabled = true;
                        try {
                            await apiPost('/api/follows/set', {
                                username: person.username,
                                following: !iFollow,
                                notify_level: !iFollow ? 'in_app' : undefined
                            });
                            iFollow = !iFollow;
                            syncBtn();
                            apiGet('/api/follows/mine?tab=followers&limit=1')
                                .then(d => updateOwnProfileFollowBadges(d.follower_count || 0, d.following_count || 0))
                                .catch(() => {});
                        } catch (_) {} finally {
                            fbBtn.disabled = false;
                        }
                    });
                    controls.append(fbBtn);
                }

                card.append(main, controls);
                grid.append(card);
            }
            host.replaceChildren(grid);
        }

        async function loadTab(tabName) {
            try {
                const data = await apiGet(`/api/follows/mine?tab=${tabName}&limit=60`);
                updateOwnProfileFollowBadges(data.follower_count || 0, data.following_count || 0);
                renderRows(tabName, data.rows || [], Boolean(data.setup_required));
            } catch (_) {
                const host = section.querySelector(`[data-follows-list="${tabName}"]`);
                if (host) {
                    const p = document.createElement('p');
                    p.className = 'follows-empty-hint';
                    p.textContent = msg('Liste şu an yüklenemedi.', 'Could not load list right now.');
                    host.replaceChildren(p);
                }
            }
        }

        loadTab(activeTab);
    }

    /* ----------------------------------------------------------------------
       4. Settings Page Notification Preferences + Android Permission Control
       ---------------------------------------------------------------------- */
    function initSettingsNotifications() {
        const card = document.querySelector('[data-notif-settings]');
        if (!card || !isSignedIn() || card.dataset.notifSettingsBound === '1') return;
        card.dataset.notifSettingsBound = '1';

        const switches = [...card.querySelectorAll('[data-notif-pref]')];
        const statusEl = card.querySelector('[data-notif-pref-status]');
        const androidRow = card.querySelector('[data-android-push-row]');
        const androidStatus = card.querySelector('[data-android-push-status]');
        const androidBtn = card.querySelector('[data-android-push-enable]');

        function paintSwitches() {
            switches.forEach(btn => {
                const key = btn.dataset.notifPref;
                const on = Boolean(cachedPrefs[key]);
                btn.classList.toggle('is-on', on);
                btn.setAttribute('aria-checked', String(on));
                const lbl = btn.querySelector('[data-switch-label]');
                if (lbl) lbl.textContent = on ? msg('Açık', 'On') : msg('Kapalı', 'Off');
            });
        }

        function refreshAndroidStatus() {
            const bridge = window.MMLNativePush;
            if (!androidRow || !bridge) return;
            androidRow.hidden = false;
            const granted = Boolean(bridge.hasPermission?.());
            const hasToken = Boolean(bridge.getToken?.());
            if (androidStatus) {
                androidStatus.textContent = granted
                    ? (hasToken
                        ? msg('Telefon bildirimleri aktif ✓', 'Phone push notifications active ✓')
                        : msg('Bildirim izni açık · FCM kurulumu tamamlandığında anlık bildirimler aktif olacak.', 'Permission granted · Instant push activates once FCM is configured.'))
                    : msg('Telefon bildirimleri için Android bildirim izni kapalı.', 'Android notification permission is currently off.');
            }
            if (androidBtn) androidBtn.hidden = granted;
        }

        refreshAndroidStatus();
        androidBtn?.addEventListener('click', () => {
            requestAndroidPushIfNeeded();
            setTimeout(refreshAndroidStatus, 800);
        });

        apiGet('/api/notifications?limit=1')
            .then(data => {
                if (data.prefs) {
                    cachedPrefs = {...cachedPrefs, ...data.prefs};
                    paintSwitches();
                }
            })
            .catch(() => {});

        switches.forEach(btn => {
            btn.addEventListener('click', async () => {
                const key = btn.dataset.notifPref;
                const nextVal = !cachedPrefs[key];
                if (key.endsWith('_push') && nextVal) requestAndroidPushIfNeeded();
                cachedPrefs[key] = nextVal;
                paintSwitches();
                const quickCheck = document.querySelector('[data-notif-quick-reply-push]');
                if (quickCheck && key === 'reply_push') quickCheck.checked = nextVal;
                try {
                    const saved = await apiPost('/api/notifications/prefs', {[key]: nextVal});
                    cachedPrefs = {...cachedPrefs, ...saved};
                    paintSwitches();
                    if (statusEl) statusEl.textContent = msg('Bildirim tercihleri kaydedildi.', 'Notification preferences saved.');
                } catch (_) {
                    cachedPrefs[key] = !nextVal;
                    paintSwitches();
                    if (statusEl) statusEl.textContent = msg('Kaydedilemedi. Lütfen tekrar dene.', 'Could not save. Please try again.');
                }
            });
        });
    }

    function initPage() {
        bindTopbarNotifications();
        initPublicProfileFollow();
        initOwnProfileFollows();
        initSettingsNotifications();
    }

    // Listen to Android native events (token refresh, permission granted, incoming push)
    window.addEventListener('mml-push-token', event => {
        if (event.detail?.token) syncPushToken(event.detail.token);
    });
    window.addEventListener('mml-push-received', () => {
        refreshUnread();
    });

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            initPage();
            refreshUnread();
            syncPushToken();
        }, {once: true});
    } else {
        initPage();
        refreshUnread();
        syncPushToken();
    }

    window.MMLNotifications = Object.freeze({
        initPage,
        refreshUnread,
        syncPushToken
    });
})();
