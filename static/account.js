/* Account forms never put passwords or cloud tokens into browser storage. */
(() => {
    'use strict';
    const googleButtons = () => Array.from(document.querySelectorAll('[data-google-signin]'));
    {
        let timer;
        let busy = false;
        const setMessage = text => {
            const modalMsg = document.querySelector('#auth-modal-dialog[open] [data-auth-pane]:not([hidden]) [data-google-message]');
            const message = modalMsg || document.querySelector('[data-google-message]');
            if (message) message.textContent = text;
            else if (text && typeof window.showToast === 'function') window.showToast(text);
        };
        const setPending = value => {
            googleButtons().forEach(btn => { btn.dataset.pending = value ? '1' : '0'; });
        };
        const isPending = () => googleButtons().some(btn => btn.dataset.pending === '1');
        const primaryButton = () => document.querySelector('main [data-google-signin]') || googleButtons()[0];
        async function requestGoogle(action, method) {
            const response = await window.MovieListHTTP.fetch('/account/google/' + action, {
                method, cache: 'no-store', headers: {
                    'Accept': 'application/json',
                    'X-CSRF-Token': document.querySelector('meta[name="csrf-token"]').content,
                },
            });
            if (!response.ok) throw new Error();
            return response.json();
        }
        function schedule() {
            clearTimeout(timer);
            if (!document.hidden && isPending()) timer = setTimeout(check, 1500);
        }
        async function check() {
            if (busy) return;
            busy = true;
            const ref = primaryButton();
            try {
                const status = await requestGoogle('finish', 'GET');
                if (!status.pending) {
                    const done = await requestGoogle('finish', 'POST');
                    setPending(false);
                    location.replace(done?.next || '/account');
                }
            } catch {
                setPending(false);
                if (ref) setMessage(ref.dataset.failure);
            } finally {
                busy = false;
                schedule();
            }
        }
        document.addEventListener('click', async event => {
            const button = event.target.closest('[data-google-signin]');
            if (!button || button.disabled || busy) return;
            busy = true;
            googleButtons().forEach(btn => { btn.disabled = true; });
            try {
                const result = await requestGoogle('start', 'POST');
                setPending(true);
                setMessage(button.dataset.wait);
                if (result.url) location.assign(result.url);
            } catch {
                setPending(false);
                setMessage(button.dataset.failure);
            } finally {
                busy = false;
                googleButtons().forEach(btn => { btn.disabled = false; });
                schedule();
            }
        });
        const initialRef = primaryButton();
        if (initialRef && isPending()) setMessage(initialRef.dataset.wait);
        document.addEventListener('visibilitychange', schedule);
        window.addEventListener('pageshow', schedule);
        schedule();
    }
    const menu = document.querySelector('.account-menu');
    document.addEventListener('click', event => {
        if (menu?.open && !menu.contains(event.target)) menu.open = false;
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && menu?.open) {
            menu.open = false;
            menu.querySelector('summary')?.focus();
        }
    });
    window.addEventListener('pageshow', () => {
        document.querySelectorAll('.account-form[data-pending]').forEach(form => {
            const button = form.querySelector('button[type="submit"]');
            if (button) {
                button.disabled = false;
                const label = button.querySelector('[data-submit-label]') || button;
                if (form.dataset.buttonLabel) label.textContent = form.dataset.buttonLabel;
            }
            delete form.dataset.pending;
            form.removeAttribute('aria-busy');
        });
    });

    let activeEditorDirtyCheck = null;
    window.addEventListener('beforeunload', event => {
        if (!activeEditorDirtyCheck?.()) return;
        event.preventDefault();
        event.returnValue = '';
    });
    document.addEventListener('click', event => {
        if (!activeEditorDirtyCheck) return;
        const link = event.target.closest('a[href]');
        if (!link || event.defaultPrevented || event.button !== 0 ||
            event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
            link.target === '_blank') return;
        const editor = document.querySelector('[data-profile-editor], [data-showcase-editor]');
        if (!editor || !activeEditorDirtyCheck()) return;
        if (!window.confirm(editor.dataset.discard)) event.preventDefault();
        else editor.dataset.leaving = '1';
    });

    let resendTimer = null;
    function initPage() {
        document.querySelectorAll('[data-password-toggle]').forEach(button => {
            if (button.dataset.accBound) return;
            button.dataset.accBound = '1';
            button.addEventListener('click', () => {
                const input = document.getElementById(button.dataset.passwordToggle);
                if (!input) return;
                const visible = input.type === 'password';
                input.type = visible ? 'text' : 'password';
                button.setAttribute('aria-pressed', String(visible));
                button.textContent = visible ? button.dataset.hide : button.dataset.show;
            });
        });
        const code = document.querySelector('.auth-code');
        if (code && !code.dataset.accBound) {
            code.dataset.accBound = '1';
            code.addEventListener('input', () => { code.value = code.value.replace(/[\s-]/g, ''); });
        }
        document.querySelector('[data-auth-error]')?.focus();
        document.querySelectorAll('.account-form').forEach(form => {
            if (form.dataset.accBound) return;
            form.dataset.accBound = '1';
            const password = form.querySelector('[name="password"], [name="new_password"]');
            const confirmation = form.querySelector('[name="confirm_password"]');
            if (password && confirmation) {
                const validate = () => confirmation.setCustomValidity(
                    confirmation.value && confirmation.value !== password.value ? form.dataset.mismatch : ''
                );
                password.addEventListener('input', validate);
                confirmation.addEventListener('input', validate);
            }
            form.addEventListener('submit', event => {
                if (form.dataset.pending) { event.preventDefault(); return; }
                if (!form.checkValidity()) return;
                form.dataset.pending = '1';
                const button = form.querySelector('button[type="submit"]');
                if (button) {
                    const label = button.querySelector('[data-submit-label]') || button;
                    form.dataset.buttonLabel = label.textContent;
                    button.disabled = true;
                    label.textContent = form.dataset.loading;
                }
                form.setAttribute('aria-busy', 'true');
            });
        });
        const sharing = document.querySelector('[data-profile-sharing]');
        if (sharing && !sharing.dataset.accBound) {
            sharing.dataset.accBound = '1';
            const copy = sharing.querySelector('[data-copy-share]');
            copy?.addEventListener('click', async () => {
                const field = sharing.querySelector('[data-sharing-url]');
                try {
                    await navigator.clipboard.writeText(field.value);
                    copy.textContent = copy.dataset.copied;
                    setTimeout(() => { copy.textContent = copy.dataset.copy; }, 2000);
                } catch (_) { field.focus(); field.select(); }
            });
        }
        document.querySelectorAll('.avatar-option input').forEach(input => {
            if (input.dataset.accBound) return;
            input.dataset.accBound = '1';
            input.addEventListener('change', () => {
                const image = input.nextElementSibling;
                const preview = document.querySelector('[data-profile-preview]');
                if (preview && image) preview.src = image.src;
            });
        });
        const usernameInput = document.querySelector('[data-username-input]');
        if (usernameInput && !usernameInput.dataset.accBound) {
            usernameInput.dataset.accBound = '1';
            usernameInput.addEventListener('input', () => {
                const preview = document.querySelector('[data-username-preview]');
                if (preview) preview.textContent = usernameInput.value.trim().toLowerCase() || preview.dataset.placeholder || '';
            });
        }
        const bioInput = document.querySelector('[data-bio-input]');
        if (bioInput && !bioInput.dataset.accBound) {
            bioInput.dataset.accBound = '1';
            const syncBioCount = () => {
                const counter = document.querySelector('[data-bio-counter]');
                if (counter) counter.textContent = `${bioInput.value.length} / 160`;
            };
            bioInput.addEventListener('input', syncBioCount);
            syncBioCount();
        }
        const editor = document.querySelector('[data-profile-editor], [data-showcase-editor]');
        if (editor) {
            const snapshot = () => JSON.stringify([...new FormData(editor)].filter(([name]) => name !== 'csrf_token'));
            if (!editor.dataset.initialSnapshot) editor.dataset.initialSnapshot = snapshot();
            delete editor.dataset.leaving;
            activeEditorDirtyCheck = () => editor.isConnected && editor.dataset.leaving !== '1' && !editor.dataset.pending && snapshot() !== editor.dataset.initialSnapshot;
        } else {
            activeEditorDirtyCheck = null;
        }
        clearInterval(resendTimer);
        const resend = document.querySelector('[data-resend]');
        if (resend) {
            const until = Date.now() + Number(resend.dataset.seconds) * 1000;
            const tick = () => {
                if (!resend.isConnected) { clearInterval(resendTimer); return; }
                const seconds = Math.max(0, Math.ceil((until - Date.now()) / 1000));
                resend.disabled = seconds > 0;
                resend.textContent = seconds ? resend.dataset.countdown.replace('{seconds}', seconds) : resend.dataset.ready;
                if (!seconds) clearInterval(resendTimer);
            };
            resendTimer = setInterval(tick, 1000);
            tick();
        }
    }
    initPage();
    window.MovieListAccount = {init: initPage};

    /* Web-Style Auth Modal (<dialog id="auth-modal-dialog">) — must bind even when signed out */
    {
        const getModal = () => document.getElementById('auth-modal-dialog');

        function setModalPane(dlg, flow) {
            const target = flow === 'signup' ? 'signup' : flow === 'recover' ? 'recover' : 'signin';
            dlg.querySelectorAll('[data-auth-pane]').forEach(pane => {
                const active = pane.dataset.authPane === target;
                pane.hidden = !active;
                const err = pane.querySelector('[data-auth-modal-error]');
                if (err) { err.hidden = true; err.textContent = ''; }
            });
            const activePane = dlg.querySelector(`[data-auth-pane="${target}"]`);
            const heading = activePane?.querySelector('.auth-modal-title');
            if (heading) {
                dlg.querySelectorAll('.auth-modal-title[id]').forEach(h => { if (h !== heading) h.removeAttribute('id'); });
                heading.id = 'auth-modal-title';
            }
            const firstInput = activePane?.querySelector('input[type="email"], input:not([type="hidden"])');
            if (firstInput) setTimeout(() => firstInput.focus({preventScroll: true}), 30);
        }

        function bindModalOnce(dlg) {
            if (!dlg || dlg.dataset.authModalBound === '1') return;
            dlg.dataset.authModalBound = '1';

            // Safari fallback for <dialog closedby="any">
            if (!('closedBy' in HTMLDialogElement.prototype)) {
                const isOutside = ev => {
                    const r = dlg.getBoundingClientRect();
                    return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
                };
                let downOut = false;
                dlg.addEventListener('pointerdown', ev => { downOut = ev.target === dlg && isOutside(ev); });
                dlg.addEventListener('pointerup', ev => { if (downOut && ev.target === dlg && isOutside(ev)) dlg.close(); });
            }

            dlg.addEventListener('click', ev => {
                if (ev.target.closest('[data-auth-modal-close]')) {
                    dlg.close();
                    return;
                }
                const sw = ev.target.closest('[data-auth-modal-switch]');
                if (sw) {
                    ev.preventDefault();
                    setModalPane(dlg, sw.dataset.authModalSwitch);
                }
            });

            dlg.addEventListener('submit', async ev => {
                const form = ev.target.closest('[data-auth-modal-form]');
                if (!form) return;
                ev.preventDefault();
                const errEl = form.querySelector('[data-auth-modal-error]');
                if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
                const submitBtn = form.querySelector('button[type="submit"]');
                const labelEl = submitBtn?.querySelector('[data-submit-label]') || submitBtn;
                const origLabel = labelEl ? labelEl.textContent : '';
                if (submitBtn) submitBtn.disabled = true;
                if (labelEl && form.dataset.loading) labelEl.textContent = form.dataset.loading;
                try {
                    const fd = new FormData(form);
                    const csrf = document.querySelector('meta[name="csrf-token"]')?.content || fd.get('csrf_token') || '';
                    if (csrf) fd.set('csrf_token', csrf);
                    const fetcher = window.MovieListHTTP?.fetch || window.fetch.bind(window);
                    const res = await fetcher(form.action, {
                        method: 'POST',
                        body: fd,
                        headers: {'Accept': 'application/json', 'X-Auth-Modal': '1'},
                    });
                    const data = await res.json().catch(() => ({}));
                    if (res.ok && data.ok) {
                        dlg.close();
                        location.assign(data.next || '/account');
                        return;
                    }
                    if (errEl) {
                        const tt = m => (window.MovieListI18n ? window.MovieListI18n.t(m) : m);
                        errEl.textContent = data.error || tt('Could not complete request. Check your details.');
                        errEl.hidden = false;
                    }
                } catch (_) {
                    if (errEl) {
                        const tt = m => (window.MovieListI18n ? window.MovieListI18n.t(m) : m);
                        errEl.textContent = tt('Connection error. Please try again.');
                        errEl.hidden = false;
                    }
                } finally {
                    if (submitBtn?.isConnected) {
                        submitBtn.disabled = false;
                        if (labelEl) labelEl.textContent = origLabel;
                    }
                }
            });
        }

        function openAuthModal(flow = 'signin') {
            const dlg = getModal();
            if (!dlg) return false;
            bindModalOnce(dlg);
            setModalPane(dlg, flow);
            if (!dlg.open) dlg.showModal();
            return true;
        }

        window.MyMovieListAuthModal = {open: openAuthModal};

        document.addEventListener('click', ev => {
            const closeGuestBanner = ev.target.closest('[data-dismiss-guest-cloud]');
            if (closeGuestBanner) {
                const banner = closeGuestBanner.closest('[data-guest-cloud-banner]');
                if (banner) banner.remove();
                try { sessionStorage.setItem('mml_guest_cloud_dismissed', '1'); } catch (_) {}
                return;
            }
            const trigger = ev.target.closest('[data-open-auth-modal]');
            if (!trigger) return;
            if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
            const dlg = getModal();
            if (!dlg) return;
            ev.preventDefault();
            ev.stopPropagation();
            openAuthModal(trigger.dataset.openAuthModal || 'signin');
        }, true);

        try {
            if (sessionStorage.getItem('mml_guest_cloud_dismissed') === '1') {
                document.querySelector('[data-guest-cloud-banner]')?.remove();
            }
        } catch (_) {}
    }

    // Status checks are local. The backend owns synchronization and retry limits.
    // Anonymous browsing requires no polling or hosted requests.
    if (!menu && !document.querySelector('.profile-form')) return;
    let pending = false;
    let lastSyncSnap = null;
    let lastAutoRefreshAt = 0;
    const isEditingField = () => {
        if (activeEditorDirtyCheck?.()) return true;
        if (document.querySelector('dialog[open]')) return true;
        const el = document.activeElement;
        return Boolean(el && el.matches?.('input, textarea, select, [contenteditable="true"]'));
    };
    const isSyncRefreshPage = () => {
        const p = location.pathname;
        if (p === '/' || p === '/stats' || p === '/home' || p === '/recommendations') return true;
        if (p === '/account') {
            const flow = new URLSearchParams(location.search).get('flow');
            return !flow || flow === 'profile';
        }
        return false;
    };
    let timer;
    function scheduleNext(fast) {
        clearTimeout(timer);
        if (!document.hidden) timer = setTimeout(update, fast ? 2200 : 15000);
    }
    async function update() {
        if (pending || document.hidden) return;
        pending = true;
        let wantFast = false;
        try {
            const response = await window.MovieListHTTP.fetch('/api/account/status', {headers: {'Accept':'application/json'}, cache:'no-store'});
            if (!response.ok) return;
            const status = await response.json();
            const libCount = Number(status.library_count ?? 0);
            const metaPending = Number(status.metadata_pending ?? 0);
            const showcaseCount = Number(status.showcase_count ?? 0);
            wantFast = status.state === 'syncing' || metaPending > 0;
            document.querySelectorAll('[data-cloud-label]').forEach(label => {
                label.textContent = status.label;
                label.dataset.state = status.state;
            });
            document.querySelectorAll('[data-cloud-pending]').forEach(label => label.textContent = status.pending);
            document.querySelectorAll('[data-cloud-conflicts]').forEach(label => label.textContent = status.conflicts);
            document.querySelectorAll('[data-cloud-message]').forEach(label => label.textContent = status.message);
            const notice = document.querySelector('[data-profile-sync-notice]');
            if (notice) notice.hidden = !['offline', 'waiting', 'attention'].includes(status.state);
            const conflictLink = document.querySelector('[data-conflicts-link]');
            if (conflictLink) conflictLink.hidden = !status.conflicts;
            const name = document.querySelector('[data-account-name]');
            if (name) name.textContent = status.profile.display_name || name.dataset.accountEmpty;
            document.querySelectorAll('[data-account-avatar]').forEach(avatar => {
                avatar.src = '/static/avatars/' + status.profile.avatar_id + '.svg';
            });
            const profileName = document.querySelector('[data-profile-name]');
            if (profileName) profileName.textContent = status.profile.display_name || profileName.dataset.profileEmpty;
            const profileAvatar = document.querySelector('[data-profile-avatar]');
            if (profileAvatar) profileAvatar.src = '/static/avatars/' + status.profile.avatar_id + '.svg';
            const profileBio = document.querySelector('[data-profile-bio]');
            if (profileBio) {
                const nextBio = (status.profile.bio || '').trim();
                profileBio.textContent = nextBio || profileBio.dataset.profileBioEmpty || '';
                profileBio.classList.toggle('has-custom-bio', Boolean(nextBio));
            }
            if (status.username) {
                const handle = status.username;
                document.querySelectorAll('[data-profile-username]').forEach(label => {
                    label.hidden = !handle.username;
                    label.textContent = handle.username ? '@' + handle.username : '';
                });
                const fixed = document.querySelector('#chosen-username');
                if (fixed) fixed.hidden = !handle.username;
                const address = document.querySelector('[data-profile-address]');
                if (address) {
                    address.hidden = !handle.url;
                    address.textContent = handle.url || '';
                }
                const unconfirmed = document.querySelector('[data-username-unconfirmed]');
                if (unconfirmed) unconfirmed.hidden = Boolean(handle.username);
                const setup = document.querySelector('[data-username-setup]');
                if (setup) {
                    setup.hidden = Boolean(handle.username);
                    const form = setup.querySelector('form');
                    form.querySelector('button[type="submit"]').disabled =
                        Boolean(handle.username) || !handle.ready || !handle.checked || Boolean(handle.error) || Boolean(form.dataset.pending);
                }
            }
            const sharing = document.querySelector('[data-profile-sharing]');
            if (sharing && status.sharing) {
                const value = status.sharing;
                sharing.querySelector('[data-sharing-label]').textContent = value.label;
                sharing.querySelector('[data-sharing-paused]').hidden = status.enabled;
                const badge = document.querySelector('[data-sharing-badge-text]');
                if (badge) badge.textContent = value.badge;
                sharing.querySelector('[data-sharing-link]').hidden = !value.is_public || value.pending === 'unpublish';
                sharing.querySelector('[data-sharing-url]').value = value.url || '';
                sharing.querySelector('[data-sharing-preview]').href = value.visitor_path || '#';
                sharing.querySelector('[data-sharing-publish]').hidden = value.is_public || Boolean(value.pending);
                sharing.querySelector('[data-sharing-publish-button]').disabled = !value.ready || !value.checked || Boolean(value.error) || !status.enabled;
                sharing.querySelector('[data-sharing-revoke]').hidden = !value.is_public && value.pending !== 'publish';
            }
            const prev = lastSyncSnap;
            lastSyncSnap = {
                owner: status.owner || '',
                libCount,
                metaPending,
                showcaseCount,
                state: status.state,
            };
            const dataChanged = Boolean(
                prev
                && prev.owner === lastSyncSnap.owner
                && (
                    prev.libCount !== libCount
                    || prev.showcaseCount !== showcaseCount
                    || (prev.state === 'syncing' && status.state === 'current')
                    || (prev.metaPending > 0 && metaPending < prev.metaPending && location.pathname !== '/')
                )
            );
            const pageLooksEmpty = (
                (location.pathname === '/' && libCount > 0 && document.querySelectorAll('#library-results .movie-card').length === 0)
                || (location.pathname === '/stats' && libCount > 0 && Boolean(document.querySelector('.stats-empty')))
                || (location.pathname === '/account' && showcaseCount > 0 && Boolean(document.querySelector('[data-profile-shelf="showcase"] .profile-shelf-empty')))
            );
            if (dataChanged || pageLooksEmpty) {
                window.MovieListCinema?.invalidateCaches?.();
                const now = Date.now();
                if (isSyncRefreshPage() && !isEditingField() && (now - lastAutoRefreshAt) >= 1800) {
                    lastAutoRefreshAt = now;
                    window.MovieListCinema?.refreshCurrent?.({preserveScroll: true});
                }
            }
        } catch (_) { /* Keep the rendered local state when the connection fails. */ }
        finally {
            pending = false;
            scheduleNext(wantFast);
        }
    }
    function start() {
        clearTimeout(timer);
        update();
    }

    start();
    window.addEventListener('pageshow', start);
    window.addEventListener('pagehide', () => clearTimeout(timer));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) update(); });
})();
