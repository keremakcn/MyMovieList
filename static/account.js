/* Account forms never put passwords or cloud tokens into browser storage. */
(() => {
    'use strict';
    const googleButtons = () => Array.from(document.querySelectorAll('[data-google-signin]'));
    {
        let timer;
        let busy = false;
        const setMessage = text => {
            const message = document.querySelector('[data-google-message]');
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
    // Status checks are local. The backend owns synchronization and retry limits.
    // Anonymous browsing requires no polling or hosted requests.
    if (!menu && !document.querySelector('.profile-form')) return;
    let pending = false;
    async function update() {
        if (pending || document.hidden) return;
        pending = true;
        try {
            const response = await window.MovieListHTTP.fetch('/api/account/status', {headers: {'Accept':'application/json'}, cache:'no-store'});
            if (!response.ok) return;
            const status = await response.json();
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
            const avatar = document.querySelector('[data-account-avatar]');
            if (avatar) avatar.src = '/static/avatars/' + status.profile.avatar_id + '.svg';
            const profileName = document.querySelector('[data-profile-name]');
            if (profileName) profileName.textContent = status.profile.display_name || profileName.dataset.profileEmpty;
            const profileAvatar = document.querySelector('[data-profile-avatar]');
            if (profileAvatar) profileAvatar.src = '/static/avatars/' + status.profile.avatar_id + '.svg';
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
        } catch (_) { /* Keep the rendered local state when the connection fails. */ }
        finally { pending = false; }
    }
    let timer;
    function start() {
        clearInterval(timer);
        update();
        timer = setInterval(update, 15000);
    }
    start();
    window.addEventListener('pageshow', start);
    window.addEventListener('pagehide', () => clearInterval(timer));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) update(); });
})();
