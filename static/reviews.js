/* Community movie reviews, replies, likes, Social Feed, reports & blocks (Desktop & Android). */
(() => {
    'use strict';

    const lang = (document.documentElement.lang || 'en').toLowerCase().startsWith('tr') ? 'tr' : 'en';
    const STR = lang === 'tr' ? {
        eyebrow: 'TOPLULUK DÜŞÜNCELERİ',
        title: 'Topluluk Yorumları',
        loading: 'Yorumlar yükleniyor…',
        preparing: 'Topluluk yorumları yakında aktif olacak.',
        empty: 'Henüz yorum yok. Bu film hakkında ilk düşünceni sen paylaş.',
        writeTitle: 'Bu film hakkında ne düşünüyorsun?',
        editTitle: 'Yorumunu düzenle',
        alreadyReviewed: 'Bu film için yorumun yayında.',
        publicNotice: 'Herkese açık görünür · Kütüphanendeki özel notundan ayrıdır',
        ratingOpt: 'Puanın (isteğe bağlı)',
        clearRating: 'Temizle',
        placeholder: 'Filmden sende kalanlar, oyunculuklar, atmosfer…',
        markSpoiler: 'Spoiler içerir',
        shareToFeed: 'Sosyal akışta da paylaş',
        sharedBadge: 'Akışta',
        acceptUgcLong: 'Topluluk kurallarını (nefret söylemi, tehdit ve spam yasaktır) okudum, kabul ediyorum.',
        acceptUgcShort: 'Topluluk kurallarını kabul ediyorum.',
        terms: 'Kullanım Şartları',
        publish: 'Yorumu paylaş',
        save: 'Değişiklikleri kaydet',
        cancel: 'Vazgeç',
        edit: 'Düzenle',
        deleteReview: 'Yorumu sil',
        reply: 'Yanıtla',
        replyPlaceholder: 'Kısa bir yanıt yaz…',
        send: 'Gönder',
        deleteReply: 'Yanıtı sil',
        spoilerCurtain: 'Spoiler içerir — Görmek için tıkla',
        hideSpoiler: 'Spoilerı gizle',
        more: 'Diğer işlemler',
        report: 'Şikayet et',
        block: '{user} kullanıcısını engelle',
        signInP: 'Yorum yapmak, beğenmek veya yanıt yazmak için hesabına giriş yap.',
        signInBtn: 'Hesap / Giriş yap →',
        needUsername: 'Yorum yazabilmek için önce Profil sayfasından kullanıcı adını seç.',
        chooseUserBtn: 'Profilime git →',
        signInReply: 'Yanıt yazmak için giriş yap →',
        reportTitle: 'İçeriği şikayet et',
        reportP: '{user} kullanıcısının paylaşımı için sebep seç. 3 farklı kullanıcı işaretsiz spoiler bildirirse otomatik gizlenir; nefret/spam bildirimlerinde içerik moderasyona alınır.',
        r_unmarked_spoiler: 'İşaretsiz spoiler içeriyor',
        r_hate_speech: 'Nefret söylemi veya tehdit',
        r_profanity: 'Ağır hakaret veya taciz',
        r_spam: 'Spam veya reklam bağlantısı',
        r_other: 'Diğer kural ihlali',
        detailsOpt: 'Ek açıklama (isteğe bağlı)',
        detailsPh: 'Kısaca belirtebilirsin…',
        submitReport: 'Şikayeti gönder',
        loadMore: 'Daha fazla göster',
        feedEmpty: 'Akış henüz sakin.',
        feedEmptyP: 'Akışta paylaşılan sinema gönderileri burada görünür. Yukarıdan bir film seçip ilk paylaşımını yapabilirsin.',
        feedNoMatch: 'Bu aramayla eşleşen paylaşım bulunamadı.',
        feedComposeTitle: 'Ne izledin? Akışta paylaş',
        feedComposeNotice: 'Film seç · Yalnızca Akış’ta görünür, film detay yorumlarından ayrıdır',
        feedPickFilmPh: 'Film ara ve seç (ör. Interstellar, Dağ II)…',
        feedRecentPicks: 'Kütüphanenden hızlı seç',
        feedPickRequired: 'Paylaşmadan önce bir film seç.',
        feedChangeFilm: 'Değiştir',
        feedPostPh: 'Bu film hakkında ne düşünüyorsun? Bir sahne, bir his, kısa bir yorum…',
        feedPostBtn: 'Akışta paylaş',
        feedPostedToast: 'Akışta paylaşıldı!',
        feedSignInCta: 'Az önce ne izledin? Giriş yap, filmini seç ve düşünceni akışta paylaş.',
        feedSearching: 'Filmler aranıyor…',
        feedNoFilm: 'Eşleşen film bulunamadı.',
        nextPage: 'Sonraki →',
        loadingBlocked: 'Yükleniyor…',
        noBlocked: 'Engellediğin bir kullanıcı yok.',
        unblock: 'Engeli kaldır',
        tPublished: 'Yorumun yayınlandı.',
        tDeleted: 'Yorumun silindi.',
        tReplyPublished: 'Yanıtın gönderildi.',
        tReplyDeleted: 'Yanıt silindi.',
        tReported: 'Şikayetin alındı ve bu içerik ekranından gizlendi.',
        tAutoSpoiler: 'Bildirimin alındı — bu içerik otomatik olarak spoiler işaretlendi.',
        tBlocked: '{user} engellendi.',
        tUnblocked: '{user} engeli kaldırıldı.',
        err: {
            empty_review: 'Paylaşmadan önce en az 2 karakter yaz.',
            too_long: 'Metin karakter sınırını aşıyor.',
            links_not_allowed: 'Topluluk yorumlarında dış bağlantılara izin verilmiyor.',
            spam_not_allowed: 'Lütfen tekrarlayan karakter spam’inden kaçın.',
            moderation_blocked: 'Bu metin topluluk kurallarımıza (nefret söylemi, tehdit veya ağır hakaret) aykırı.',
            ugc_consent_required: 'İlk paylaşım için topluluk kurallarını onaylamalısın.',
            choose_username: 'Önce Profil sayfasından kullanıcı adını seç.',
            comment_banned: 'Bu hesabın topluluk yorum yetkisi geçici olarak kısıtlandı.',
            review_removed: 'Bu yorum moderasyon tarafından kaldırıldı.',
            daily_review_limit: 'Bugünlük yeni yorum sınırına ulaştın.',
            daily_feed_limit: 'Sosyal akışta günde en fazla 5 farklı film paylaşabilirsin.',
            daily_same_film_feed: 'Bu filmi bugün akışta zaten paylaştın. Farklı bir film seçebilir veya yarın tekrar paylaşabilirsin.',
            daily_reply_limit: 'Bugünlük yanıt sınırına ulaştın.',
            temporarily_limited: 'Çok hızlı işlem yaptın, biraz bekleyip tekrar dene.',
            blocked_user: 'Engelleme nedeniyle bu yoruma yanıt yazılamıyor.',
            cannot_report_own: 'Kendi yorumunu şikayet edemezsin.',
            cannot_block_self: 'Kendini engelleyemezsin.',
            forbidden: 'Bu işlem için yetkin yok.',
            sign_in_required: 'Devam etmek için giriş yap.',
            setup_required: 'Topluluk yorumları yakında aktif olacak.',
            cloud_unavailable: 'Buluta şu an ulaşılamıyor. Daha sonra tekrar dene.',
            generic: 'İşlem tamamlanamadı. Biraz sonra tekrar dene.'
        }
    } : {
        eyebrow: 'COMMUNITY THOUGHTS',
        title: 'Community Reviews',
        loading: 'Loading reviews…',
        preparing: 'Community reviews are being prepared.',
        empty: 'No reviews yet. Be the first to share what you thought of this film.',
        writeTitle: 'What did you think of this film?',
        editTitle: 'Edit your review',
        alreadyReviewed: 'Your review for this film is live.',
        publicNotice: 'Public · Completely separate from your private library note',
        ratingOpt: 'Your rating (optional)',
        clearRating: 'Clear',
        placeholder: 'Share what stayed with you — performances, direction, mood…',
        markSpoiler: 'Contains spoilers',
        shareToFeed: 'Also share to Social feed',
        sharedBadge: 'In feed',
        acceptUgcLong: 'I agree to the Community Guidelines (no hate speech, threats, or spam).',
        acceptUgcShort: 'I accept the Community Guidelines.',
        terms: 'Terms of Use',
        publish: 'Post review',
        save: 'Save changes',
        cancel: 'Cancel',
        edit: 'Edit',
        deleteReview: 'Delete review',
        reply: 'Reply',
        replyPlaceholder: 'Write a short reply…',
        send: 'Send',
        deleteReply: 'Delete reply',
        spoilerCurtain: 'Contains spoilers — Click to reveal',
        hideSpoiler: 'Hide spoiler',
        more: 'More actions',
        report: 'Report',
        block: 'Block {user}',
        signInP: 'Sign in to post a review, like, or reply.',
        signInBtn: 'Account / Sign in →',
        needUsername: 'Choose your unique username in Profile before posting reviews.',
        chooseUserBtn: 'Open Profile →',
        signInReply: 'Sign in to reply →',
        reportTitle: 'Report content',
        reportP: 'Choose a reason for reporting {user}’s post. Three unmarked-spoiler reports blur it automatically; three abuse/spam reports hide it for moderation.',
        r_unmarked_spoiler: 'Contains unmarked spoilers',
        r_hate_speech: 'Hate speech or threats',
        r_profanity: 'Severe abuse or harassment',
        r_spam: 'Spam or external links',
        r_other: 'Other guideline violation',
        detailsOpt: 'Extra details (optional)',
        detailsPh: 'Briefly describe the issue…',
        submitReport: 'Submit report',
        loadMore: 'Show more',
        feedEmpty: 'The feed is quiet so far.',
        feedEmptyP: 'Cinema posts shared to the Feed appear here. Pick a film above to share your first post.',
        feedNoMatch: 'No matching posts found.',
        feedComposeTitle: 'What did you just watch?',
        feedComposeNotice: 'Pick a film · Appears in the Feed only, separate from movie detail reviews',
        feedPickFilmPh: 'Search and pick a film (e.g. Interstellar)…',
        feedRecentPicks: 'Quick pick from your shelf',
        feedPickRequired: 'Pick a film before posting.',
        feedChangeFilm: 'Change',
        feedPostPh: 'What stayed with you? A scene, a mood, a short take…',
        feedPostBtn: 'Post to feed',
        feedPostedToast: 'Shared to the feed!',
        feedSignInCta: 'Just watched something? Sign in, pick a film, and share your thoughts in the feed.',
        feedSearching: 'Searching films…',
        feedNoFilm: 'No matching films found.',
        nextPage: 'Next page →',
        loadingBlocked: 'Loading…',
        noBlocked: 'You haven’t blocked anyone.',
        unblock: 'Unblock',
        tPublished: 'Your review is live.',
        tDeleted: 'Review deleted.',
        tReplyPublished: 'Reply posted.',
        tReplyDeleted: 'Reply deleted.',
        tReported: 'Report submitted — this content is now hidden for you.',
        tAutoSpoiler: 'Report submitted — this post has been marked as a spoiler.',
        tBlocked: 'Blocked {user}.',
        tUnblocked: 'Unblocked {user}.',
        err: {
            empty_review: 'Write at least 2 characters before posting.',
            too_long: 'Text exceeds the character limit.',
            links_not_allowed: 'External links are not allowed in community posts.',
            spam_not_allowed: 'Please avoid repeated-character spam.',
            moderation_blocked: 'This text violates our Community Guidelines (hate speech, threats, or severe abuse).',
            ugc_consent_required: 'Please accept the Community Guidelines before posting.',
            choose_username: 'Choose your username in Profile first.',
            comment_banned: 'Community posting is temporarily restricted on this account.',
            review_removed: 'This review was removed by moderation.',
            daily_review_limit: 'You reached today’s new review limit.',
            daily_feed_limit: 'You can share up to 5 different films to the Social feed per day.',
            daily_same_film_feed: 'You already shared this film to the feed today. Pick another film or try again tomorrow.',
            daily_reply_limit: 'You reached today’s reply limit.',
            temporarily_limited: 'Wait a moment and try again.',
            blocked_user: 'Cannot reply due to a user block.',
            cannot_report_own: 'You cannot report your own post.',
            cannot_block_self: 'You cannot block yourself.',
            forbidden: 'You are not allowed to do that.',
            sign_in_required: 'Sign in to continue.',
            setup_required: 'Community reviews are being prepared.',
            cloud_unavailable: 'Cloud is unavailable right now. Please try again later.',
            generic: 'This could not be completed. Please try again.'
        }
    };

    const e = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
    const getCsrf = () => document.querySelector('meta[name="csrf-token"]')?.content || '';
    const isSignedIn = () => document.body.dataset.signedIn === '1';
    const errMsg = code => STR.err[code] || STR.err.generic;

    function b64urlJson(obj) {
        const bytes = new TextEncoder().encode(JSON.stringify(obj));
        let bin = '';
        for (const b of bytes) bin += String.fromCharCode(b);
        return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
    }

    function fmtDate(iso) {
        if (!iso) return '';
        try {
            return new Intl.DateTimeFormat(lang === 'tr' ? 'tr-TR' : 'en-US', {day: 'numeric', month: 'short', year: 'numeric'}).format(new Date(iso));
        } catch (_) {
            return String(iso).slice(0, 10);
        }
    }

    function showToast(message) {
        const region = document.getElementById('toast-region');
        if (!region) return;
        const box = document.createElement('div');
        box.className = 'toast';
        const span = document.createElement('span');
        span.textContent = message;
        const close = document.createElement('button');
        close.type = 'button';
        close.textContent = '×';
        close.addEventListener('click', () => box.remove());
        box.append(span, close);
        region.append(box);
        setTimeout(() => box.remove(), 4500);
    }

    async function apiGet(url) {
        const fetcher = window.MovieListHTTP ? window.MovieListHTTP.fetch : window.fetch;
        const res = await fetcher(url, {headers: {Accept: 'application/json'}});
        const data = await res.json().catch(() => ({error: 'generic'}));
        if (!res.ok) {
            const err = new Error(data.error || 'generic');
            err.code = data.error || 'generic';
            throw err;
        }
        return data;
    }

    async function apiPost(url, payload) {
        const fetcher = window.MovieListHTTP ? window.MovieListHTTP.fetch : window.fetch;
        const res = await fetcher(url, {
            method: 'POST',
            headers: {
                Accept: 'application/json',
                'Content-Type': 'application/json',
                'X-CSRF-Token': getCsrf()
            },
            body: JSON.stringify(payload)
        });
        const data = await res.json().catch(() => ({error: 'generic'}));
        if (!res.ok) {
            const err = new Error(data.error || 'generic');
            err.code = data.error || 'generic';
            throw err;
        }
        return data;
    }

    let ugcAccepted = false;
    let activeReport = null;
    const movieSlots = new Map();
    const feedPickCandidates = new Map();
    let activeFeedEl = null;
    let recentFeedPicks = [];
    let selectedFeedFilm = null;
    let feedSearchTimer = null;
    let feedSearchSeq = 0;

    function renderBody(text, isSpoiler, key) {
        if (!isSpoiler) return `<p class="review-body-text">${e(text).replace(/\n/g, '<br>')}</p>`;
        return `<div class="spoiler-box" data-spoiler-box="${e(key)}" data-revealed="false">` +
            `<p class="review-body-text is-spoiler-blur" aria-hidden="true">${e(text).replace(/\n/g, '<br>')}</p>` +
            `<button type="button" class="spoiler-reveal-btn" data-toggle-spoiler="${e(key)}">⚠ ${e(STR.spoilerCurtain)}</button>` +
            `</div>`;
    }

    function replyMarkup(rp, origin) {
        const avatar = `/static/avatars/${e(rp.avatar_id || 'cat-luna')}.svg`;
        const menuItems = [];
        if (rp.can_delete) {
            menuItems.push(`<button type="button" class="review-menu-item is-danger" data-delete-reply="${e(rp.id)}">${e(STR.deleteReply)}</button>`);
        }
        if (isSignedIn() && !rp.is_mine) {
            menuItems.push(`<button type="button" class="review-menu-item" data-report-type="reply" data-report-id="${e(rp.id)}" data-report-user="${e(rp.username)}">${e(STR.report)}</button>`);
            menuItems.push(`<button type="button" class="review-menu-item is-danger" data-block-user="${e(rp.username)}">${e(STR.block.replace('{user}', '@' + rp.username))}</button>`);
        }
        const menu = menuItems.length
            ? `<details class="review-more-menu"><summary aria-label="${e(STR.more)}">⋯</summary><div class="review-more-pop">${menuItems.join('')}</div></details>`
            : '';
        return `<article class="review-reply" data-reply-card="${e(rp.id)}">` +
            `<div class="review-reply-head">` +
                `<a class="review-author" href="/u/${e(rp.username)}"><img class="review-avatar is-xs" src="${avatar}" alt="" width="24" height="24"><span><strong>${e(rp.display_name || rp.username)}</strong> <small>@${e(rp.username)}</small></span></a>` +
                `<div class="review-meta-right"><time>${e(fmtDate(rp.created_at))}</time>${menu}</div>` +
            `</div>` +
            renderBody(rp.body, rp.is_spoiler, 'reply:' + rp.id) +
            `</article>`;
    }

    function replyFormMarkup(reviewId, origin, hasUsername) {
        if (!isSignedIn()) return `<p class="review-reply-hint"><a href="/account">${e(STR.signInReply)}</a></p>`;
        if (!hasUsername) return `<p class="review-reply-hint"><a href="/account">${e(STR.needUsername)}</a></p>`;
        return `<form class="review-reply-form" data-reply-form="${e(reviewId)}" data-reply-origin="${e(origin)}" hidden>` +
            `<textarea name="body" rows="2" maxlength="500" required placeholder="${e(STR.replyPlaceholder)}"></textarea>` +
            `<div class="review-reply-controls">` +
                `<label class="review-check"><input type="checkbox" name="is_spoiler"><span>${e(STR.markSpoiler)}</span></label>` +
                (!ugcAccepted ? `<label class="review-check"><input type="checkbox" name="accept_ugc" required><span>${e(STR.acceptUgcShort)}</span></label>` : '') +
                `<button type="submit" class="secondary-button">${e(STR.send)}</button>` +
            `</div>` +
            `</form>`;
    }

    function reviewCardMarkup(r, {origin = 'detail', hasUsername = false, movieHtml = ''} = {}) {
        const avatar = `/static/avatars/${e(r.avatar_id || 'cat-luna')}.svg`;
        const replies = Array.isArray(r.replies) ? r.replies : [];
        const menuItems = [];
        if (r.is_mine && origin === 'detail') {
            menuItems.push(`<button type="button" class="review-menu-item" data-edit-my-review="${r.tmdb_id}">${e(STR.edit)}</button>`);
        }
        if (r.is_mine) {
            menuItems.push(`<button type="button" class="review-menu-item is-danger" data-delete-review="${e(r.id)}" data-review-tmdb="${r.tmdb_id}">${e(STR.deleteReview)}</button>`);
        }
        if (isSignedIn() && !r.is_mine) {
            menuItems.push(`<button type="button" class="review-menu-item" data-report-type="review" data-report-id="${e(r.id)}" data-report-user="${e(r.username)}">${e(STR.report)}</button>`);
            menuItems.push(`<button type="button" class="review-menu-item is-danger" data-block-user="${e(r.username)}">${e(STR.block.replace('{user}', '@' + r.username))}</button>`);
        }
        const menu = menuItems.length
            ? `<details class="review-more-menu"><summary aria-label="${e(STR.more)}">⋯</summary><div class="review-more-pop">${menuItems.join('')}</div></details>`
            : '';
        return `<article class="review-card ${origin === 'feed' ? 'is-feed-card' : ''}" data-review-card="${e(r.id)}" data-review-author="${e(r.username)}">` +
            `<div class="review-card-head">` +
                `<a class="review-author" href="/u/${e(r.username)}"><img class="review-avatar is-sm" src="${avatar}" alt="" width="34" height="34"><span><strong>${e(r.display_name || r.username)}</strong><small>@${e(r.username)} · ${e(fmtDate(origin === 'feed' ? (r.shared_at || r.created_at) : r.created_at))}</small></span></a>` +
                `<div class="review-meta-right">` +
                    (r.rating ? `<span class="review-rating-pill">★ ${Number(r.rating)}/10</span>` : '') +
                    (r.share_to_feed && origin === 'detail' ? `<span class="review-shared-pill">${e(STR.sharedBadge)}</span>` : '') +
                    menu +
                `</div>` +
            `</div>` +
            movieHtml +
            renderBody(r.body, r.is_spoiler, 'review:' + r.id) +
            `<div class="review-card-actions">` +
                `<button type="button" class="review-action-btn ${r.liked_by_me ? 'is-liked' : ''}" data-review-like="${e(r.id)}" aria-pressed="${Boolean(r.liked_by_me)}"><span class="like-heart">${r.liked_by_me ? '♥' : '♡'}</span> <span data-like-count>${Number(r.like_count || 0)}</span></button>` +
                `<button type="button" class="review-action-btn" data-toggle-reply-form="${e(r.id)}">💬 ${e(STR.reply)} <span data-reply-count>${Number(r.reply_count ?? replies.length)}</span></button>` +
            `</div>` +
            `<div class="review-replies" data-replies-list="${e(r.id)}">` +
                replies.map(rp => replyMarkup(rp, origin)).join('') +
                replyFormMarkup(r.id, origin, hasUsername) +
            `</div>` +
            `</article>`;
    }

    function composerMarkup(tmdbId, myReview, initialRating, hasUsername, editing) {
        if (!isSignedIn()) {
            return `<div class="review-auth-cta"><p>${e(STR.signInP)}</p><a class="secondary-button" href="/account">${e(STR.signInBtn)}</a></div>`;
        }
        if (!hasUsername) {
            return `<div class="review-auth-cta"><p>${e(STR.needUsername)}</p><a class="secondary-button" href="/account">${e(STR.chooseUserBtn)}</a></div>`;
        }
        if (myReview && !editing) {
            return `<div class="review-mine-bar"><span>✓ ${e(STR.alreadyReviewed)}</span><div class="review-mine-actions"><button type="button" class="secondary-button" data-edit-my-review="${tmdbId}">${e(STR.editTitle)}</button><button type="button" class="review-danger-btn" data-delete-review="${e(myReview.id)}" data-review-tmdb="${tmdbId}">${e(STR.deleteReview)}</button></div></div>`;
        }
        const chosenRating = myReview ? (myReview.rating ?? '') : (initialRating ?? '');
        const pills = Array.from({length: 10}, (_, i) => {
            const val = i + 1;
            const active = Number(chosenRating) === val;
            return `<button type="button" class="review-rate-pill ${active ? 'is-selected' : ''}" data-review-rate="${val}" aria-pressed="${active}">${val}</button>`;
        }).join('');
        return `<form class="review-composer" data-review-form="${tmdbId}">` +
            `<div class="review-composer-head"><strong>${e(myReview ? STR.editTitle : STR.writeTitle)}</strong><small>${e(STR.publicNotice)}</small></div>` +
            `<div class="review-rate-row"><span class="review-field-label">${e(STR.ratingOpt)}</span><div class="review-rating-strip">${pills}<button type="button" class="review-rate-pill is-clear" data-review-rate="" aria-label="${e(STR.clearRating)}">×</button></div><input type="hidden" name="rating" value="${e(chosenRating)}"></div>` +
            `<div class="review-textarea-wrap"><textarea name="body" rows="3" maxlength="1000" required placeholder="${e(STR.placeholder)}">${e(myReview?.body || '')}</textarea><span class="review-char-hint" data-review-chars>${(myReview?.body || '').length} / 1000</span></div>` +
            `<div class="review-composer-flags">` +
                `<label class="review-check"><input type="checkbox" name="is_spoiler" ${myReview?.is_spoiler ? 'checked' : ''}><span>⚠ ${e(STR.markSpoiler)}</span></label>` +
                `<label class="review-check"><input type="checkbox" name="share_to_feed" ${myReview?.share_to_feed ? 'checked' : ''}><span>✦ ${e(STR.shareToFeed)}</span></label>` +
            `</div>` +
            (!ugcAccepted ? `<label class="review-check is-ugc-consent"><input type="checkbox" name="accept_ugc" required><span>${e(STR.acceptUgcLong)} <a href="/terms">${e(STR.terms)}</a></span></label>` : '') +
            `<p class="form-error" data-review-error role="alert" hidden></p>` +
            `<div class="review-composer-actions">` +
                `<button type="submit">${e(myReview ? STR.save : STR.publish)}</button>` +
                (myReview ? `<button type="button" class="secondary-button" data-cancel-review-edit="${tmdbId}">${e(STR.cancel)}</button>` : '') +
            `</div>` +
            `</form>`;
    }

    function paintMovieSlot(tmdbId) {
        const slot = movieSlots.get(tmdbId);
        if (!slot || !slot.el.isConnected) return;
        const {data, el, initialRating, editing} = slot;
        const reviews = Array.isArray(data?.reviews) ? data.reviews : [];
        el.innerHTML = `<section class="community-reviews-section" aria-label="${e(STR.title)}">` +
            `<div class="community-reviews-head"><div><p class="eyebrow">${e(STR.eyebrow)}</p><h2>${e(STR.title)}</h2></div><span class="review-count-pill">${reviews.length}</span></div>` +
            composerMarkup(tmdbId, data?.my_review || null, initialRating, Boolean(data?.has_username), Boolean(editing)) +
            (reviews.length
                ? `<div class="reviews-list">${reviews.map(r => reviewCardMarkup(r, {origin: 'detail', hasUsername: Boolean(data?.has_username)})).join('')}</div>`
                : `<div class="reviews-empty"><p>${e(STR.empty)}</p></div>`) +
            (data?.next_cursor ? `<div class="reviews-more"><button type="button" class="secondary-button" data-reviews-more="${tmdbId}">${e(STR.loadMore)}</button></div>` : '') +
            `</section>`;
    }

    async function mountMovieReviews(el) {
        const tmdbId = Number(el.dataset.movieReviews || 0);
        if (!tmdbId) return;
        const initialRating = el.dataset.initialRating ? Number(el.dataset.initialRating) : null;
        el.innerHTML = `<section class="community-reviews-section"><p class="muted">${e(STR.loading)}</p></section>`;
        try {
            const data = await apiGet(`/api/reviews/movie?tmdb_id=${tmdbId}`);
            if (!el.isConnected) return;
            ugcAccepted = Boolean(data.ugc_accepted);
            movieSlots.set(tmdbId, {el, data, initialRating, editing: false});
            paintMovieSlot(tmdbId);
        } catch (err) {
            if (!el.isConnected) return;
            el.innerHTML = `<section class="community-reviews-section"><div class="reviews-empty"><p>${e(errMsg(err.code))}</p></div></section>`;
        }
    }

    function selectedFeedFilmMarkup(film) {
        return `<div class="feed-selected-film">` +
            (film.poster_url ? `<img src="${e(film.poster_url)}" alt="" width="40" height="60">` : `<span class="feed-movie-ph">🎬</span>`) +
            `<div class="feed-selected-info"><strong>${e(film.title)}</strong>${film.year ? `<small>${e(film.year)}</small>` : ''}</div>` +
            `<button type="button" class="secondary-button" data-feed-clear-film>${e(STR.feedChangeFilm)} ×</button>` +
            `</div>`;
    }

    function feedComposerMarkup(hasUsername, recentPicks) {
        if (!isSignedIn()) {
            return `<section class="feed-composer-card is-guest"><p>${e(STR.feedSignInCta)}</p><a class="secondary-button" href="/account">${e(STR.signInBtn)}</a></section>`;
        }
        if (!hasUsername) {
            return `<section class="feed-composer-card is-guest"><p>${e(STR.needUsername)}</p><a class="secondary-button" href="/account">${e(STR.chooseUserBtn)}</a></section>`;
        }
        const chosenRating = selectedFeedFilm?.rating ?? '';
        const pills = Array.from({length: 10}, (_, i) => {
            const v = i + 1;
            const active = Number(chosenRating) === v;
            return `<button type="button" class="review-rate-pill ${active ? 'is-selected' : ''}" data-review-rate="${v}" aria-pressed="${active}">${v}</button>`;
        }).join('');
        const recentHtml = recentPicks.length
            ? `<div class="feed-recent-picks"><span class="feed-recent-label">${e(STR.feedRecentPicks)}:</span>${recentPicks.map(p => `<button type="button" class="feed-recent-chip" data-feed-pick="${p.tmdb_id}">🎬 ${e(p.title)}${p.rating ? ` <b>★${p.rating}</b>` : ''}</button>`).join('')}</div>`
            : '';
        return `<section class="feed-composer-card" aria-label="${e(STR.feedComposeTitle)}">` +
            `<form class="feed-composer-form" data-feed-composer>` +
                `<div class="review-composer-head"><strong>${e(STR.feedComposeTitle)}</strong><small>${e(STR.feedComposeNotice)}</small></div>` +
                `<input type="hidden" name="tmdb_id" value="${selectedFeedFilm ? selectedFeedFilm.tmdb_id : ''}">` +
                `<div class="feed-picker-slot" data-feed-picker-slot>` +
                    (selectedFeedFilm ? selectedFeedFilmMarkup(selectedFeedFilm) :
                        `<div class="feed-film-search-wrap">` +
                            `<input type="search" class="feed-film-search-input" data-feed-film-search autocomplete="off" maxlength="80" placeholder="${e(STR.feedPickFilmPh)}" aria-label="${e(STR.feedPickFilmPh)}">` +
                            `<div class="feed-picker-results" data-feed-picker-results hidden role="listbox"></div>` +
                        `</div>${recentHtml}`) +
                `</div>` +
                `<div class="review-rate-row"><span class="review-field-label">${e(STR.ratingOpt)}</span><div class="review-rate-strip" role="group">${pills}<button type="button" class="review-rate-pill is-clear" data-review-rate="" aria-label="${e(STR.clearRating)}">×</button></div><input type="hidden" name="rating" value="${e(chosenRating)}"></div>` +
                `<label class="review-field-label"><textarea name="body" rows="3" maxlength="1000" required placeholder="${e(STR.feedPostPh)}"></textarea><span class="review-char-hint" data-review-chars>0 / 1000</span></label>` +
                `<div class="feed-composer-foot">` +
                    `<div class="review-composer-flags">` +
                        `<label class="review-check"><input type="checkbox" name="is_spoiler"><span>⚠ ${e(STR.markSpoiler)}</span></label>` +
                        (!ugcAccepted ? `<label class="review-check"><input type="checkbox" name="accept_ugc" required><span>${e(STR.acceptUgcShort)} <a href="/terms" target="_blank" rel="noopener">${e(STR.terms)}</a></span></label>` : '') +
                    `</div>` +
                    `<button type="submit">${e(STR.feedPostBtn)}</button>` +
                `</div>` +
                `<p class="form-error" data-review-error role="alert" hidden></p>` +
            `</form>` +
            `</section>`;
    }

    function applyFeedFilmSelection(form, film) {
        if (!form) return;
        selectedFeedFilm = film;
        const idInput = form.querySelector('input[name="tmdb_id"]');
        if (idInput) idInput.value = film ? String(film.tmdb_id) : '';
        const slot = form.querySelector('[data-feed-picker-slot]');
        if (slot) {
            if (film) {
                slot.innerHTML = selectedFeedFilmMarkup(film);
            } else {
                const recentHtml = recentFeedPicks.length
                    ? `<div class="feed-recent-picks"><span class="feed-recent-label">${e(STR.feedRecentPicks)}:</span>${recentFeedPicks.map(p => `<button type="button" class="feed-recent-chip" data-feed-pick="${p.tmdb_id}">🎬 ${e(p.title)}${p.rating ? ` <b>★${p.rating}</b>` : ''}</button>`).join('')}</div>`
                    : '';
                slot.innerHTML = `<div class="feed-film-search-wrap"><input type="search" class="feed-film-search-input" data-feed-film-search autocomplete="off" maxlength="80" placeholder="${e(STR.feedPickFilmPh)}" aria-label="${e(STR.feedPickFilmPh)}"><div class="feed-picker-results" data-feed-picker-results hidden role="listbox"></div></div>${recentHtml}`;
                slot.querySelector('[data-feed-film-search]')?.focus();
            }
        }
        const libRating = film && film.rating != null ? String(film.rating) : '';
        const rateInput = form.querySelector('input[name="rating"]');
        if (rateInput) rateInput.value = libRating;
        form.querySelectorAll('[data-review-rate]').forEach(b => {
            const on = libRating !== '' && b.dataset.reviewRate === libRating;
            b.classList.toggle('is-selected', on);
            b.setAttribute('aria-pressed', String(on));
        });
        const errEl = form.querySelector('[data-review-error]');
        if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
        if (film) form.querySelector('textarea[name="body"]')?.focus();
    }

    async function mountSocialFeed(el) {
        activeFeedEl = el;
        const query = el.dataset.feedQuery || '';
        const cursor = el.dataset.feedCursor || '';
        el.innerHTML = `<p class="muted">${e(STR.loading)}</p>`;
        try {
            const qs = new URLSearchParams();
            if (query) qs.set('q', query);
            if (cursor) qs.set('cursor', cursor);
            const [data, pickerData] = await Promise.all([
                apiGet('/api/reviews/feed' + (qs.toString() ? '?' + qs : '')),
                !cursor && isSignedIn() ? apiGet('/api/reviews/film-picker').catch(() => ({items: []})) : Promise.resolve({items: []})
            ]);
            if (!el.isConnected) return;
            ugcAccepted = Boolean(data.ugc_accepted);
            recentFeedPicks = Array.isArray(pickerData?.items) ? pickerData.items : [];
            recentFeedPicks.forEach(p => feedPickCandidates.set(Number(p.tmdb_id), p));
            const composer = !cursor ? feedComposerMarkup(Boolean(data.has_username), recentFeedPicks) : '';
            const rows = Array.isArray(data.rows) ? data.rows : [];
            if (!rows.length) {
                el.innerHTML = composer + `<div class="social-empty"><h2>${e(query ? STR.feedNoMatch : STR.feedEmpty)}</h2><p>${e(STR.feedEmptyP)}</p></div>`;
                return;
            }
            const cards = rows.map(r => {
                const mv = r.movie || {tmdb_id: r.tmdb_id, title: 'TMDB #' + r.tmdb_id};
                const href = mv.local_id ? `/movie/${mv.local_id}` : `/catalog_movie/${mv.tmdb_id}`;
                const movieHtml = `<a class="feed-movie-chip" href="${href}">` +
                    (mv.poster_url ? `<img src="${e(mv.poster_url)}" alt="" width="44" height="66" loading="lazy">` : `<span class="feed-movie-ph">🎬</span>`) +
                    `<div><strong>${e(mv.title)}</strong>${mv.year ? `<small>${e(mv.year)}</small>` : ''}</div>` +
                    `<span class="feed-movie-go" aria-hidden="true">→</span>` +
                    `</a>`;
                return reviewCardMarkup(r, {origin: 'feed', hasUsername: Boolean(data.has_username), movieHtml});
            }).join('');
            const basePath = el.dataset.feedBase || '/feed';
            const nextParams = new URLSearchParams();
            if (basePath === '/social') nextParams.set('view', 'feed');
            if (query) nextParams.set('q', query);
            if (data.next_cursor) nextParams.set('cursor', b64urlJson(data.next_cursor));
            const nextLink = data.next_cursor
                ? `<nav class="social-pagination"><a class="secondary-button" href="${e(basePath)}?${e(nextParams.toString())}">${e(STR.nextPage)}</a></nav>`
                : '';
            el.innerHTML = composer + `<div class="feed-list">${cards}</div>${nextLink}`;
        } catch (err) {
            if (!el.isConnected) return;
            el.innerHTML = `<div class="social-empty"><p>${e(errMsg(err.code))}</p></div>`;
        }
    }

    async function mountBlockedUsers(el) {
        if (!isSignedIn()) return;
        el.innerHTML = `<p class="settings-note">${e(STR.loadingBlocked)}</p>`;
        try {
            const data = await apiGet('/api/blocks');
            if (!el.isConnected) return;
            const list = Array.isArray(data.blocked) ? data.blocked : [];
            if (!list.length) {
                el.innerHTML = `<p class="settings-note">${e(STR.noBlocked)}</p>`;
                return;
            }
            el.innerHTML = `<div class="blocked-users-list">${list.map(u => `<div class="blocked-user-row" data-blocked-row="${e(u.username)}"><div class="review-author"><img class="review-avatar is-xs" src="/static/avatars/${e(u.avatar_id || 'cat-luna')}.svg" alt="" width="28" height="28"><span><strong>${e(u.display_name || u.username)}</strong> <small>@${e(u.username)}</small></span></div><button type="button" class="secondary-button" data-unblock-user="${e(u.username)}">${e(STR.unblock)}</button></div>`).join('')}</div>`;
        } catch (_) {
            if (el.isConnected) el.innerHTML = `<p class="settings-note">${e(STR.noBlocked)}</p>`;
        }
    }

    function openReportDialog(targetType, targetId, username) {
        const dialog = document.getElementById('report-dialog');
        const body = document.getElementById('report-dialog-body');
        if (!dialog || !body) return;
        if (!dialog.dataset.ldBound) {
            dialog.dataset.ldBound = '1';
            if (!('closedBy' in HTMLDialogElement.prototype)) {
                dialog.addEventListener('click', ev => {
                    if (ev.target !== dialog) return;
                    const rect = dialog.getBoundingClientRect();
                    const inside = rect.top <= ev.clientY && ev.clientY <= rect.top + rect.height && rect.left <= ev.clientX && ev.clientX <= rect.left + rect.width;
                    if (!inside) dialog.close();
                });
            }
        }
        activeReport = {targetType, targetId, username};
        const reasons = [
            ['unmarked_spoiler', STR.r_unmarked_spoiler],
            ['hate_speech', STR.r_hate_speech],
            ['profanity', STR.r_profanity],
            ['spam', STR.r_spam],
            ['other', STR.r_other]
        ];
        body.innerHTML = `<h2 id="report-dialog-title">${e(STR.reportTitle)}</h2>` +
            `<p class="muted">${e(STR.reportP.replace('{user}', '@' + username))}</p>` +
            `<form id="native-report-form" class="report-form">` +
                `<div class="report-reasons">${reasons.map(([v, label], i) => `<label class="report-reason-opt"><input type="radio" name="reason" value="${v}" ${i === 0 ? 'checked' : ''}><span>${e(label)}</span></label>`).join('')}</div>` +
                `<label class="review-field-label">${e(STR.detailsOpt)}<textarea name="details" rows="2" maxlength="300" placeholder="${e(STR.detailsPh)}"></textarea></label>` +
                `<p class="form-error" id="native-report-error" role="alert" hidden></p>` +
                `<div class="review-composer-actions"><button type="submit">${e(STR.submitReport)}</button><button type="button" class="secondary-button" data-close-report>${e(STR.cancel)}</button></div>` +
            `</form>`;
        dialog.showModal();
    }

    function scan() {
        document.querySelectorAll('[data-movie-reviews]').forEach(el => {
            if (!el.dataset.reviewsMounted) {
                el.dataset.reviewsMounted = '1';
                mountMovieReviews(el);
            }
        });
        document.querySelectorAll('[data-social-feed]').forEach(el => {
            if (!el.dataset.feedMounted) {
                el.dataset.feedMounted = '1';
                mountSocialFeed(el);
            }
        });
        document.querySelectorAll('[data-blocked-users]').forEach(el => {
            if (!el.dataset.blockedMounted) {
                el.dataset.blockedMounted = '1';
                mountBlockedUsers(el);
            }
        });
    }

    document.addEventListener('click', async event => {
        const btn = event.target.closest('button');
        if (!btn) return;
        if (btn.hasAttribute('data-close-report')) {
            document.getElementById('report-dialog')?.close();
            return;
        }
        if (btn.dataset.toggleSpoiler) {
            const box = document.querySelector(`[data-spoiler-box="${CSS.escape(btn.dataset.toggleSpoiler)}"]`);
            if (!box) return;
            const revealed = box.dataset.revealed === 'true';
            box.dataset.revealed = String(!revealed);
            const p = box.querySelector('.review-body-text');
            if (p) {
                p.classList.toggle('is-spoiler-blur', revealed);
                p.setAttribute('aria-hidden', String(revealed));
            }
            btn.textContent = revealed ? ('⚠ ' + STR.spoilerCurtain) : STR.hideSpoiler;
            return;
        }
        if (btn.dataset.reviewRate !== undefined) {
            const form = btn.closest('form[data-review-form], form[data-feed-composer]');
            if (!form) return;
            const val = btn.dataset.reviewRate;
            const input = form.querySelector('input[name="rating"]');
            if (input) input.value = val;
            form.querySelectorAll('[data-review-rate]').forEach(b => {
                const on = b.dataset.reviewRate === val && val !== '';
                b.classList.toggle('is-selected', on);
                b.setAttribute('aria-pressed', String(on));
            });
            return;
        }
        if (btn.dataset.feedPick) {
            const film = feedPickCandidates.get(Number(btn.dataset.feedPick));
            if (film) applyFeedFilmSelection(btn.closest('form[data-feed-composer]'), film);
            return;
        }
        if (btn.hasAttribute('data-feed-clear-film')) {
            applyFeedFilmSelection(btn.closest('form[data-feed-composer]'), null);
            return;
        }
        if (btn.dataset.editMyReview) {
            const id = Number(btn.dataset.editMyReview);
            const slot = movieSlots.get(id);
            if (slot) { slot.editing = true; paintMovieSlot(id); }
            return;
        }
        if (btn.dataset.cancelReviewEdit) {
            const id = Number(btn.dataset.cancelReviewEdit);
            const slot = movieSlots.get(id);
            if (slot) { slot.editing = false; paintMovieSlot(id); }
            return;
        }
        if (btn.dataset.toggleReplyForm) {
            const form = document.querySelector(`form[data-reply-form="${CSS.escape(btn.dataset.toggleReplyForm)}"]`);
            if (form) {
                form.hidden = !form.hidden;
                if (!form.hidden) form.querySelector('textarea')?.focus();
            } else if (!isSignedIn()) {
                location.assign('/account');
            }
            return;
        }
        if (btn.dataset.reviewLike) {
            if (!isSignedIn()) { location.assign('/account'); return; }
            btn.disabled = true;
            try {
                const res = await apiPost('/api/reviews/like', {review_id: btn.dataset.reviewLike});
                btn.classList.toggle('is-liked', Boolean(res.liked));
                btn.setAttribute('aria-pressed', String(Boolean(res.liked)));
                const heart = btn.querySelector('.like-heart');
                if (heart) heart.textContent = res.liked ? '♥' : '♡';
                const cnt = btn.querySelector('[data-like-count]');
                if (cnt) cnt.textContent = String(res.like_count ?? 0);
            } catch (err) {
                showToast(errMsg(err.code));
            } finally {
                if (btn.isConnected) btn.disabled = false;
            }
            return;
        }
        if (btn.dataset.deleteReview) {
            btn.disabled = true;
            try {
                const reviewId = btn.dataset.deleteReview;
                const tmdbId = Number(btn.dataset.reviewTmdb || 0);
                await apiPost('/api/reviews/delete', {review_id: reviewId});
                showToast(STR.tDeleted);
                document.querySelector(`[data-review-card="${CSS.escape(reviewId)}"]`)?.remove();
                const slot = movieSlots.get(tmdbId);
                if (slot && slot.el.isConnected) await mountMovieReviews(slot.el);
            } catch (err) {
                showToast(errMsg(err.code));
            } finally {
                if (btn.isConnected) btn.disabled = false;
            }
            return;
        }
        if (btn.dataset.deleteReply) {
            btn.disabled = true;
            try {
                const replyId = btn.dataset.deleteReply;
                const res = await apiPost('/api/reviews/reply-delete', {reply_id: replyId});
                showToast(STR.tReplyDeleted);
                document.querySelector(`[data-reply-card="${CSS.escape(replyId)}"]`)?.remove();
                if (res.review_id) {
                    const cnt = document.querySelector(`[data-review-card="${CSS.escape(res.review_id)}"] [data-reply-count]`);
                    if (cnt) cnt.textContent = String(Math.max(0, Number(cnt.textContent || 1) - 1));
                }
            } catch (err) {
                showToast(errMsg(err.code));
            } finally {
                if (btn.isConnected) btn.disabled = false;
            }
            return;
        }
        if (btn.dataset.reportType && btn.dataset.reportId) {
            btn.closest('details')?.removeAttribute('open');
            openReportDialog(btn.dataset.reportType, btn.dataset.reportId, btn.dataset.reportUser || '');
            return;
        }
        if (btn.dataset.blockUser) {
            const uname = btn.dataset.blockUser;
            btn.disabled = true;
            try {
                await apiPost('/api/blocks/set', {username: uname, blocked: true});
                btn.closest('details')?.removeAttribute('open');
                document.querySelectorAll(`[data-review-author="${CSS.escape(uname)}"]`).forEach(el => el.remove());
                document.querySelectorAll('.review-reply').forEach(el => {
                    if (el.querySelector(`a[href="/u/${CSS.escape(uname)}"]`)) el.remove();
                });
                document.dispatchEvent(new CustomEvent('mml-invalidate-prefetch'));
                showToast(STR.tBlocked.replace('{user}', '@' + uname));
            } catch (err) {
                showToast(errMsg(err.code));
            } finally {
                if (btn.isConnected) btn.disabled = false;
            }
            return;
        }
        if (btn.dataset.unblockUser) {
            const uname = btn.dataset.unblockUser;
            btn.disabled = true;
            try {
                await apiPost('/api/blocks/set', {username: uname, blocked: false});
                document.querySelector(`[data-blocked-row="${CSS.escape(uname)}"]`)?.remove();
                document.dispatchEvent(new CustomEvent('mml-invalidate-prefetch'));
                showToast(STR.tUnblocked.replace('{user}', '@' + uname));
            } catch (err) {
                showToast(errMsg(err.code));
            } finally {
                if (btn.isConnected) btn.disabled = false;
            }
            return;
        }
        if (btn.dataset.reviewsMore) {
            const id = Number(btn.dataset.reviewsMore);
            const slot = movieSlots.get(id);
            if (!slot?.data?.next_cursor) return;
            btn.disabled = true;
            try {
                const more = await apiGet(`/api/reviews/movie?tmdb_id=${id}&cursor=${encodeURIComponent(b64urlJson(slot.data.next_cursor))}`);
                slot.data = {...slot.data, reviews: [...(slot.data.reviews || []), ...(more.reviews || [])], next_cursor: more.next_cursor};
                paintMovieSlot(id);
            } catch (err) {
                showToast(errMsg(err.code));
            } finally {
                if (btn.isConnected) btn.disabled = false;
            }
        }
    });

    document.addEventListener('submit', async event => {
        const form = event.target;
        if (!(form instanceof HTMLFormElement)) return;
        if (form.hasAttribute('data-feed-composer')) {
            event.preventDefault();
            const errEl = form.querySelector('[data-review-error]');
            if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
            const fd = new FormData(form);
            const tmdbId = Number(fd.get('tmdb_id') || 0);
            if (!Number.isSafeInteger(tmdbId) || tmdbId < 1) {
                if (errEl) { errEl.textContent = STR.feedPickRequired; errEl.hidden = false; }
                form.querySelector('[data-feed-film-search]')?.focus();
                return;
            }
            const ratingRaw = String(fd.get('rating') || '').trim();
            const submitBtn = form.querySelector('[type="submit"]');
            if (submitBtn) submitBtn.disabled = true;
            try {
                await apiPost('/api/reviews/feed-post', {
                    tmdb_id: tmdbId,
                    body: String(fd.get('body') || ''),
                    is_spoiler: fd.has('is_spoiler'),
                    rating: ratingRaw ? Number(ratingRaw) : null,
                    accept_ugc: ugcAccepted || fd.has('accept_ugc')
                });
                ugcAccepted = true;
                selectedFeedFilm = null;
                document.dispatchEvent(new CustomEvent('mml-invalidate-prefetch'));
                showToast(STR.feedPostedToast);
                if (activeFeedEl && activeFeedEl.isConnected) {
                    activeFeedEl.dataset.feedCursor = '';
                    await mountSocialFeed(activeFeedEl);
                }
            } catch (err) {
                const msg = errMsg(err.code);
                if (errEl) { errEl.textContent = msg; errEl.hidden = false; }
                showToast(msg);
            } finally {
                if (submitBtn?.isConnected) submitBtn.disabled = false;
            }
            return;
        }
        if (form.dataset.reviewForm) {
            event.preventDefault();
            const tmdbId = Number(form.dataset.reviewForm);
            const errEl = form.querySelector('[data-review-error]');
            if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
            const fd = new FormData(form);
            const ratingRaw = String(fd.get('rating') || '').trim();
            const submitBtn = form.querySelector('[type="submit"]');
            if (submitBtn) submitBtn.disabled = true;
            try {
                await apiPost('/api/reviews/upsert', {
                    tmdb_id: tmdbId,
                    body: String(fd.get('body') || ''),
                    is_spoiler: fd.has('is_spoiler'),
                    rating: ratingRaw ? Number(ratingRaw) : null,
                    share_to_feed: fd.has('share_to_feed'),
                    accept_ugc: ugcAccepted || fd.has('accept_ugc')
                });
                ugcAccepted = true;
                document.dispatchEvent(new CustomEvent('mml-invalidate-prefetch'));
                showToast(STR.tPublished);
                const slot = movieSlots.get(tmdbId);
                if (slot && slot.el.isConnected) await mountMovieReviews(slot.el);
            } catch (err) {
                if (errEl) { errEl.textContent = errMsg(err.code); errEl.hidden = false; }
                else showToast(errMsg(err.code));
            } finally {
                if (submitBtn?.isConnected) submitBtn.disabled = false;
            }
            return;
        }
        if (form.dataset.replyForm) {
            event.preventDefault();
            const reviewId = form.dataset.replyForm;
            const origin = form.dataset.replyOrigin === 'feed' ? 'feed' : 'detail';
            const fd = new FormData(form);
            const submitBtn = form.querySelector('[type="submit"]');
            if (submitBtn) submitBtn.disabled = true;
            try {
                const rp = await apiPost('/api/reviews/reply', {
                    review_id: reviewId,
                    body: String(fd.get('body') || ''),
                    is_spoiler: fd.has('is_spoiler'),
                    origin,
                    accept_ugc: ugcAccepted || fd.has('accept_ugc')
                });
                ugcAccepted = true;
                form.insertAdjacentHTML('beforebegin', replyMarkup(rp, origin));
                form.reset();
                form.hidden = true;
                const cnt = document.querySelector(`[data-review-card="${CSS.escape(reviewId)}"] [data-reply-count]`);
                if (cnt) cnt.textContent = String(Number(cnt.textContent || 0) + 1);
                showToast(STR.tReplyPublished);
            } catch (err) {
                showToast(errMsg(err.code));
            } finally {
                if (submitBtn?.isConnected) submitBtn.disabled = false;
            }
            return;
        }
        if (form.id === 'native-report-form' && activeReport) {
            event.preventDefault();
            const fd = new FormData(form);
            const errEl = document.getElementById('native-report-error');
            const submitBtn = form.querySelector('[type="submit"]');
            if (submitBtn) submitBtn.disabled = true;
            try {
                const res = await apiPost('/api/reviews/report', {
                    target_type: activeReport.targetType,
                    target_id: activeReport.targetId,
                    reason: String(fd.get('reason') || 'other'),
                    details: String(fd.get('details') || '').trim()
                });
                document.getElementById('report-dialog')?.close();
                if (activeReport.targetType === 'review') {
                    document.querySelector(`[data-review-card="${CSS.escape(activeReport.targetId)}"]`)?.remove();
                } else {
                    document.querySelector(`[data-reply-card="${CSS.escape(activeReport.targetId)}"]`)?.remove();
                }
                showToast(res.auto_spoiler ? STR.tAutoSpoiler : STR.tReported);
                activeReport = null;
            } catch (err) {
                if (errEl) { errEl.textContent = errMsg(err.code); errEl.hidden = false; }
            } finally {
                if (submitBtn?.isConnected) submitBtn.disabled = false;
            }
        }
    });

    document.addEventListener('input', event => {
        if (event.target.matches?.('form[data-review-form] textarea[name="body"], form[data-feed-composer] textarea[name="body"]')) {
            const c = event.target.closest('form')?.querySelector('[data-review-chars]');
            if (c) c.textContent = `${event.target.value.length} / 1000`;
            return;
        }
        if (event.target.matches?.('[data-feed-film-search]')) {
            const form = event.target.closest('form[data-feed-composer]');
            const box = form?.querySelector('[data-feed-picker-results]');
            if (!box) return;
            const q = event.target.value.trim();
            clearTimeout(feedSearchTimer);
            if (q.length < 2) {
                box.hidden = true;
                box.innerHTML = '';
                return;
            }
            box.hidden = false;
            box.innerHTML = `<div class="feed-picker-state">${e(STR.feedSearching)}</div>`;
            const seq = ++feedSearchSeq;
            feedSearchTimer = setTimeout(async () => {
                try {
                    const res = await apiGet('/api/reviews/film-picker?q=' + encodeURIComponent(q));
                    if (seq !== feedSearchSeq || !box.isConnected) return;
                    const items = Array.isArray(res.items) ? res.items : [];
                    if (!items.length) {
                        box.innerHTML = `<div class="feed-picker-state">${e(STR.feedNoFilm)}</div>`;
                        return;
                    }
                    items.forEach(p => feedPickCandidates.set(Number(p.tmdb_id), p));
                    box.innerHTML = items.map(p =>
                        `<button type="button" class="feed-picker-option" role="option" data-feed-pick="${p.tmdb_id}">` +
                            (p.poster_url ? `<img src="${e(p.poster_url)}" alt="" width="30" height="45" loading="lazy">` : `<span class="feed-movie-ph is-xs">🎬</span>`) +
                            `<span class="feed-picker-opt-copy"><strong>${e(p.title)}</strong><small>${e(p.year)}${p.rating ? ` · ★ ${p.rating}/10` : ''}</small></span>` +
                        `</button>`
                    ).join('');
                } catch (_) {
                    if (seq === feedSearchSeq && box.isConnected) {
                        box.innerHTML = `<div class="feed-picker-state">${e(STR.err.cloud_unavailable)}</div>`;
                    }
                }
            }, 240);
        }
    });

    window.MyMovieListReviews = {scan};
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan);
    else scan();
    document.addEventListener('mml-soft-nav-done', scan);
})();
