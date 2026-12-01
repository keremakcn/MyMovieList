/* Native GET navigation keeps searches bookmarkable and stale results isolated. */
(() => {
    'use strict';
    function resetAll() {
        document.querySelectorAll('.social-search').forEach(form => {
            const button = form.querySelector('button[type="submit"]');
            const status = document.getElementById('social-search-status');
            if (button && form.dataset.origLabel) {
                button.disabled = false;
                button.textContent = form.dataset.origLabel;
            }
            delete form.dataset.submitting;
            form.removeAttribute('aria-busy');
            if (status) status.textContent = '';
        });
    }
    document.addEventListener('submit', event => {
        const form = event.target?.closest?.('.social-search');
        if (!form) return;
        if (form.dataset.submitting === '1') {
            event.preventDefault();
            return;
        }
        const button = form.querySelector('button[type="submit"]');
        const status = document.getElementById('social-search-status');
        form.dataset.submitting = '1';
        if (button) {
            if (!form.dataset.origLabel) form.dataset.origLabel = button.textContent;
            button.disabled = true;
            button.textContent = form.dataset.loading || button.textContent;
        }
        if (status) status.textContent = form.dataset.loading || '';
        form.setAttribute('aria-busy', 'true');
    });
    window.addEventListener('pageshow', resetAll);
    window.MovieListSocial = {init: resetAll};
})();
