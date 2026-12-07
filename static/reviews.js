/* Community movie reviews, replies, likes, Social Feed, reports & blocks (Desktop & Android). */
(() => {
    'use strict';

    const lang = (document.documentElement.lang || 'en').toLowerCase().slice(0, 2);
    const _tt = (m, v) => (window.MovieListI18n ? window.MovieListI18n.t(m, v) : m);
    const _STR_EN = {
        "eyebrow": "COMMUNITY THOUGHTS",
        "title": "Community Reviews",
        "loading": "Loading reviews…",
        "preparing": "Community reviews are being prepared.",
        "empty": "No reviews yet. Be the first to share what you thought of this film.",
        "writeTitle": "What did you think of this film?",
        "editTitle": "Edit your review",
        "alreadyReviewed": "Your review for this film is live.",
        "publicNotice": "Public · Completely separate from your private library note",
        "ratingOpt": "Your rating (optional)",
        "clearRating": "Clear",
        "placeholder": "Share what stayed with you — performances, direction, mood…",
        "markSpoiler": "Contains spoilers",
        "spoilerSub": "Blurs your review until tapped",
        "shareToFeed": "Also share to Social feed",
        "shareToFeedSub": "Shows up in the Feed tab with a film card",
        "sharedBadge": "In feed",
        "acceptUgcLong": "I agree to the Community Guidelines (no hate speech, threats, or spam).",
        "acceptUgcShort": "I accept the Community Guidelines.",
        "terms": "Terms of Use",
        "publish": "Post review",
        "save": "Save changes",
        "cancel": "Cancel",
        "edit": "Edit",
        "deleteReview": "Delete review",
        "reply": "Reply",
        "replyPlaceholder": "Write a short reply…",
        "send": "Send",
        "deleteReply": "Delete reply",
        "spoilerCurtain": "Contains spoilers — Click to reveal",
        "hideSpoiler": "Hide spoiler",
        "more": "More actions",
        "report": "Report",
        "block": "Block {user}",
        "signInP": "Sign in to post a review, like, or reply.",
        "signInBtn": "Account / Sign in →",
        "needUsername": "Choose your unique username in Profile before posting reviews.",
        "chooseUserBtn": "Open Profile →",
        "needPublicTitle": "Public profile required",
        "needPublicFeed": "Switch your profile to public before posting to the Social Feed. You can set it back to private anytime.",
        "needPublicReview": "Switch your profile to public to also share this review in the Social Feed.",
        "makePublicBtn": "Make profile public",
        "makePublicBusy": "Publishing…",
        "profileSettingsBtn": "Profile settings",
        "tProfilePublished": "Your profile is now public! You can share to the feed.",
        "signInReply": "Sign in to reply →",
        "reportTitle": "Report content",
        "reportP": "Choose a reason for reporting {user}’s post. Three unmarked-spoiler reports blur it automatically; three abuse/spam reports hide it for moderation.",
        "r_unmarked_spoiler": "Contains unmarked spoilers",
        "r_hate_speech": "Hate speech or threats",
        "r_profanity": "Severe abuse or harassment",
        "r_spam": "Spam or external links",
        "r_other": "Other guideline violation",
        "detailsOpt": "Extra details (optional)",
        "detailsPh": "Briefly describe the issue…",
        "submitReport": "Submit report",
        "loadMore": "Show more",
        "feedEmpty": "The feed is quiet so far.",
        "feedEmptyP": "Ask for movie recommendations, start a #hashtag thread, or attach a film or GIF for the first post.",
        "feedNoMatch": "No matching posts found for this filter.",
        "feedComposeTitle": "What’s on your cinema mind?",
        "feedComposeNotice": "Film optional · Add #hashtags, emojis, or a GIF",
        "feedPickFilmPh": "Search and pick a film (e.g. Interstellar)…",
        "feedRecentPicks": "Quick pick from your shelf",
        "feedAddFilmBtn": "Add film",
        "feedFilmAttached": "Film attached",
        "feedRemove": "Remove",
        "feedChangeFilm": "Change",
        "feedPostPh": "What should I watch tonight? A favorite scene, a hot take… (#recs, #watched)",
        "feedPostBtn": "Post",
        "feedPostedToast": "Shared to the feed!",
        "feedSignInCta": "Join the film chat! Sign in to ask for recs, tag #topics, or share a film card.",
        "feedSearching": "Searching films…",
        "feedNoFilm": "No matching films found.",
        "feedFilmLabel": "FILM",
        "feedInspectFilm": "Explore",
        "feedEmojiLabel": "Add emoji",
        "feedGifBtn": "GIF",
        "feedGifPh": "Search GIFs (applause, shock, popcorn)…",
        "feedGifLoading": "Loading GIFs…",
        "feedGifEmpty": "No matching GIFs found.",
        "feedGifUnconfigured": "GIF search is not enabled yet.",
        "feedGifHint": "GIPHY · PG-13",
        "trendsTopics": "Trending Topics",
        "trendsMovies": "Discussed Films",
        "trendsTopicsEmpty": "No trending hashtags yet — add a #hashtag to start the first topic!",
        "trendsMoviesEmpty": "No trending films yet — attach a film to kick off the conversation!",
        "trendsPostCount": "{n} posts",
        "fpEyebrow": "WELCOME TO THE COMMUNITY",
        "fpTitle": "Share your first post.",
        "fpSub": "Browse the posts below — then say hi, share a favorite film, or write whatever’s on your mind.",
        "fpPlaceholder": "Say hi, share what you’re watching, or write anything you like…",
        "fpConsentPublic": "I agree to the Community Guidelines and make my profile public so my post appears in the Feed.",
        "fpSubmit": "Share my first post →",
        "fpPublishing": "Sharing…",
        "fpPublishedToast": "🎉 Your first post is live in the Feed!",
        "fpDismiss": "Dismiss",
        "filterTagBanner": "Posts tagged #{tag}",
        "filterMovieBanner": "Posts about {title}",
        "filterOpenMovie": "Open film page →",
        "filterClear": "Clear",
        "justNow": "just now",
        "minAgo": "{n}m",
        "hourAgo": "{n}h",
        "dayAgo": "{n}d",
        "topicRec": "🎯 Recs",
        "topicWatch": "🎬 Watched",
        "topicFav": "🏆 Favorites",
        "topicDebate": "💬 Discussion",
        "starterTags": [
                "recs",
                "watched",
                "favorites",
                "discussion",
                "classics"
        ],
        "nextPage": "Next page →",
        "loadingBlocked": "Loading…",
        "noBlocked": "You haven’t blocked anyone.",
        "unblock": "Unblock",
        "tPublished": "Your review is live.",
        "tDeleted": "Review deleted.",
        "tReplyPublished": "Reply posted.",
        "tReplyDeleted": "Reply deleted.",
        "tReported": "Report submitted — this content is now hidden for you.",
        "tAutoSpoiler": "Report submitted — this post has been marked as a spoiler.",
        "tBlocked": "Blocked {user}.",
        "tUnblocked": "Unblocked {user}.",
        "likeLabel": "Like",
        "sharePost": "Send",
        "sentDone": "Sent",
        "shareTitle": "Send post",
        "shareSubtitle": "Share directly to a friend via DM",
        "shareSearchPh": "Search",
        "shareNotePh": "Add a message (optional)…",
        "shareLoading": "Loading friends…",
        "shareEmpty": "No chats or followed friends yet. Type @username above to select directly.",
        "shareDirectHint": "Send via direct message",
        "shareMutualBadge": "You follow each other",
        "shareRecentBadge": "Recent chat",
        "shareSpoilerPreview": "🔒 Spoiler post",
        "shareSentToast": "Sent to @{user} ✈️",
        "shareSentMultiToast": "Sent to {n} people ✈️",
        "shareSendCount": "Send to {n}",
        "shareActionNative": "Share…",
        "shareActionCopy": "Copy link",
        "shareActionCopied": "Copied",
        "shareActionWa": "WhatsApp",
        "shareActionTg": "Telegram",
        "shareCopiedToast": "Link copied",
        "shareErrMutual": "This user only accepts messages from mutual followers.",
        "shareErrClosed": "This user has turned off direct messages.",
        "shareErrBlocked": "Cannot message this user due to a block.",
        "shareErrNotFound": "No account found with that username.",
        "shareErrSetup": "Direct messages database migration (019) is pending.",
        "close": "Close",
        "err": {
                "empty_review": "Write at least 2 characters before posting.",
                "too_long": "Text exceeds the character limit.",
                "links_not_allowed": "External links are not allowed in community posts.",
                "spam_not_allowed": "Please avoid repeated-character spam.",
                "moderation_blocked": "This text violates our Community Guidelines (hate speech, threats, or severe abuse).",
                "invalid_gif": "Only verified GIPHY GIFs can be attached.",
                "ugc_consent_required": "Please accept the Community Guidelines before posting.",
                "choose_username": "Choose your username in Profile first.",
                "comment_banned": "Community posting is temporarily restricted on this account.",
                "review_removed": "This review was removed by moderation.",
                "daily_review_limit": "You reached today’s new review limit.",
                "daily_feed_limit": "You can share up to 5 feed posts per day.",
                "daily_same_film_feed": "You already shared this film to the feed today. Pick another film or try again tomorrow.",
                "daily_reply_limit": "You reached today’s reply limit.",
                "temporarily_limited": "Wait a moment and try again.",
                "blocked_user": "Cannot reply due to a user block.",
                "cannot_report_own": "You cannot report your own post.",
                "cannot_block_self": "You cannot block yourself.",
                "forbidden": "You are not allowed to do that.",
                "sign_in_required": "Sign in to continue.",
                "sync_paused": "Resume cloud sync before making your profile public.",
                "public_profile_required": "Make your profile public before sharing to the Social Feed.",
                "setup_required": "Community reviews are being prepared.",
                "cloud_unavailable": "Cloud is unavailable right now. Please try again later.",
                "generic": "This could not be completed. Please try again."
        }
};
    const STR = (() => {
        const out = {};
        for (const [k, v] of Object.entries(_STR_EN)) {
            if (Array.isArray(v)) out[k] = _tt(v.join(',')).split(',').map(s => s.trim()).filter(Boolean);
            else if (v && typeof v === 'object') {
                out[k] = {};
                for (const [ek, ev] of Object.entries(v)) out[k][ek] = _tt(ev);
            } else out[k] = _tt(v);
        }
        return out;
    })();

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

    const CINEMA_EMOJIS = [
        '🍿', '🎬', '🔥', '❤️', '😂', '😭', '🤯', '👏', '⭐', '💯', '👀', '😍',
        '🤔', '😱', '💀', '🙌', '🎭', '🎥', '🎞️', '🏆', '✨', '🫠', '😤', '🥲',
        '🤌', '👑', '⚡', '🌙', '💔', '🎉', '😴', '🫡', '🫶', '🎯', '💭', '🥂'
    ];
    const VERIFIED_GIF_URL_RE = /^https:\/\/(?:media[0-9]?\.giphy\.com\/media|static\.klipy\.com)\/[A-Za-z0-9_./-]+\.(?:gif|webp)(?:\?[A-Za-z0-9_=&%.+-]+)?$/;
    function gifBadgeLabel(url) { return String(url || '').includes('static.klipy.com') ? 'KLIPY' : 'GIPHY'; }
    const HAS_NATIVE_POPOVER = Object.hasOwn(HTMLElement.prototype, 'popover');
    const REDUCED_MOTION_MQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    const motionOk = () => !(REDUCED_MOTION_MQ && REDUCED_MOTION_MQ.matches);
    const SHARE_HANDLE_RE = /^[a-z][a-z0-9_]{2,23}$/;
    const postShareCache = new Map();

    const HEART_SVG = '<svg class="like-heart-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 7.5 2.9c0 5.6-7.5 10.2-7.5 10.2Z"/></svg>';
    const PLANE_SVG = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M17.5 2.5 9 11M17.5 2.5l-5 15-3.5-6.5L2.5 7.5l15-5Z"/></svg>';

    function rollLikeCount(countEl, nextVal, up) {
        if (!countEl) return;
        const nextText = String(Math.max(0, Number(nextVal) || 0));
        const prevSpan = countEl.firstElementChild;
        if (!prevSpan || prevSpan.textContent === nextText) {
            countEl.innerHTML = `<span>${e(nextText)}</span>`;
            return;
        }
        const fresh = document.createElement('span');
        fresh.textContent = nextText;
        countEl.replaceChildren(fresh);
        if (!motionOk() || typeof fresh.animate !== 'function') return;
        const timing = {duration: 360, easing: 'cubic-bezier(.2,.9,.3,1.12)'};
        fresh.animate([{transform: `translateY(${up ? 100 : -100}%)`, opacity: 0.2}, {transform: 'none', opacity: 1}], timing);
        countEl.append(prevSpan);
        prevSpan.animate([{transform: 'none', opacity: 1}, {transform: `translateY(${up ? -100 : 100}%)`, opacity: 0.2}], timing).onfinish = () => prevSpan.remove();
    }

    function playLikeBurst(btn, liked) {
        if (!btn || !motionOk()) return;
        const heart = btn.querySelector('.like-heart-svg');
        if (heart && typeof heart.animate === 'function') {
            heart.animate(
                liked
                    ? [{scale: '1'}, {scale: '.7'}, {scale: '1.28'}, {scale: '.95'}, {scale: '1'}]
                    : [{scale: '1'}, {scale: '.82'}, {scale: '1'}],
                {duration: liked ? 520 : 240, easing: 'ease-out'}
            );
        }
        if (!liked) return;
        const ring = btn.querySelector('.like-ring');
        if (ring && typeof ring.animate === 'function') {
            ring.animate([{scale: '.4', opacity: 0.9}, {scale: '1.75', opacity: 0}], {duration: 520, easing: 'cubic-bezier(.2,.7,.3,1)'});
        }
        const sparks = btn.querySelectorAll('.like-sparks i');
        sparks.forEach((spark, index) => {
            if (typeof spark.animate !== 'function') return;
            const angle = (index / sparks.length) * Math.PI * 2 + 0.2;
            const dist = index % 2 ? 19 : 25;
            spark.animate([
                {transform: 'translate(0, 0) scale(1)', opacity: 1},
                {transform: `translate(${Math.cos(angle) * dist}px, ${Math.sin(angle) * dist}px) scale(.2)`, opacity: 0}
            ], {duration: 560, delay: 55, easing: 'cubic-bezier(.15,.75,.3,1)'});
        });
    }

    function flyPaperPlane(planeEl) {
        if (!planeEl || !motionOk() || typeof planeEl.animate !== 'function') return;
        planeEl.animate([
            {transform: 'none', opacity: 1},
            {transform: 'translate(-4px, 3px) rotate(8deg)', opacity: 1, offset: 0.2},
            {transform: 'translate(70px, -46px) rotate(-14deg) scale(.5)', opacity: 0}
        ], {duration: 560, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards'});
    }

    function returnPaperPlane(planeEl) {
        if (!planeEl || !motionOk() || typeof planeEl.animate !== 'function') return;
        planeEl.animate([
            {transform: 'translate(-48px, 14px) rotate(10deg) scale(.6)', opacity: 0},
            {transform: 'none', opacity: 1}
        ], {duration: 440, easing: 'cubic-bezier(.2,.8,.3,1.15)', fill: 'forwards'});
    }

    function normalizeFeedTag(raw) {
        return String(raw || '').trim().replace(/^#+/, '')
            .replaceAll('İ', 'i').replaceAll('I', 'ı').replaceAll('Ş', 'ş')
            .replaceAll('Ğ', 'ğ').replaceAll('Ç', 'ç').replaceAll('Ö', 'ö').replaceAll('Ü', 'ü')
            .toLowerCase();
    }

    function fmtDate(iso) {
        if (!iso) return '';
        try {
            return new Intl.DateTimeFormat(activeUiLang(), {day: 'numeric', month: 'short', year: 'numeric'}).format(new Date(iso));
        } catch (_) {
            return String(iso).slice(0, 10);
        }
    }

    function fmtRelative(iso) {
        if (!iso) return '';
        const ts = Date.parse(iso);
        if (!Number.isFinite(ts)) return fmtDate(iso);
        const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
        if (diffSec < 60) return STR.justNow;
        if (diffSec < 3600) return STR.minAgo.replace('{n}', String(Math.floor(diffSec / 60)));
        if (diffSec < 86400) return STR.hourAgo.replace('{n}', String(Math.floor(diffSec / 3600)));
        if (diffSec < 7 * 86400) return STR.dayAgo.replace('{n}', String(Math.floor(diffSec / 86400)));
        return fmtDate(iso);
    }

    function feedFilterHref(basePath, {q = '', tag = '', tmdbId = ''} = {}) {
        const params = new URLSearchParams();
        if (basePath === '/social') params.set('view', 'feed');
        if (q) params.set('q', q);
        if (tag) params.set('tag', tag);
        if (tmdbId) params.set('tmdb_id', String(tmdbId));
        const qs = params.toString();
        return qs ? `${basePath}?${qs}` : basePath;
    }

    function extractInlineTags(text) {
        const found = [];
        const rx = /(?:^|[\s(>.,!?;:—–\-])#([a-zA-ZçğıöşüÇĞİÖŞÜ][a-zA-Z0-9_çğıöşüÇĞİÖŞÜ]{1,29})/g;
        let m;
        while ((m = rx.exec(String(text || ''))) !== null) {
            const norm = normalizeFeedTag(m[1]);
            if (norm && !found.includes(norm)) found.push(norm);
            if (found.length >= 4) break;
        }
        return found;
    }

    function detectTopicMood(r) {
        if (r.movie || r.tmdb_id) return null;
        const tags = Array.isArray(r.tags) && r.tags.length ? r.tags : extractInlineTags(r.body);
        if (!tags.length) return null;
        const set = new Set(tags.map(normalizeFeedTag));
        if (set.has('öneri') || set.has('oneri') || set.has('tavsiye') || set.has('bugünneizlesem') || set.has('neizlesem') || set.has('recs') || set.has('recommend')) {
            return {cls: 'is-topic-rec', label: STR.topicRec};
        }
        if (set.has('izledim') || set.has('watched') || set.has('sinema') || set.has('vizyon')) {
            return {cls: 'is-topic-watch', label: STR.topicWatch};
        }
        if (set.has('favoriler') || set.has('favori') || set.has('liste') || set.has('top10') || set.has('favorites') || set.has('klasikler') || set.has('classics')) {
            return {cls: 'is-topic-fav', label: STR.topicFav};
        }
        if (set.has('tartışma') || set.has('tartisma') || set.has('spoilersohbet') || set.has('teori') || set.has('discussion') || set.has('debate')) {
            return {cls: 'is-topic-debate', label: STR.topicDebate};
        }
        return null;
    }

    function formatBodyHtml(text, {linkTags = false, basePath = '/feed'} = {}) {
        const escaped = e(text);
        const withTags = linkTags
            ? escaped.replace(/(^|[\s(>.,!?;:—–\-])#([a-zA-ZçğıöşüÇĞİÖŞÜ][a-zA-Z0-9_çğıöşüÇĞİÖŞÜ]{1,29})/g, (_, lead, rawTag) => {
                const norm = normalizeFeedTag(rawTag);
                const href = feedFilterHref(basePath, {tag: norm});
                return `${lead}<a class="feed-tag-pill" href="${e(href)}" data-feed-tag-filter="${e(norm)}">#${rawTag}</a>`;
            })
            : escaped;
        return withTags.replace(/\n/g, '<br>');
    }

    function insertAtCursor(textarea, snippet) {
        if (!textarea) return;
        const start = typeof textarea.selectionStart === 'number' ? textarea.selectionStart : textarea.value.length;
        const end = typeof textarea.selectionEnd === 'number' ? textarea.selectionEnd : textarea.value.length;
        const max = Number(textarea.dataset.maxChars || (textarea.maxLength > 0 ? textarea.maxLength : 0)) || (communityLimits.is_founder ? 20000 : 600);
        const next = textarea.value.slice(0, start) + snippet + textarea.value.slice(end);
        if (next.length > max) return;
        textarea.value = next;
        const pos = start + snippet.length;
        textarea.focus();
        try { textarea.setSelectionRange(pos, pos); } catch (_) {}
        textarea.dispatchEvent(new Event('input', {bubbles: true}));
    }

    function hidePopoverEl(el) {
        if (!el) return;
        if (HAS_NATIVE_POPOVER) {
            try { if (el.matches(':popover-open')) el.hidePopover(); } catch (_) {}
        } else {
            el.classList.remove('is-open');
        }
    }

    function togglePopoverFallback(el) {
        if (!el || HAS_NATIVE_POPOVER) return;
        const willOpen = !el.classList.contains('is-open');
        document.querySelectorAll('.feed-picker-popover.is-open').forEach(p => p.classList.remove('is-open'));
        if (willOpen) el.classList.add('is-open');
    }

    function ensureEmojiPopover() {
        let pop = document.getElementById('feed-emoji-pop');
        if (pop) return pop;
        pop = document.createElement('div');
        pop.id = 'feed-emoji-pop';
        pop.setAttribute('popover', 'auto');
        pop.className = 'feed-picker-popover is-emoji-pop';
        pop.innerHTML = `<div class="feed-emoji-grid">${CINEMA_EMOJIS.map(em => `<button type="button" class="feed-emoji-btn" data-insert-emoji="${em}">${em}</button>`).join('')}</div>`;
        document.body.appendChild(pop);
        return pop;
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
    let profilePublic = document.body.dataset.isPublic === '1';
    let communityLimits = {is_founder: false, feed_max_length: 600, review_max_length: 1000, reply_max_length: 500};
    let activeReport = null;

    function updateCommunityLimits(raw) {
        if (!raw || typeof raw !== 'object') return;
        const isFounder = Boolean(raw.is_founder);
        communityLimits = {
            is_founder: isFounder,
            feed_max_length: isFounder ? (Number(raw.feed_max_length) || 20000) : 600,
            review_max_length: isFounder ? (Number(raw.review_max_length) || 20000) : 1000,
            reply_max_length: isFounder ? (Number(raw.reply_max_length) || 10000) : 500,
        };
    }

    function formatCharCounter(len, max, isFounder) {
        return isFounder ? `${len} · ∞` : `${len} / ${max}`;
    }
    const movieSlots = new Map();
    const feedPickCandidates = new Map();
    const feedGifCandidates = new Map();
    let activeFeedEl = null;
    let recentFeedPicks = [];
    let selectedFeedFilm = null;
    let selectedFeedGif = null;
    let feedFilmDrawerOpen = false;
    let activeEmojiTextarea = null;
    let feedSearchTimer = null;
    let feedSearchSeq = 0;
    let gifSearchTimer = null;
    let gifSearchSeq = 0;
    let gifLoadedOnce = false;

    const SPOILER_SVG = '<svg class="composer-toggle-ico" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
    const FEED_SVG = '<svg class="composer-toggle-ico" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z"/></svg>';
    const LOCK_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';

    const TRANSLATE_UI = {
        tr: { cta: 'Türkçeye çevir', loading: 'Çevriliyor…', hide: 'Çeviriyi gizle', badge: 'Çevrildi', badgeFrom: '{lang} çevrildi', same: 'Zaten Türkçe görünüyor', err: 'Şu an çevrilemedi. Biraz sonra tekrar dene.', names: { en: 'İngilizceden', tr: 'Türkçeden', es: 'İspanyolcadan', de: 'Almancadan', pt: 'Portekizceden', fr: 'Fransızcadan', it: 'İtalyancadan', sv: 'İsveççeden', ru: 'Rusçadan', ja: 'Japoncadan', ko: 'Koreceden', zh: 'Çinceden', ar: 'Arapçadan', el: 'Yunancadan', hi: 'Hintçeden' } },
        en: { cta: 'Translate to English', loading: 'Translating…', hide: 'Hide translation', badge: 'Translated', badgeFrom: 'Translated from {lang}', same: 'Already in English', err: 'Could not translate right now. Try again shortly.', names: { en: 'English', tr: 'Turkish', es: 'Spanish', de: 'German', pt: 'Portuguese', fr: 'French', it: 'Italian', sv: 'Swedish', ru: 'Russian', ja: 'Japanese', ko: 'Korean', zh: 'Chinese', ar: 'Arabic', el: 'Greek', hi: 'Hindi' } },
        es: { cta: 'Traducir al español', loading: 'Traduciendo…', hide: 'Ocultar traducción', badge: 'Traducido', badgeFrom: 'Traducido del {lang}', same: 'Ya está en español', err: 'No se pudo traducir ahora.', names: { en: 'inglés', tr: 'turco', es: 'español', de: 'alemán', pt: 'portugués', fr: 'francés', it: 'italiano', sv: 'sueco', ru: 'ruso', ja: 'japonés', ko: 'coreano', zh: 'chino', ar: 'árabe' } },
        de: { cta: 'Auf Deutsch übersetzen', loading: 'Übersetze…', hide: 'Übersetzung ausblenden', badge: 'Übersetzt', badgeFrom: 'Aus dem {lang} übersetzt', same: 'Bereits auf Deutsch', err: 'Übersetzung gerade nicht möglich.', names: { en: 'Englischen', tr: 'Türkischen', es: 'Spanischen', de: 'Deutschen', pt: 'Portugiesischen', fr: 'Französischen', it: 'Italienischen', sv: 'Schwedischen', ru: 'Russischen', ja: 'Japanischen', ko: 'Koreanischen', zh: 'Chinesischen', ar: 'Arabischen' } },
        pt: { cta: 'Traduzir para português', loading: 'Traduzindo…', hide: 'Ocultar tradução', badge: 'Traduzido', badgeFrom: 'Traduzido do {lang}', same: 'Já está em português', err: 'Não foi possível traduzir agora.', names: { en: 'inglês', tr: 'turco', es: 'espanhol', de: 'alemão', pt: 'português', fr: 'francês', it: 'italiano', sv: 'sueco', ru: 'ruso', ja: 'japonês', ko: 'coreano', zh: 'chinês', ar: 'árabe' } },
        fr: { cta: 'Traduire en français', loading: 'Traduction…', hide: 'Masquer la traduction', badge: 'Traduit', badgeFrom: 'Traduit de : {lang}', same: 'Déjà en français', err: 'Impossible de traduire pour le moment.', names: { en: 'anglais', tr: 'turc', es: 'espagnol', de: 'allemand', pt: 'portugais', fr: 'français', it: 'italien', sv: 'suédois', ru: 'russe', ja: 'japonais', ko: 'coréen', zh: 'chinois', ar: 'arabe' } },
        it: { cta: 'Traduci in italiano', loading: 'Traduzione…', hide: 'Nascondi traduzione', badge: 'Tradotto', badgeFrom: 'Tradotto da: {lang}', same: 'Già in italiano', err: 'Impossibile tradurre ora.', names: { en: 'inglese', tr: 'turco', es: 'spagnolo', de: 'tedesco', pt: 'portoghese', fr: 'francese', it: 'italiano', sv: 'svedese', ru: 'russo', ja: 'giapponese', ko: 'coreano', zh: 'cinese', ar: 'arabo' } },
        sv: { cta: 'Översätt till svenska', loading: 'Översätter…', hide: 'Dölj översättning', badge: 'Översatt', badgeFrom: 'Översatt från {lang}', same: 'Redan på svenska', err: 'Kunde inte översätta just nu.', names: { en: 'engelska', tr: 'turkiska', es: 'spanska', de: 'tyska', pt: 'portugisiska', fr: 'franska', it: 'italienska', sv: 'svenska', ru: 'ryska', ja: 'japanska', ko: 'koreanska', zh: 'kinesiska', ar: 'arabiska' } },
    };
    const translateSourceCache = new Map();
    const translateResultCache = new Map();
    const activeUiLang = () => String(document.documentElement.lang || lang || 'en').toLowerCase().slice(0, 2);
    const trUi = () => TRANSLATE_UI[activeUiLang()] || TRANSLATE_UI.en;
    function translateBadgeText(ui, detectedLang, target) {
        const code = String(detectedLang || '').toLowerCase().slice(0, 2);
        if (code && code !== target && ui.names && ui.names[code]) return ui.badgeFrom.replace('{lang}', ui.names[code]);
        return ui.badge;
    }

    const LD_NON_LATIN = [
        ['ja', /[\u3040-\u30FF]/g], ['ko', /[\uAC00-\uD7AF]/g], ['zh', /[\u4E00-\u9FFF]/g],
        ['ru', /[\u0400-\u04FF]/g], ['ar', /[\u0600-\u06FF]/g], ['el', /[\u0370-\u03FF]/g],
        ['he', /[\u0590-\u05FF]/g], ['hi', /[\u0900-\u097F]/g], ['th', /[\u0E00-\u0E7F]/g],
    ];
    const LD_WORDS = {
        tr: new Set(['bir','ve','bu','şu','cok','çok','ama','fakat','ancak','lakin','icin','için','ile','gibi','kadar','daha','bile','ise','veya','yada','degil','değil','degildi','değildi','yok','var','vardi','vardı','yoktu','ben','sen','biz','siz','onlar','beni','seni','bizi','bunu','sunu','şunu','bana','sana','bize','bende','sende','kendi','kendini','herkes','herkese','kimse','hic','hiç','hep','hala','hâlâ','artik','artık','simdi','şimdi','sonra','once','önce','zaten','asla','belki','mutlaka','kesinlikle','gercekten','gerçekten','bence','sence','baya','bayagi','bayağı','acayip','fazla','biraz','sadece','yalnizca','yalnızca','cunku','çünkü','oyle','öyle','boyle','böyle','nasil','nasıl','neden','niye','nereye','nerede','hangi','kac','kaç','evet','hayir','hayır','tamam','aynen','keske','keşke','sakin','sakın','lutfen','lütfen','guzel','güzel','guzeldi','güzeldi','iyi','iyiydi','harika','harikaydi','harikaydı','sahane','şahane','muthis','müthiş','muthisti','müthişti','mukemmel','mükemmel','efsane','efsaneydi','berbat','sacma','saçma','rezalet','fena','kotu','kötü','izledim','izle','izleyin','izlemeli','izlenmeli','izlemeyen','izlemedim','izliyorum','begendim','beğendim','bayildim','bayıldım','sevdim','sevmedim','agladim','ağladım','guldum','güldüm','sasirdim','şaşırdım','bekliyorum','bekledigim','beklediğim','oldu','olmus','olmuş','olacak','olan','olsa','olur','etkiledi','etkileyici','sonu','sonunu','finali','sahne','sahneler','sahnesi','oyunculuk','oyunculuklar','yonetmen','yönetmen','senaryo','kurgu','muzikleri','müzikleri','atmosferi','dizi','sinema','bolum','bölüm','sezon','fragman','yapim','yapım','ozgun','özgün','anlatim','anlatım','varolus','varoluş','amacini','amacını','sorgulayan','oneri','öneri','oneririm','öneririm','tavsiye','ederim','mutlak','pisman','pişman','yeni','guncelleme','güncelleme','yayinda','yayında','cikti','çıktı','geldi','bugun','bugün','dun','dün','yarin','yarın','gece','aksam','akşam','hafta','yil','yıl','ilk','kanka','moruk','abi','abla','hocam','dostum','yeminle','vallahi','valla','yaa','ulan','selam','merhaba','tesekkurler','teşekkürler','sagol','sağol']),
        en: new Set(['the','and','this','that','these','those','with','from','have','has','had','was','were','been','being','are','will','would','could','should','might','must','can','not','but','for','about','into','through','during','before','after','above','below','between','under','again','further','then','once','here','there','when','where','why','how','all','any','both','each','few','more','most','other','some','such','only','own','same','than','too','very','just','still','never','always','ever','already','really','actually','honestly','literally','probably','definitely','absolutely','totally','pretty','quite','they','them','their','theirs','you','your','yours','she','her','his','him','our','ours','who','whom','which','what','whose','because','while','though','although','however','since','until','unless','whether','without','within','movie','movies','films','watch','watched','watching','rewatch','rewatched','ending','scene','scenes','acting','cast','director','script','cinematography','soundtrack','score','pacing','story','storytelling','character','characters','great','good','best','better','worst','amazing','incredible','awesome','brilliant','fantastic','masterpiece','overrated','underrated','boring','mid','peak','goat','crazy','insane','wild','wrecked','cried','crying','loved','love','like','liked','hate','hated','think','thought','feel','felt','know','need','want','make','made','going','gonna','wanna','gotta','ngl','tbh','imo','imho','lowkey','highkey','bro','dude','guys','everyone','someone','nothing','everything','something','anything','today','tonight','yesterday','last','night','first','time','years','new','update','live','out','now','recommend','recommended','highly','worth','skip','favorite','favourite']),
        es: new Set(['el','los','las','una','unos','unas','pero','muy','mas','más','por','para','como','cómo','porque','cuando','donde','dónde','quien','quién','cual','cuál','todo','toda','todos','todas','nada','algo','alguien','nadie','siempre','nunca','también','tambien','tampoco','solo','sólo','aún','todavía','todavia','ahora','después','despues','antes','entre','sobre','desde','hasta','sin','con','del','esta','está','están','estan','esto','ese','esa','esos','esas','estoy','estaba','estuvo','fue','soy','eres','somos','ser','estar','tengo','tiene','tienen','hace','hacer','hecho','puede','puedo','quiero','creo','parece','pelicula','película','peliculas','películas','peli','cine','escena','escenas','actuación','actuacion','guion','guión','banda','sonora','obra','maestra','increible','increíble','buenisima','buenísima','bueno','buena','mejor','peor','encanto','encantó','gusto','gustó','recomiendo','recomendada','acabo','verla','ver','visto','llore','lloré','genial','brutal','maravillosa','aburrida','palabras','dejó','dejo','mucho','mucha','muchos','poco','hoy','ayer','noche']),
        de: new Set(['der','die','das','den','dem','des','ein','eine','einen','einem','einer','und','oder','aber','doch','nicht','kein','keine','keinen','ist','war','sind','waren','wird','wurde','haben','habe','hat','hatte','kann','konnte','muss','musste','soll','will','wollte','ich','mich','mir','mein','meine','du','dich','dir','er','ihn','ihm','sie','ihr','wir','uns','euch','sich','mit','für','fuer','auf','aus','bei','nach','von','vom','zu','zum','zur','über','ueber','unter','durch','gegen','ohne','noch','schon','sehr','wirklich','einfach','immer','nie','wieder','heute','gestern','gerade','jetzt','hier','dort','wenn','weil','dass','obwohl','alles','nichts','etwas','viel','mehr','wenig','gesehen','geschaut','angeschaut','ende','szene','szenen','schauspieler','regie','handlung','drehbuch','meisterwerk','unglaublich','großartig','grossartig','krass','heftig','geil','hammer','empfehlung','empfehlen','unbedingt','zerstört','zerstoert','geweint','gelacht','langweilig','schlecht','besser','beste','bester','bestes']),
        pt: new Set(['que','nao','não','uma','uns','umas','com','para','pra','pro','pelo','pela','como','mais','menos','muito','muita','muitos','pouco','tudo','nada','algo','esse','essa','esses','essas','isso','este','esta','isto','aquele','aquela','voce','você','voces','vocês','ele','ela','eles','elas','nos','nós','meu','minha','seu','sua','foi','sao','são','sou','estou','esta','está','estava','estao','estão','tenho','tem','tinha','fazer','fez','feito','pode','posso','quero','acho','achei','parece','mas','porque','quando','onde','quem','tambem','também','ainda','sempre','nunca','agora','depois','antes','entre','sobre','desde','sem','ate','até','ja','já','so','só','mesmo','aqui','ali','filme','filmes','assisti','assistir','assistido','cena','cenas','roteiro','atuação','atuacao','direção','direcao','trilha','sonora','bom','boa','otimo','ótimo','otima','ótima','incrivel','incrível','demais','absurdo','perfeito','maravilhoso','melhor','pior','recomendo','chorei','pegou','amei','adorei','chato','ruim','ontem','hoje','noite','mano','cara','galera']),
        fr: new Set(['le','les','des','une','est','sont','était','etait','été','ete','être','etre','avoir','avait','ont','suis','sommes','pas','plus','moins','très','tres','trop','bien','mal','mais','avec','sans','pour','par','dans','sur','sous','chez','entre','vers','depuis','avant','après','apres','pendant','comme','quand','où','qui','que','quoi','dont','donc','alors','aussi','encore','déjà','deja','jamais','toujours','souvent','vraiment','tellement','beaucoup','peu','tout','tous','toute','toutes','rien','quelque','chose','autre','même','meme','ce','cet','cette','ces','cela','ça','ca','je','tu','il','elle','nous','vous','ils','elles','mon','ma','mes','ton','ta','tes','son','sa','ses','notre','votre','leur','leurs','oui','non','vu','voir','regardé','regarde','chef','oeuvre','œuvre','incroyable','magnifique','génial','genial','superbe','fou','dingue','fin','scène','scénario','scenario','réalisation','realisation','acteurs','musique','adoré','adore','aimé','aime','pleuré','pleure','recommande','absolu','absolument','ennuyeux','nul','hier']),
        it: new Set(['il','lo','gli','una','uno','che','non','molto','poco','più','piu','meno','ma','però','pero','con','senza','per','tra','fra','nel','nella','nello','nei','nelle','sul','sulla','dal','dalla','del','della','dello','dei','delle','questo','questa','questi','queste','quello','quella','quelli','quelle','sono','sei','siamo','siete','era','erano','stato','stata','stati','essere','ho','hai','abbiamo','hanno','aveva','fatto','fare','può','puo','posso','voglio','penso','credo','sembra','io','tu','lui','lei','noi','voi','loro','mio','mia','tuo','tua','suo','sua','nostro','vostro','come','quando','dove','perché','perche','chi','cosa','tutto','tutta','tutti','tutte','niente','nulla','sempre','mai','ancora','già','gia','ora','adesso','dopo','prima','anche','solo','proprio','davvero','veramente','troppo','abbastanza','così','cosi','visto','vedere','guardato','capolavoro','bellissimo','bellissima','bello','bella','incredibile','stupendo','fantastico','pazzesco','assurdo','finale','scena','scene','regia','sceneggiatura','attori','colonna','sonora','consiglio','consigliato','pianto','adorato','amato','noioso','brutto','meglio','peggio','ieri','oggi']),
        sv: new Set(['och','det','att','som','inte','jag','var','ett','med','för','på','den','dem','till','från','fran','av','om','men','eller','så','har','hade','kan','kunde','ska','skulle','vill','ville','måste','maste','är','bli','blev','blivit','vara','varit','gör','gor','gjorde','gjort','du','dig','han','honom','hon','henne','vi','oss','ni','er','mig','min','mitt','mina','din','ditt','dina','sin','sitt','sina','vår','varje','alla','allt','inget','något','nagot','någon','nagon','ingen','mycket','lite','mer','mest','mindre','bara','också','ocksa','även','aven','redan','alltid','aldrig','ofta','ibland','nu','här','där','dar','när','nar','varför','varfor','hur','vad','vem','vilken','vilket','vilka','helt','verkligen','väldigt','valdigt','riktigt','ganska','efter','före','innan','mellan','under','över','utan','sett','såg','sag','titta','tittade','slutet','scen','scener','skådespelare','regi','manus','mästerverk','masterverk','fantastisk','otrolig','otroligt','grym','grymt','bra','bäst','bast','bättre','battre','sämst','dålig','dalig','tråkig','rekommenderar','grät','älskade','alskade','igår','idag','ikväll']),
    };
    const LD_STRONG = {
        tr: new Set(['efsane','harika','muthis','müthiş','sahane','şahane','mukemmel','mükemmel','bayildim','bayıldım','begendim','beğendim','izledim','izleyin','izlenmeli','kesinlikle','gercekten','gerçekten','berbat','rezalet','sacma','saçma','oneririm','öneririm','yeminle','vallahi','teşekkürler','tesekkurler']),
        en: new Set(['masterpiece','overrated','underrated','incredible','amazing','brilliant','awesome','fantastic','definitely','absolutely','honestly','literally','watched','rewatched','recommend','recommended']),
        es: new Set(['película','pelicula','increíble','buenísima','recomiendo','maravillosa']),
        de: new Set(['meisterwerk','unglaublich','großartig','empfehlung','unbedingt']),
        pt: new Set(['incrível','maravilhoso','recomendo','assisti','perfeito']),
        fr: new Set(['incroyable','magnifique','recommande','absolument','superbe']),
        it: new Set(['capolavoro','bellissimo','bellissima','incredibile','consigliato']),
        sv: new Set(['mästerverk','fantastisk','otroligt','rekommenderar','verkligen']),
    };
    const LD_TR_SFX = /(?:iyor|ıyor|uyor|üyor|iyorum|ıyoruz|yorsun|yoruz|dım|dum|düm|tım|tum|tüm|miş|mış|muş|müş|dimiz|dımız|ları|leri|lari|daki|deki|taki|teki|meli|malı|mali|acak|ecek|acağım|eceğim|acagim|ecegim|lık|luk|lük|sız|suz|süz|nın|nun|nün|ydı|ydu|ydü|ydi|ndeki|ndaki|yle|yla|yım|yum|yüm|sın|sun|sün|siniz|sınız|sunuz|sünüz|miştim|mıştım|mistim|mıstım|yorum|yor|duk|dük|tuk|tük|dık|tık|dik|tik|dim|tim|lerim|larım|larim|lerden|lardan|inde|ında|unda|ünde)$/i;
    const LD_EN_SFX = /(?:ould|ight|ness|less|ship|hood|tly|nly|ving|king|ching|thing|ing)$/i;
    const LD_DE_SFX = /(?:ung|keit|heit|schaft|lich|isch|chen)$/i;
    const LD_ES_SFX = /(?:ción|sión|miento|ísimo|ísima|ando|iendo)$/i;
    const LD_FR_SFX = /(?:eux|euse|ique|eaux|aient)$/i;
    const LD_EN_CTR = /\b(?:i['’]m|don['’]t|didn['’]t|doesn['’]t|can['’]t|won['’]t|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|haven['’]t|hasn['’]t|hadn['’]t|it['’]s|that['’]s|what['’]s|he['’]s|she['’]s|we['’]re|they['’]re|you['’]re|i['’]ve|i['’]ll|i['’]d|let['’]s|ain['’]t|y['’]all)\b/gi;
    const LD_FR_CTR = /\b(?:c['’]est|j['’]ai|n['’]est|qu['’]il|qu['’]on|d['’]un|d['’]une|s['’]est|m['’]a|t['’]as|j['’]adore|j['’]aime)\b/gi;
    const LD_IT_CTR = /\b(?:l['’]ho|c['’]è|un['’]altra|dell['’]|nell['’]|all['’])\b/gi;
    const LD_TR_APO = /[a-zçğıöşüÇĞİÖŞÜ]{2,}['’](?:da|de|ta|te|dan|den|tan|ten|nin|nın|nun|nün|in|ın|un|ün|ye|ya|yi|yı|yu|yü|le|la|i|ı|u|ü)\b/gi;

    function shouldOfferTranslate(rawText, targetLang) {
        const target = String(targetLang || 'en').trim().toLowerCase().slice(0, 2);
        const cleaned = String(rawText || '')
            .replace(/https?:\/\/\S+|www\.\S+/gi, ' ')
            .replace(/[@#][^\s]+/g, ' ')
            .replace(/[0-9]/g, ' ')
            .trim();
        const letters = cleaned.replace(/[^\p{L}]/gu, '');
        if (letters.length < 4) return false;
        let bestScript = null, bestScriptCount = 0;
        for (const [code, rx] of LD_NON_LATIN) {
            const c = (cleaned.match(rx) || []).length;
            if (c > bestScriptCount) { bestScriptCount = c; bestScript = code; }
        }
        if (bestScript && bestScriptCount >= 3 && bestScriptCount / letters.length >= 0.35) {
            return bestScript !== target;
        }
        const scores = { tr: 0, en: 0, es: 0, de: 0, pt: 0, fr: 0, it: 0, sv: 0 };
        scores.en += (cleaned.match(LD_EN_CTR) || []).length * 2.6;
        scores.fr += (cleaned.match(LD_FR_CTR) || []).length * 2.6;
        scores.it += (cleaned.match(LD_IT_CTR) || []).length * 2.6;
        scores.tr += (cleaned.match(LD_TR_APO) || []).length * 3.0;
        if (/[¿¡]/.test(cleaned)) scores.es += 3.2;
        const rawWords = cleaned.match(/[\p{L}]+/gu) || [];
        const seen = new Set();
        for (const rw of rawWords) {
            const w = rw.replace(/İ/g, 'i').replace(/I/g, 'i').toLowerCase().replace(/\u0307/g, '');
            if (!w) continue;
            if (!seen.has(w)) {
                seen.add(w);
                if (/[ğşıİĞŞ]/.test(rw)) scores.tr += 3.0;
                if (/[çöüÇÖÜ]/.test(rw)) scores.tr += 0.5;
                if (/[ñÑ]/.test(rw)) scores.es += 3.2;
                if (/[áéíóúÁÉÍÓÚ]/.test(rw)) { scores.es += 0.45; scores.pt += 0.35; }
                if (/[ß]/.test(rw)) scores.de += 3.5;
                if (/[äöüÄÖÜ]/.test(rw)) { scores.de += 0.65; scores.sv += 0.35; }
                if (/[ãõÃÕ]/.test(rw)) scores.pt += 3.2;
                if (/[êâôçÊÂÔÇ]/.test(rw)) { scores.pt += 0.4; scores.fr += 0.45; }
                if (/[œŒ]/.test(rw)) scores.fr += 3.5;
                if (/[èùêîÈÙÊÎ]/.test(rw)) scores.fr += 0.8;
                if (/[àìòùÀÌÒÙ]/.test(rw)) scores.it += 0.55;
                if (/[åÅ]/.test(rw)) scores.sv += 3.2;
            }
            const trFolded = /[çğıöşü]/.test(w)
                ? w.replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c')
                : w;
            for (const [code, set] of Object.entries(LD_WORDS)) {
                if (set.has(w) || (code === 'tr' && trFolded !== w && set.has(trFolded))) {
                    const strong = LD_STRONG[code]?.has(w) || (code === 'tr' && LD_STRONG.tr.has(trFolded));
                    scores[code] += strong ? 2.6 : 2.0;
                }
            }
            if (w.length >= 5) {
                if (LD_TR_SFX.test(w)) scores.tr += 1.4;
                if (LD_EN_SFX.test(w)) scores.en += 0.7;
                if (LD_DE_SFX.test(w)) scores.de += 1.2;
                if (LD_ES_SFX.test(w)) scores.es += 1.0;
                if (LD_FR_SFX.test(w)) scores.fr += 0.9;
            }
        }
        let bestLang = null, bestScore = 0;
        for (const [code, val] of Object.entries(scores)) {
            if (val > bestScore) { bestScore = val; bestLang = code; }
        }
        if (!bestLang || bestLang === target) return false;
        const targetScore = scores[target] || 0;
        return bestScore >= 2.5 && bestScore >= targetScore * 1.6 + 1.0;
    }

    function renderBody(text, isSpoiler, key, {linkTags = false, shortThought = false, basePath = '/feed'} = {}) {
        const html = formatBodyHtml(text, {linkTags, basePath});
        const cls = 'review-body-text' + (shortThought ? ' is-short-thought' : '');
        const target = activeUiLang();
        const offer = shouldOfferTranslate(text, target);
        if (offer) {
            if (translateSourceCache.size > 400) translateSourceCache.clear();
            translateSourceCache.set(key, { text: String(text || ''), linkTags, basePath });
        }
        const ui = trUi();
        const translateBlock = offer
            ? `<div class="review-translate-wrap" data-translate-wrap="${e(key)}"${isSpoiler ? ' data-spoiler-translate hidden' : ''}>` +
                `<button type="button" class="review-translate-btn" data-translate-post="${e(key)}" aria-expanded="false">` +
                    `<span class="review-translate-ico" aria-hidden="true">🌐</span>` +
                    `<span data-translate-label>${e(ui.cta)}</span>` +
                `</button>` +
                `<div class="review-translated-box" data-translated-box hidden></div>` +
              `</div>`
            : '';
        if (!isSpoiler) return `<p class="${cls}">${html}</p>${translateBlock}`;
        return `<div class="spoiler-box" data-spoiler-box="${e(key)}" data-revealed="false">` +
            `<p class="${cls} is-spoiler-blur" aria-hidden="true">${html}</p>` +
            `<button type="button" class="spoiler-reveal-btn" data-toggle-spoiler="${e(key)}">⚠ ${e(STR.spoilerCurtain)}</button>` +
            translateBlock +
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
        const flag = window.MMLCountryFlags ? window.MMLCountryFlags.flagHtml(rp.country_code, 'xs') : '';
        return `<article class="review-reply" data-reply-card="${e(rp.id)}">` +
            `<div class="review-reply-head">` +
                `<a class="review-author" href="/u/${e(rp.username)}"><img class="review-avatar is-xs" src="${avatar}" alt="" width="24" height="24"><span class="review-author-text"><span class="review-author-name"><strong>${e(rp.display_name || rp.username)}</strong>${flag}</span><small>@${e(rp.username)}</small></span></a>` +
                `<div class="review-meta-right"><time>${e(origin === 'feed' ? fmtRelative(rp.created_at) : fmtDate(rp.created_at))}</time>${menu}</div>` +
            `</div>` +
            renderBody(rp.body, rp.is_spoiler, 'reply:' + rp.id) +
            `</article>`;
    }

    function replyFormMarkup(reviewId, origin, hasUsername) {
        if (!isSignedIn()) return `<p class="review-reply-hint"><a href="/account">${e(STR.signInReply)}</a></p>`;
        if (!hasUsername) return `<p class="review-reply-hint"><a href="/account">${e(STR.needUsername)}</a></p>`;
        const isFounder = Boolean(communityLimits.is_founder);
        const replyMax = communityLimits.reply_max_length || 500;
        return `<form class="review-reply-form" data-reply-form="${e(reviewId)}" data-reply-origin="${e(origin)}" hidden>` +
            `<textarea name="body" rows="2"${isFounder ? ` data-founder-unlimited="1" data-max-chars="${replyMax}"` : ` maxlength="${replyMax}"`} required placeholder="${e(STR.replyPlaceholder)}"></textarea>` +
            `<div class="review-reply-controls">` +
                `<div class="review-reply-tools">` +
                    `<button type="button" class="feed-tool-btn is-compact" popovertarget="feed-emoji-pop" data-emoji-trigger aria-label="${e(STR.feedEmojiLabel)}" title="${e(STR.feedEmojiLabel)}">😊</button>` +
                    `<label class="composer-toggle is-spoiler is-compact"><span class="composer-toggle-main">${SPOILER_SVG}<span>${e(STR.markSpoiler)}</span></span><input class="composer-switch is-sm" type="checkbox" role="switch" name="is_spoiler"></label>` +
                    (!ugcAccepted ? `<label class="review-check is-ugc-consent"><input class="composer-checkbox" type="checkbox" name="accept_ugc" required><span>${e(STR.acceptUgcShort)}</span></label>` : '') +
                `</div>` +
                `<button type="submit" class="secondary-button">${e(STR.send)}</button>` +
            `</div>` +
            `</form>`;
    }

    function feedFilmEmbedMarkup(r) {
        const mv = r.movie;
        if (!mv || !mv.tmdb_id) return '';
        const href = mv.local_id ? `/movie/${mv.local_id}` : `/catalog_movie/${mv.tmdb_id}`;
        const bgUrl = mv.backdrop_url || mv.poster_url || '';
        return `<a class="feed-film-embed${bgUrl ? ' has-film-bg' : ''}" href="${href}">` +
            (bgUrl ? `<div class="feed-film-embed-bg" aria-hidden="true"><img src="${e(bgUrl)}" alt="" loading="lazy" decoding="async"></div>` : '') +
            `<div class="feed-film-embed-poster">` +
                (mv.poster_url ? `<img src="${e(mv.poster_url)}" alt="" width="68" height="102" loading="lazy" decoding="async">` : `<span class="feed-movie-ph is-embed">🎬</span>`) +
            `</div>` +
            `<div class="feed-film-embed-meta">` +
                `<span class="feed-film-embed-eyebrow">${e(STR.feedFilmLabel)}</span>` +
                `<strong>${e(mv.title)}</strong>` +
                `<div class="feed-film-embed-sub">` +
                    (mv.year ? `<span>${e(mv.year)}</span>` : '') +
                    (r.rating ? `<span class="feed-film-embed-rating">★ ${Number(r.rating)}/10</span>` : '') +
                `</div>` +
                `<span class="feed-film-embed-cta">${e(STR.feedInspectFilm)} →</span>` +
            `</div>` +
            `</a>`;
    }

    function feedGifEmbedMarkup(gifUrl) {
        if (!gifUrl || !VERIFIED_GIF_URL_RE.test(gifUrl)) return '';
        return `<div class="feed-gif-embed">` +
            `<img src="${e(gifUrl)}" alt="GIF" loading="lazy" decoding="async">` +
            `<span class="feed-gif-badge">${gifBadgeLabel(gifUrl)}</span>` +
            `</div>`;
    }

    function reviewCardMarkup(r, {origin = 'detail', hasUsername = false, basePath = '/feed'} = {}) {
        const avatar = `/static/avatars/${e(r.avatar_id || 'cat-luna')}.svg`;
        const replies = Array.isArray(r.replies) ? r.replies : [];
        const isFeed = origin === 'feed';
        const hasFilm = isFeed && Boolean(r.movie && r.movie.tmdb_id);
        const hasGif = isFeed && Boolean(r.gif_url && VERIFIED_GIF_URL_RE.test(r.gif_url));
        const mood = isFeed ? detectTopicMood(r) : null;
        const shortThought = isFeed && !hasFilm && !hasGif && String(r.body || '').trim().length <= 120;
        const menuItems = [];
        if (r.is_mine && origin === 'detail') {
            menuItems.push(`<button type="button" class="review-menu-item" data-edit-my-review="${r.tmdb_id}">${e(STR.edit)}</button>`);
        }
        if (r.is_mine) {
            menuItems.push(`<button type="button" class="review-menu-item is-danger" data-delete-review="${e(r.id)}" data-review-tmdb="${r.tmdb_id ?? ''}">${e(STR.deleteReview)}</button>`);
        }
        if (isSignedIn() && !r.is_mine) {
            menuItems.push(`<button type="button" class="review-menu-item" data-report-type="review" data-report-id="${e(r.id)}" data-report-user="${e(r.username)}">${e(STR.report)}</button>`);
            menuItems.push(`<button type="button" class="review-menu-item is-danger" data-block-user="${e(r.username)}">${e(STR.block.replace('{user}', '@' + r.username))}</button>`);
        }
        const menu = menuItems.length
            ? `<details class="review-more-menu"><summary aria-label="${e(STR.more)}">⋯</summary><div class="review-more-pop">${menuItems.join('')}</div></details>`
            : '';
        const stamp = isFeed ? fmtRelative(r.shared_at || r.created_at) : fmtDate(r.created_at);
        const cardClasses = [
            'review-card',
            isFeed ? 'is-feed-card' : '',
            mood ? mood.cls : '',
            hasFilm ? 'has-film-embed' : ''
        ].filter(Boolean).join(' ');
        const flag = window.MMLCountryFlags ? window.MMLCountryFlags.flagHtml(r.country_code, 'xs') : '';
        const cacheMovie = (r.movie && r.movie.tmdb_id)
            ? {
                tmdb_id: Number(r.movie.tmdb_id),
                title: String(r.movie.title || ''),
                year: r.movie.year ? Number(r.movie.year) : null,
                poster_path: String(r.movie.poster_path || '')
            }
            : (r.tmdb_id ? {tmdb_id: Number(r.tmdb_id), title: String(r.movie_title || ''), year: r.movie_year ? Number(r.movie_year) : null, poster_path: ''} : null);
        postShareCache.set(String(r.id), {
            id: String(r.id),
            username: String(r.username || ''),
            display_name: String(r.display_name || r.username || ''),
            body: String(r.body || ''),
            is_spoiler: Boolean(r.is_spoiler),
            movie: cacheMovie
        });
        return `<article class="${cardClasses}" data-review-card="${e(r.id)}" data-review-author="${e(r.username)}">` +
            `<div class="review-card-head">` +
                `<a class="review-author" href="/u/${e(r.username)}"><img class="review-avatar is-sm" src="${avatar}" alt="" width="34" height="34"><span class="review-author-text"><span class="review-author-name"><strong>${e(r.display_name || r.username)}</strong>${flag}</span><small>@${e(r.username)} · ${e(stamp)}</small></span></a>` +
                `<div class="review-meta-right">` +
                    (mood ? `<span class="feed-topic-badge ${mood.cls}">${e(mood.label)}</span>` : '') +
                    (!isFeed && r.rating ? `<span class="review-rating-pill">★ ${Number(r.rating)}/10</span>` : '') +
                    (r.share_to_feed && origin === 'detail' ? `<span class="review-shared-pill">${e(STR.sharedBadge)}</span>` : '') +
                    menu +
                `</div>` +
            `</div>` +
            renderBody(r.body, r.is_spoiler, 'review:' + r.id, {linkTags: isFeed, shortThought, basePath}) +
            (hasFilm ? feedFilmEmbedMarkup(r) : '') +
            (hasGif ? feedGifEmbedMarkup(r.gif_url) : '') +
            `<div class="review-card-actions">` +
                `<button type="button" class="review-action-btn review-like-btn ${r.liked_by_me ? 'is-liked' : ''}" data-review-like="${e(r.id)}" aria-pressed="${Boolean(r.liked_by_me)}" aria-label="${e(STR.likeLabel)}">` +
                    `<span class="like-heart-stage" aria-hidden="true"><span class="like-ring"></span><span class="like-sparks"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>${HEART_SVG}</span>` +
                    `<span class="like-count-roll" data-like-count><span>${Number(r.like_count || 0)}</span></span>` +
                `</button>` +
                `<button type="button" class="review-action-btn" data-toggle-reply-form="${e(r.id)}">💬 ${e(STR.reply)} <span data-reply-count>${Number(r.reply_count ?? replies.length)}</span></button>` +
                `<button type="button" class="review-action-btn review-share-btn" data-share-post="${e(r.id)}" aria-label="${e(STR.sharePost)}" title="${e(STR.sharePost)}"><span class="send-plane" aria-hidden="true">${PLANE_SVG}</span><span>${e(STR.sharePost)}</span></button>` +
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
        const isFounder = Boolean(communityLimits.is_founder);
        const reviewMax = communityLimits.review_max_length || 1000;
        return `<form class="review-composer" data-review-form="${tmdbId}">` +
            `<div class="review-composer-head"><strong>${e(myReview ? STR.editTitle : STR.writeTitle)}</strong><small>${e(STR.publicNotice)}</small></div>` +
            `<div class="review-rate-row"><span class="review-field-label">${e(STR.ratingOpt)}</span><div class="review-rating-strip">${pills}<button type="button" class="review-rate-pill is-clear" data-review-rate="" aria-label="${e(STR.clearRating)}">×</button></div><input type="hidden" name="rating" value="${e(chosenRating)}"></div>` +
            `<div class="review-textarea-wrap"><textarea name="body" rows="3"${isFounder ? ` data-founder-unlimited="1" data-max-chars="${reviewMax}"` : ` maxlength="${reviewMax}"`} required placeholder="${e(STR.placeholder)}">${e(myReview?.body || '')}</textarea><span class="review-char-hint" data-review-chars>${formatCharCounter((myReview?.body || '').length, reviewMax, isFounder)}</span></div>` +
            `<div class="review-composer-flags">` +
                `<label class="composer-toggle is-spoiler">` +
                    `<span class="composer-toggle-main"><span class="composer-toggle-badge" aria-hidden="true">${SPOILER_SVG}</span><span class="composer-toggle-copy"><strong>${e(STR.markSpoiler)}</strong><small>${e(STR.spoilerSub)}</small></span></span>` +
                    `<input class="composer-switch" type="checkbox" role="switch" name="is_spoiler" ${myReview?.is_spoiler ? 'checked' : ''}>` +
                `</label>` +
                `<label class="composer-toggle is-feed">` +
                    `<span class="composer-toggle-main"><span class="composer-toggle-badge" aria-hidden="true">${FEED_SVG}</span><span class="composer-toggle-copy"><strong>${e(STR.shareToFeed)}</strong><small>${e(STR.shareToFeedSub)}</small></span></span>` +
                    `<input class="composer-switch" type="checkbox" role="switch" name="share_to_feed" ${myReview?.share_to_feed ? 'checked' : ''}>` +
                `</label>` +
            `</div>` +
            `<div class="review-private-gate" data-review-private-gate ${(!profilePublic && myReview?.share_to_feed) ? '' : 'hidden'}>` +
                `<span>${e(STR.needPublicReview)}</span>` +
                `<button type="button" class="secondary-button" data-publish-profile-for-feed>${e(STR.makePublicBtn)}</button>` +
            `</div>` +
            (!ugcAccepted ? `<label class="review-check is-ugc-consent"><input class="composer-checkbox" type="checkbox" name="accept_ugc" required><span>${e(STR.acceptUgcLong)} <a href="/terms">${e(STR.terms)}</a></span></label>` : '') +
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
            updateCommunityLimits(data.community_limits);
            if (typeof data.is_public === 'boolean') {
                profilePublic = data.is_public;
                document.body.dataset.isPublic = profilePublic ? '1' : '0';
            }
            movieSlots.set(tmdbId, {el, data, initialRating, editing: false});
            paintMovieSlot(tmdbId);
        } catch (err) {
            if (!el.isConnected) return;
            el.innerHTML = `<section class="community-reviews-section"><div class="reviews-empty"><p>${e(errMsg(err.code))}</p></div></section>`;
        }
    }

    function selectedFeedFilmMarkup(film) {
        const chosenRating = film?.rating ?? '';
        const pills = Array.from({length: 10}, (_, i) => {
            const v = i + 1;
            const active = Number(chosenRating) === v;
            return `<button type="button" class="review-rate-pill ${active ? 'is-selected' : ''}" data-review-rate="${v}" aria-pressed="${active}">${v}</button>`;
        }).join('');
        return `<div class="feed-selected-film-wrap">` +
            `<div class="feed-selected-film">` +
                (film.poster_url ? `<img src="${e(film.poster_url)}" alt="" width="40" height="60">` : `<span class="feed-movie-ph">🎬</span>`) +
                `<div class="feed-selected-info"><strong>${e(film.title)}</strong>${film.year ? `<small>${e(film.year)}</small>` : ''}</div>` +
                `<button type="button" class="secondary-button is-xs" data-feed-clear-film>${e(STR.feedRemove)} ×</button>` +
            `</div>` +
            `<div class="review-rate-row is-compact"><span class="review-field-label">${e(STR.ratingOpt)}</span><div class="review-rating-strip" role="group">${pills}<button type="button" class="review-rate-pill is-clear" data-review-rate="" aria-label="${e(STR.clearRating)}">×</button></div></div>` +
            `</div>`;
    }

    function selectedFeedGifMarkup(gif) {
        if (!gif || !VERIFIED_GIF_URL_RE.test(gif.url || '')) return '';
        return `<div class="feed-selected-gif">` +
            `<img src="${e(gif.preview_url || gif.url)}" alt="GIF" loading="lazy">` +
            `<span class="feed-gif-badge">${gifBadgeLabel(gif.url)}</span>` +
            `<button type="button" class="feed-gif-remove" data-feed-clear-gif aria-label="${e(STR.feedRemove)}">×</button>` +
            `</div>`;
    }

    function filmDrawerMarkup(recentPicks) {
        const recentHtml = recentPicks.length
            ? `<div class="feed-recent-picks"><span class="feed-recent-label">${e(STR.feedRecentPicks)}:</span>${recentPicks.map(p => `<button type="button" class="feed-recent-chip" data-feed-pick="${p.tmdb_id}">🎬 ${e(p.title)}${p.rating ? ` <b>★${p.rating}</b>` : ''}</button>`).join('')}</div>`
            : '';
        return `<div class="feed-film-drawer" data-feed-film-drawer ${feedFilmDrawerOpen ? '' : 'hidden'}>` +
            `<div class="feed-film-search-wrap">` +
                `<input type="search" class="feed-film-search-input" data-feed-film-search autocomplete="off" maxlength="80" placeholder="${e(STR.feedPickFilmPh)}" aria-label="${e(STR.feedPickFilmPh)}">` +
                `<div class="feed-picker-results" data-feed-picker-results hidden role="listbox"></div>` +
            `</div>${recentHtml}</div>`;
    }

    function feedComposerMarkup(hasUsername, recentPicks, welcomeFirstPost = false) {
        if (!isSignedIn()) {
            return `<section class="feed-composer-card is-guest"><p>${e(STR.feedSignInCta)}</p><a class="secondary-button" href="/account">${e(STR.signInBtn)}</a></section>`;
        }
        if (!hasUsername) {
            return `<section class="feed-composer-card is-guest"><p>${e(STR.needUsername)}</p><a class="secondary-button" href="/account">${e(STR.chooseUserBtn)}</a></section>`;
        }
        if (!profilePublic && !welcomeFirstPost) {
            return `<section class="feed-composer-card is-private-gate" data-feed-private-gate aria-label="${e(STR.needPublicTitle)}">` +
                `<div class="private-gate-head">` +
                    `<span class="private-gate-icon" aria-hidden="true">${LOCK_SVG}</span>` +
                    `<div class="private-gate-copy"><strong>${e(STR.needPublicTitle)}</strong><p>${e(STR.needPublicFeed)}</p></div>` +
                `</div>` +
                `<div class="private-gate-actions">` +
                    `<button type="button" class="add-movie-link" data-publish-profile-for-feed>${e(STR.makePublicBtn)}</button>` +
                    `<a class="secondary-button" href="/account#profile-sharing">${e(STR.profileSettingsBtn)}</a>` +
                `</div>` +
                `<p class="form-error" data-review-error role="alert" hidden></p>` +
                `</section>`;
        }
        const starterHtml = welcomeFirstPost
            ? ''
            : STR.starterTags.map(tag =>
                `<button type="button" class="feed-starter-chip" data-feed-starter-tag="${e(tag)}">+ #${e(tag)}</button>`
            ).join('');
        const headHtml = welcomeFirstPost
            ? `<div class="fp-welcome-head">` +
                `<div class="fp-welcome-copy">` +
                    `<span class="fp-welcome-eyebrow">✦ ${e(STR.fpEyebrow)}</span>` +
                    `<h2>${e(STR.fpTitle)}</h2>` +
                    `<p>${e(STR.fpSub)}</p>` +
                `</div>` +
                `<button type="button" class="fp-welcome-dismiss" data-dismiss-first-post-welcome aria-label="${e(STR.fpDismiss)}" title="${e(STR.fpDismiss)}">×</button>` +
              `</div>`
            : `<div class="review-composer-head"><strong>${e(STR.feedComposeTitle)}</strong><small>${e(STR.feedComposeNotice)}</small></div>`;
        const needsConsent = welcomeFirstPost ? (!profilePublic || !ugcAccepted) : !ugcAccepted;
        const consentText = (welcomeFirstPost && !profilePublic) ? STR.fpConsentPublic : STR.acceptUgcShort;
        const isFounder = Boolean(communityLimits.is_founder);
        const feedMax = communityLimits.feed_max_length || 600;
        return `<section class="feed-composer-card${welcomeFirstPost ? ' is-first-post-welcome' : ''}"${welcomeFirstPost ? ' data-first-post-welcome' : ''} aria-label="${e(welcomeFirstPost ? STR.fpTitle : STR.feedComposeTitle)}">` +
            `<form class="feed-composer-form" data-feed-composer${welcomeFirstPost ? ' data-first-post-mode="1"' : ''}>` +
                headHtml +
                `<input type="hidden" name="tmdb_id" value="${selectedFeedFilm ? selectedFeedFilm.tmdb_id : ''}">` +
                `<input type="hidden" name="rating" value="${selectedFeedFilm && selectedFeedFilm.rating != null ? e(selectedFeedFilm.rating) : ''}">` +
                `<input type="hidden" name="gif_url" value="${selectedFeedGif ? e(selectedFeedGif.url) : ''}">` +
                `<div class="review-textarea-wrap">` +
                    `<textarea name="body" rows="3"${isFounder ? ` data-founder-unlimited="1" data-max-chars="${feedMax}"` : ` maxlength="${feedMax}"`} required placeholder="${e(welcomeFirstPost ? STR.fpPlaceholder : STR.feedPostPh)}"></textarea>` +
                    `<div class="feed-composer-subbar"><div class="feed-starter-tags">${starterHtml}</div><span class="review-char-hint" data-review-chars>${formatCharCounter(0, feedMax, isFounder)}</span></div>` +
                `</div>` +
                `<div class="feed-picker-slot" data-feed-picker-slot>` +
                    (selectedFeedFilm ? selectedFeedFilmMarkup(selectedFeedFilm) : filmDrawerMarkup(recentPicks)) +
                `</div>` +
                `<div class="feed-gif-slot" data-feed-gif-slot>${selectedFeedGif ? selectedFeedGifMarkup(selectedFeedGif) : ''}</div>` +
                (needsConsent ? `<label class="review-check is-ugc-consent"><input class="composer-checkbox" type="checkbox" name="accept_ugc" required><span>${e(consentText)} <a href="/terms" target="_blank" rel="noopener">${e(STR.terms)}</a></span></label>` : '') +
                `<div class="feed-composer-foot">` +
                    `<div class="feed-composer-tools">` +
                        `<button type="button" class="feed-tool-btn ${selectedFeedFilm ? 'is-active' : ''}" data-feed-toggle-film-drawer>🎬 <span>${e(selectedFeedFilm ? STR.feedFilmAttached : STR.feedAddFilmBtn)}</span></button>` +
                        `<button type="button" class="feed-tool-btn" popovertarget="feed-emoji-pop" data-emoji-trigger aria-label="${e(STR.feedEmojiLabel)}" title="${e(STR.feedEmojiLabel)}">😊</button>` +
                        `<button type="button" class="feed-tool-btn ${selectedFeedGif ? 'is-active' : ''}" popovertarget="feed-gif-pop" data-feed-gif-trigger>${e(STR.feedGifBtn)}</button>` +
                        `<div id="feed-gif-pop" popover="auto" class="feed-picker-popover is-gif-pop">` +
                            `<div class="feed-gif-pop-head"><input type="search" class="feed-gif-search-input" data-feed-gif-search autocomplete="off" maxlength="60" placeholder="${e(STR.feedGifPh)}" aria-label="${e(STR.feedGifPh)}"><span class="feed-gif-credit">${e(STR.feedGifHint)}</span></div>` +
                            `<div class="feed-gif-grid" data-feed-gif-results><p class="feed-picker-state">${e(STR.feedGifLoading)}</p></div>` +
                        `</div>` +
                        `<label class="composer-toggle is-spoiler is-compact"><span class="composer-toggle-main">${SPOILER_SVG}<span>${e(STR.markSpoiler)}</span></span><input class="composer-switch is-sm" type="checkbox" role="switch" name="is_spoiler"></label>` +
                    `</div>` +
                    `<button type="submit"${welcomeFirstPost ? ' class="fp-welcome-submit"' : ''}>${e(welcomeFirstPost ? STR.fpSubmit : STR.feedPostBtn)}</button>` +
                `</div>` +
                `<p class="form-error" data-review-error role="alert" hidden></p>` +
            `</form>` +
            `</section>`;
    }

    function applyFeedFilmSelection(form, film) {
        if (!form) return;
        selectedFeedFilm = film;
        feedFilmDrawerOpen = false;
        const idInput = form.querySelector('input[name="tmdb_id"]');
        if (idInput) idInput.value = film ? String(film.tmdb_id) : '';
        const libRating = film && film.rating != null ? String(film.rating) : '';
        const rateInput = form.querySelector('input[name="rating"]');
        if (rateInput) rateInput.value = libRating;
        const slot = form.querySelector('[data-feed-picker-slot]');
        if (slot) {
            slot.innerHTML = film ? selectedFeedFilmMarkup(film) : filmDrawerMarkup(recentFeedPicks);
        }
        const toggleBtn = form.querySelector('[data-feed-toggle-film-drawer]');
        if (toggleBtn) {
            toggleBtn.classList.toggle('is-active', Boolean(film));
            const lbl = toggleBtn.querySelector('span');
            if (lbl) lbl.textContent = film ? STR.feedFilmAttached : STR.feedAddFilmBtn;
        }
        const errEl = form.querySelector('[data-review-error]');
        if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
        if (film) form.querySelector('textarea[name="body"]')?.focus();
    }

    function applyFeedGifSelection(form, gif) {
        if (!form) return;
        selectedFeedGif = gif;
        const input = form.querySelector('input[name="gif_url"]');
        if (input) input.value = gif ? gif.url : '';
        const slot = form.querySelector('[data-feed-gif-slot]');
        if (slot) slot.innerHTML = gif ? selectedFeedGifMarkup(gif) : '';
        const btn = form.querySelector('[data-feed-gif-trigger]');
        if (btn) btn.classList.toggle('is-active', Boolean(gif));
    }

    async function loadGifResults(query) {
        const box = document.querySelector('[data-feed-gif-results]');
        if (!box) return;
        box.innerHTML = `<p class="feed-picker-state">${e(STR.feedGifLoading)}</p>`;
        const seq = ++gifSearchSeq;
        try {
            const qs = new URLSearchParams({lang});
            if (query) qs.set('q', query);
            const data = await apiGet('/api/gif/search?' + qs.toString());
            if (seq !== gifSearchSeq || !box.isConnected) return;
            if (!data.configured) {
                box.innerHTML = `<p class="feed-picker-state">${e(STR.feedGifUnconfigured)}</p>`;
                return;
            }
            const credit = document.querySelector('#feed-gif-pop .feed-gif-credit');
            if (credit && data.provider) {
                credit.textContent = `${String(data.provider).toUpperCase()} · PG-13`;
            }
            const items = Array.isArray(data.items) ? data.items : [];
            if (!items.length) {
                box.innerHTML = `<p class="feed-picker-state">${e(STR.feedGifEmpty)}</p>`;
                return;
            }
            items.forEach(item => feedGifCandidates.set(item.id, item));
            box.innerHTML = items.map(item =>
                `<button type="button" class="feed-gif-option" data-feed-pick-gif="${e(item.id)}" aria-label="${e(item.title || 'GIF')}">` +
                    `<img src="${e(item.preview_url || item.url)}" alt="${e(item.title || 'GIF')}" loading="lazy" decoding="async">` +
                `</button>`
            ).join('');
        } catch (_) {
            if (seq === gifSearchSeq && box.isConnected) {
                box.innerHTML = `<p class="feed-picker-state">${e(STR.err.cloud_unavailable)}</p>`;
            }
        }
    }

    function activeFilterBannerMarkup(activeTag, activeMovie, basePath) {
        if (activeTag) {
            return `<div class="feed-active-filter">` +
                `<span><strong>#${e(activeTag)}</strong> · ${e(STR.filterTagBanner.replace('#{tag}', '#' + activeTag))}</span>` +
                `<button type="button" class="secondary-button is-xs" data-feed-clear-filter>${e(STR.filterClear)} ×</button>` +
                `</div>`;
        }
        if (activeMovie && activeMovie.tmdb_id) {
            const movieHref = activeMovie.local_id ? `/movie/${activeMovie.local_id}` : `/catalog_movie/${activeMovie.tmdb_id}`;
            return `<div class="feed-active-filter is-movie-filter">` +
                `<div class="feed-active-filter-movie">` +
                    (activeMovie.poster_url ? `<img src="${e(activeMovie.poster_url)}" alt="" width="28" height="42">` : `<span class="feed-movie-ph is-xs">🎬</span>`) +
                    `<span><strong>${e(activeMovie.title)}</strong><small>${e(STR.filterMovieBanner.replace('{title}', activeMovie.title))}</small></span>` +
                `</div>` +
                `<div class="feed-active-filter-actions">` +
                    `<a class="secondary-button is-xs" href="${movieHref}">${e(STR.filterOpenMovie)}</a>` +
                    `<button type="button" class="secondary-button is-xs" data-feed-clear-filter>${e(STR.filterClear)} ×</button>` +
                `</div>` +
                `</div>`;
        }
        return '';
    }

    function trendsRailMarkup(trends, activeTag, activeMovieId, basePath) {
        const tagList = (Array.isArray(trends?.tags) ? trends.tags : [])
            .map(t => ({tag: String(t?.tag || ''), count: Number(t?.count ?? t?.post_count ?? 0)}))
            .filter(t => t.tag && t.count > 0)
            .slice(0, 5);
        const topicsHtml = tagList.length
            ? tagList.map(t => {
                const norm = normalizeFeedTag(t.tag);
                const active = activeTag && norm === normalizeFeedTag(activeTag);
                const href = feedFilterHref(basePath, {tag: norm});
                const meta = STR.trendsPostCount.replace('{n}', String(t.count));
                return `<a class="feed-trend-topic ${active ? 'is-active' : ''}" href="${e(href)}" data-feed-tag-filter="${e(norm)}">` +
                    `<strong>#${e(t.tag)}</strong><small>${e(meta)}</small>` +
                    `</a>`;
            }).join('')
            : `<p class="feed-trends-empty">${e(STR.trendsTopicsEmpty)}</p>`;

        const movies = (Array.isArray(trends?.movies) ? trends.movies : []).filter(m => Number(m?.post_count ?? m?.count ?? 0) > 0).slice(0, 5);
        const moviesHtml = movies.length
            ? movies.map(m => {
                const active = activeMovieId && Number(activeMovieId) === Number(m.tmdb_id);
                const href = feedFilterHref(basePath, {tmdbId: m.tmdb_id});
                const cnt = Number(m.post_count ?? m.count ?? 0);
                return `<a class="feed-trend-movie ${active ? 'is-active' : ''}" href="${e(href)}" data-feed-movie-filter="${m.tmdb_id}">` +
                    (m.poster_url ? `<img src="${e(m.poster_url)}" alt="" width="34" height="51" loading="lazy">` : `<span class="feed-movie-ph is-xs">🎬</span>`) +
                    `<div class="feed-trend-movie-info"><strong>${e(m.title)}</strong><small>${e(m.year || '')}${cnt ? ` · ${e(STR.trendsPostCount.replace('{n}', String(cnt)))}` : ''}</small></div>` +
                    `</a>`;
            }).join('')
            : `<p class="feed-trends-empty">${e(STR.trendsMoviesEmpty)}</p>`;

        return `<aside class="feed-trends-rail" aria-label="${e(STR.trendsTopics)}">` +
            `<section class="feed-trends-card"><h3>${e(STR.trendsTopics)}</h3><div class="feed-trends-topics">${topicsHtml}</div></section>` +
            `<section class="feed-trends-card"><h3>${e(STR.trendsMovies)}</h3><div class="feed-trends-movies">${moviesHtml}</div></section>` +
            `</aside>`;
    }

    function mobileTrendsStripMarkup(trends, activeTag, activeMovieId, basePath) {
        const tagChips = (Array.isArray(trends?.tags) ? trends.tags : [])
            .map(t => ({tag: String(t?.tag || ''), count: Number(t?.count ?? t?.post_count ?? 0)}))
            .filter(t => t.tag && t.count > 0)
            .slice(0, 5)
            .map(t => {
                const norm = normalizeFeedTag(t.tag);
                const active = activeTag && norm === normalizeFeedTag(activeTag);
                const href = feedFilterHref(basePath, {tag: norm});
                return `<a class="feed-mobile-chip ${active ? 'is-active' : ''}" href="${e(href)}" data-feed-tag-filter="${e(norm)}">#${e(t.tag)} <small>${t.count}</small></a>`;
            });
        const movieChips = (Array.isArray(trends?.movies) ? trends.movies : [])
            .filter(m => Number(m?.post_count ?? m?.count ?? 0) > 0)
            .slice(0, 4)
            .map(m => {
                const active = activeMovieId && Number(activeMovieId) === Number(m.tmdb_id);
                const href = feedFilterHref(basePath, {tmdbId: m.tmdb_id});
                return `<a class="feed-mobile-chip is-film ${active ? 'is-active' : ''}" href="${e(href)}" data-feed-movie-filter="${m.tmdb_id}">🎬 ${e(m.title)}</a>`;
            });
        const all = [...tagChips, ...movieChips];
        return all.length ? `<div class="feed-mobile-trends" aria-label="${e(STR.trendsTopics)}">${all.join('')}</div>` : '';
    }

    function applyFeedFilterState(el, {tag = '', tmdbId = ''} = {}) {
        if (!el) return;
        el.dataset.feedTag = tag;
        el.dataset.feedMovie = tmdbId ? String(tmdbId) : '';
        el.dataset.feedCursor = '';
        const basePath = el.dataset.feedBase || '/feed';
        const nextUrl = feedFilterHref(basePath, {
            q: el.dataset.feedQuery || '',
            tag,
            tmdbId
        });
        try { history.replaceState(history.state, '', nextUrl); } catch (_) {}
        mountSocialFeed(el);
    }

    async function mountSocialFeed(el) {
        activeFeedEl = el;
        ensureEmojiPopover();
        gifLoadedOnce = false;
        const basePath = el.dataset.feedBase || '/feed';
        const query = el.dataset.feedQuery || '';
        const activeTag = normalizeFeedTag(el.dataset.feedTag || '');
        const activeMovieId = el.dataset.feedMovie ? Number(el.dataset.feedMovie) : null;
        const cursor = el.dataset.feedCursor || '';
        el.innerHTML = `<p class="muted">${e(STR.loading)}</p>`;
        try {
            const qs = new URLSearchParams();
            if (query) qs.set('q', query);
            if (activeTag) qs.set('tag', activeTag);
            if (activeMovieId) qs.set('tmdb_id', String(activeMovieId));
            if (cursor) qs.set('cursor', cursor);
            const [data, trendsData, pickerData] = await Promise.all([
                apiGet('/api/reviews/feed' + (qs.toString() ? '?' + qs : '')),
                apiGet('/api/reviews/trends').catch(() => ({tags: [], movies: [], window_days: 7})),
                !cursor && isSignedIn() ? apiGet('/api/reviews/film-picker').catch(() => ({items: []})) : Promise.resolve({items: []})
            ]);
            if (!el.isConnected) return;
            ugcAccepted = Boolean(data.ugc_accepted);
            updateCommunityLimits(data.community_limits);
            if (typeof data.is_public === 'boolean') {
                profilePublic = data.is_public;
                document.body.dataset.isPublic = profilePublic ? '1' : '0';
            }
            recentFeedPicks = Array.isArray(pickerData?.items) ? pickerData.items : [];
            recentFeedPicks.forEach(p => feedPickCandidates.set(Number(p.tmdb_id), p));
            const rows = Array.isArray(data.rows) ? data.rows : [];
            const welcomeFirstPost = !cursor && Boolean(data.has_username) && shouldShowFirstPostWelcome(rows);
            const composer = !cursor ? feedComposerMarkup(Boolean(data.has_username), recentFeedPicks, welcomeFirstPost) : '';
            const filterBanner = activeFilterBannerMarkup(activeTag, data.active_movie || null, basePath);
            const mobileTrends = mobileTrendsStripMarkup(trendsData, activeTag, activeMovieId, basePath);
            const rightRail = trendsRailMarkup(trendsData, activeTag, activeMovieId, basePath);
            let listHtml;
            if (!rows.length) {
                const isFiltered = Boolean(query || activeTag || activeMovieId);
                listHtml = `<div class="social-empty"><h2>${e(isFiltered ? STR.feedNoMatch : STR.feedEmpty)}</h2><p>${e(STR.feedEmptyP)}</p>${isFiltered ? `<button type="button" class="secondary-button" data-feed-clear-filter>${e(STR.filterClear)}</button>` : ''}</div>`;
            } else {
                const cards = rows.map(r =>
                    reviewCardMarkup(r, {origin: 'feed', hasUsername: Boolean(data.has_username), basePath})
                ).join('');
                const nextParams = new URLSearchParams();
                if (basePath === '/social') nextParams.set('view', 'feed');
                if (query) nextParams.set('q', query);
                if (activeTag) nextParams.set('tag', activeTag);
                if (activeMovieId) nextParams.set('tmdb_id', String(activeMovieId));
                if (data.next_cursor) nextParams.set('cursor', b64urlJson(data.next_cursor));
                const nextLink = data.next_cursor
                    ? `<nav class="social-pagination"><a class="secondary-button" href="${e(basePath)}?${e(nextParams.toString())}">${e(STR.nextPage)}</a></nav>`
                    : '';
                listHtml = `<div class="feed-list">${cards}</div>${nextLink}`;
            }
            el.innerHTML = `${mobileTrends}<div class="feed-twitter-layout"><div class="feed-main-col">${composer}${filterBanner}${listHtml}</div>${rightRail}</div>`;
            if (welcomeFirstPost && !el.dataset.fpScrolled) {
                el.dataset.fpScrolled = '1';
                const card = el.querySelector('[data-first-post-welcome]');
                if (card) {
                    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
                    requestAnimationFrame(() => card.scrollIntoView({behavior: reduce ? 'auto' : 'smooth', block: 'start'}));
                }
            }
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
        ensureEmojiPopover();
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

    if (!HAS_NATIVE_POPOVER) {
        document.addEventListener('keydown', ev => {
            if (ev.key === 'Escape') {
                document.querySelectorAll('.feed-picker-popover.is-open').forEach(p => p.classList.remove('is-open'));
            }
        });
    }

    document.addEventListener('click', async event => {
        if (!HAS_NATIVE_POPOVER && !event.target.closest('.feed-picker-popover, [popovertarget]')) {
            document.querySelectorAll('.feed-picker-popover.is-open').forEach(p => p.classList.remove('is-open'));
        }
        const filterLink = event.target.closest('a[data-feed-tag-filter], a[data-feed-movie-filter]');
        if (filterLink && activeFeedEl && activeFeedEl.isConnected && !event.metaKey && !event.ctrlKey && !event.shiftKey && event.button === 0) {
            event.preventDefault();
            if (filterLink.dataset.feedTagFilter) {
                const targetTag = filterLink.dataset.feedTagFilter;
                const same = normalizeFeedTag(activeFeedEl.dataset.feedTag || '') === targetTag;
                applyFeedFilterState(activeFeedEl, {tag: same ? '' : targetTag, tmdbId: ''});
            } else if (filterLink.dataset.feedMovieFilter) {
                const targetMovie = filterLink.dataset.feedMovieFilter;
                const same = String(activeFeedEl.dataset.feedMovie || '') === targetMovie;
                applyFeedFilterState(activeFeedEl, {tag: '', tmdbId: same ? '' : targetMovie});
            }
            return;
        }
        const btn = event.target.closest('button');
        if (!btn) return;
        if (btn.hasAttribute('data-dismiss-first-post-welcome')) {
            dismissFirstPostWelcome();
            if (activeFeedEl && activeFeedEl.isConnected) {
                mountSocialFeed(activeFeedEl);
            }
            return;
        }
        if (btn.hasAttribute('data-feed-clear-filter') && activeFeedEl && activeFeedEl.isConnected) {
            applyFeedFilterState(activeFeedEl, {tag: '', tmdbId: ''});
            return;
        }
        if (btn.hasAttribute('data-emoji-trigger')) {
            ensureEmojiPopover();
            activeEmojiTextarea = btn.closest('form')?.querySelector('textarea[name="body"]') || null;
            if (!HAS_NATIVE_POPOVER) togglePopoverFallback(document.getElementById('feed-emoji-pop'));
            return;
        }
        if (btn.dataset.insertEmoji) {
            if (activeEmojiTextarea && activeEmojiTextarea.isConnected) {
                insertAtCursor(activeEmojiTextarea, btn.dataset.insertEmoji);
            }
            hidePopoverEl(document.getElementById('feed-emoji-pop'));
            return;
        }
        if (btn.dataset.feedStarterTag) {
            const form = btn.closest('form[data-feed-composer]');
            const ta = form?.querySelector('textarea[name="body"]');
            if (ta) {
                const tag = '#' + btn.dataset.feedStarterTag;
                if (!ta.value.toLowerCase().includes(tag.toLowerCase())) {
                    const prefix = ta.value && !/\s$/.test(ta.value) ? ' ' : '';
                    insertAtCursor(ta, prefix + tag + ' ');
                } else {
                    ta.focus();
                }
            }
            return;
        }
        if (btn.hasAttribute('data-feed-toggle-film-drawer')) {
            const form = btn.closest('form[data-feed-composer]');
            if (!form) return;
            if (selectedFeedFilm) {
                applyFeedFilmSelection(form, null);
                feedFilmDrawerOpen = true;
                const drawer = form.querySelector('[data-feed-film-drawer]');
                if (drawer) {
                    drawer.hidden = false;
                    drawer.querySelector('[data-feed-film-search]')?.focus();
                }
                return;
            }
            feedFilmDrawerOpen = !feedFilmDrawerOpen;
            const drawer = form.querySelector('[data-feed-film-drawer]');
            if (drawer) {
                drawer.hidden = !feedFilmDrawerOpen;
                if (feedFilmDrawerOpen) drawer.querySelector('[data-feed-film-search]')?.focus();
            }
            return;
        }
        if (btn.hasAttribute('data-feed-gif-trigger')) {
            const pop = document.getElementById('feed-gif-pop');
            if (!HAS_NATIVE_POPOVER) togglePopoverFallback(pop);
            if (!gifLoadedOnce) {
                gifLoadedOnce = true;
                loadGifResults('');
            }
            setTimeout(() => pop?.querySelector('[data-feed-gif-search]')?.focus(), 30);
            return;
        }
        if (btn.dataset.feedPickGif) {
            const gif = feedGifCandidates.get(btn.dataset.feedPickGif);
            const form = btn.closest('form[data-feed-composer]') || document.querySelector('form[data-feed-composer]');
            if (gif && form) applyFeedGifSelection(form, gif);
            hidePopoverEl(document.getElementById('feed-gif-pop'));
            return;
        }
        if (btn.hasAttribute('data-feed-clear-gif')) {
            applyFeedGifSelection(btn.closest('form[data-feed-composer]'), null);
            return;
        }
        if (btn.hasAttribute('data-publish-profile-for-feed')) {
            if (!isSignedIn()) { location.assign('/account'); return; }
            const origText = btn.textContent;
            btn.disabled = true;
            btn.textContent = STR.makePublicBusy;
            const gateCard = btn.closest('[data-feed-private-gate], form[data-review-form]');
            const errEl = gateCard?.querySelector('[data-review-error]');
            if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
            try {
                const res = await apiPost('/api/account/publish-profile', {consent: '1'});
                if (res && res.is_public) {
                    profilePublic = true;
                    document.body.dataset.isPublic = '1';
                    document.querySelectorAll('[data-review-private-gate]').forEach(el => { el.hidden = true; });
                    document.dispatchEvent(new CustomEvent('mml-invalidate-prefetch'));
                    showToast(STR.tProfilePublished);
                    if (activeFeedEl && activeFeedEl.isConnected) {
                        await mountSocialFeed(activeFeedEl);
                    }
                }
            } catch (err) {
                const msg = errMsg(err.code);
                if (errEl) { errEl.textContent = msg; errEl.hidden = false; }
                showToast(msg);
            } finally {
                if (btn.isConnected) {
                    btn.disabled = false;
                    btn.textContent = origText;
                }
            }
            return;
        }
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
            const tw = box.querySelector('[data-spoiler-translate]');
            if (tw) {
                tw.hidden = revealed;
                if (revealed) {
                    const tb = tw.querySelector('[data-translated-box]');
                    const tbtn = tw.querySelector('[data-translate-post]');
                    if (tb) tb.hidden = true;
                    if (tbtn) {
                        tbtn.setAttribute('aria-expanded', 'false');
                        const lbl = tbtn.querySelector('[data-translate-label]');
                        if (lbl) lbl.textContent = trUi().cta;
                    }
                }
            }
            btn.textContent = revealed ? ('⚠ ' + STR.spoilerCurtain) : STR.hideSpoiler;
            return;
        }
        if (btn.dataset.translatePost) {
            const key = btn.dataset.translatePost;
            const wrap = btn.closest('[data-translate-wrap]');
            const box = wrap?.querySelector('[data-translated-box]');
            const lbl = btn.querySelector('[data-translate-label]');
            const src = translateSourceCache.get(key);
            if (!wrap || !box || !src) return;
            const ui = trUi();
            const target = activeUiLang();
            if (btn.getAttribute('aria-expanded') === 'true') {
                box.hidden = true;
                btn.setAttribute('aria-expanded', 'false');
                if (lbl) lbl.textContent = ui.cta;
                return;
            }
            const cacheKey = `${target}\n${src.text}`;
            const cached = translateResultCache.get(cacheKey);
            if (cached) {
                if (cached.same) {
                    wrap.hidden = true;
                    return;
                }
                const badge = translateBadgeText(ui, cached.detected_lang, target);
                box.innerHTML = `<p class="review-translated-meta">🌐 ${e(badge)}</p><p class="review-translated-text">${formatBodyHtml(cached.translated, { linkTags: src.linkTags, basePath: src.basePath })}</p>`;
                box.hidden = false;
                btn.setAttribute('aria-expanded', 'true');
                if (lbl) lbl.textContent = ui.hide;
                return;
            }
            if (btn.disabled) return;
            btn.disabled = true;
            if (lbl) lbl.textContent = ui.loading;
            try {
                const res = await apiPost('/api/reviews/translate', { text: src.text, target });
                const entry = { translated: String(res?.translated || ''), same: Boolean(res?.same), detected_lang: String(res?.detected_lang || '') };
                if (entry.translated) {
                    if (translateResultCache.size > 300) translateResultCache.clear();
                    translateResultCache.set(cacheKey, entry);
                    if (entry.same) {
                        wrap.hidden = true;
                        toast(ui.same);
                    } else {
                        const badge = translateBadgeText(ui, entry.detected_lang, target);
                        box.innerHTML = `<p class="review-translated-meta">🌐 ${e(badge)}</p><p class="review-translated-text">${formatBodyHtml(entry.translated, { linkTags: src.linkTags, basePath: src.basePath })}</p>`;
                        box.hidden = false;
                        btn.setAttribute('aria-expanded', 'true');
                        if (lbl) lbl.textContent = ui.hide;
                    }
                } else {
                    if (lbl) lbl.textContent = ui.cta;
                    toast(ui.err);
                }
            } catch (_) {
                if (lbl) lbl.textContent = ui.cta;
                toast(ui.err);
            } finally {
                if (btn.isConnected) btn.disabled = false;
            }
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
        if (btn.dataset.sharePost) {
            openSharePostDialog(btn.dataset.sharePost, btn);
            return;
        }
        if (btn.dataset.reviewLike) {
            if (!isSignedIn()) { location.assign('/account'); return; }
            if (btn.dataset.likeBusy === '1') return;
            btn.dataset.likeBusy = '1';
            const prevLiked = btn.getAttribute('aria-pressed') === 'true';
            const nextLiked = !prevLiked;
            const cntEl = btn.querySelector('[data-like-count]');
            const prevCount = Number(cntEl?.textContent || 0);
            const optimisticCount = Math.max(0, prevCount + (nextLiked ? 1 : -1));
            btn.classList.toggle('is-liked', nextLiked);
            btn.setAttribute('aria-pressed', String(nextLiked));
            rollLikeCount(cntEl, optimisticCount, nextLiked);
            playLikeBurst(btn, nextLiked);
            try {
                const res = await apiPost('/api/reviews/like', {review_id: btn.dataset.reviewLike});
                const finalLiked = Boolean(res.liked);
                const finalCount = Number(res.like_count ?? optimisticCount);
                btn.classList.toggle('is-liked', finalLiked);
                btn.setAttribute('aria-pressed', String(finalLiked));
                if (finalCount !== optimisticCount) {
                    rollLikeCount(cntEl, finalCount, finalCount > optimisticCount);
                }
            } catch (err) {
                btn.classList.toggle('is-liked', prevLiked);
                btn.setAttribute('aria-pressed', String(prevLiked));
                rollLikeCount(cntEl, prevCount, !nextLiked);
                showToast(errMsg(err.code));
            } finally {
                delete btn.dataset.likeBusy;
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
            const isWelcome = form.dataset.firstPostMode === '1';
            const errEl = form.querySelector('[data-review-error]');
            if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
            const fd = new FormData(form);
            const rawId = String(fd.get('tmdb_id') || '').trim();
            const tmdbId = rawId ? Number(rawId) : null;
            const ratingRaw = String(fd.get('rating') || '').trim();
            const gifRaw = String(fd.get('gif_url') || '').trim();
            const submitBtn = form.querySelector('[type="submit"]');
            const origSubmitText = submitBtn?.textContent || '';
            if (submitBtn) {
                submitBtn.disabled = true;
                if (isWelcome) submitBtn.textContent = STR.fpPublishing;
            }
            try {
                if (isWelcome && !profilePublic) {
                    const pub = await apiPost('/api/account/publish-profile', {consent: '1'});
                    if (!pub || !pub.is_public) throw {code: 'public_profile_required'};
                    profilePublic = true;
                    document.body.dataset.isPublic = '1';
                }
                await apiPost('/api/reviews/feed-post', {
                    tmdb_id: tmdbId && Number.isSafeInteger(tmdbId) ? tmdbId : null,
                    body: String(fd.get('body') || ''),
                    is_spoiler: fd.has('is_spoiler'),
                    rating: tmdbId && ratingRaw ? Number(ratingRaw) : null,
                    gif_url: gifRaw || null,
                    accept_ugc: ugcAccepted || fd.has('accept_ugc')
                });
                ugcAccepted = true;
                markFirstPostState('posted');
                ackFirstPostServer();
                selectedFeedFilm = null;
                selectedFeedGif = null;
                feedFilmDrawerOpen = false;
                document.dispatchEvent(new CustomEvent('mml-invalidate-prefetch'));
                showToast(isWelcome ? STR.fpPublishedToast : STR.feedPostedToast);
                if (activeFeedEl && activeFeedEl.isConnected) {
                    activeFeedEl.dataset.feedCursor = '';
                    await mountSocialFeed(activeFeedEl);
                }
            } catch (err) {
                const msg = errMsg(err?.code);
                if (errEl) { errEl.textContent = msg; errEl.hidden = false; }
                showToast(msg);
            } finally {
                if (submitBtn?.isConnected) {
                    submitBtn.disabled = false;
                    submitBtn.textContent = origSubmitText;
                }
            }
            return;
        }
        if (form.dataset.reviewForm) {
            event.preventDefault();
            const tmdbId = Number(form.dataset.reviewForm);
            const errEl = form.querySelector('[data-review-error]');
            if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
            const fd = new FormData(form);
            if (fd.has('share_to_feed') && !profilePublic) {
                const gate = form.querySelector('[data-review-private-gate]');
                if (gate) gate.hidden = false;
                if (errEl) { errEl.textContent = STR.err.public_profile_required; errEl.hidden = false; }
                showToast(STR.err.public_profile_required);
                return;
            }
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
            const isFounder = event.target.dataset.founderUnlimited === '1';
            const max = Number(event.target.dataset.maxChars || (event.target.maxLength > 0 ? event.target.maxLength : 0)) || 1000;
            const c = event.target.closest('form')?.querySelector('[data-review-chars]');
            if (c) c.textContent = formatCharCounter(event.target.value.length, max, isFounder);
            return;
        }
        if (event.target.matches?.('[data-feed-gif-search]')) {
            clearTimeout(gifSearchTimer);
            const q = event.target.value.trim();
            gifSearchTimer = setTimeout(() => loadGifResults(q), 260);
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

    document.addEventListener('change', event => {
        if (event.target.matches?.('form[data-review-form] input[name="share_to_feed"]')) {
            const form = event.target.closest('form[data-review-form]');
            const gate = form?.querySelector('[data-review-private-gate]');
            if (gate) gate.hidden = !(event.target.checked && !profilePublic);
            if (!event.target.checked) {
                const errEl = form?.querySelector('[data-review-error]');
                if (errEl && errEl.textContent === STR.err.public_profile_required) {
                    errEl.hidden = true;
                    errEl.textContent = '';
                }
            }
        }
    });

    /* ----------------------------------------------------------------------
       Twitter/X-style Multi-Select Share Sheet + Paper Plane Send
       ---------------------------------------------------------------------- */
    const SEARCH_SVG = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="5.8"/><path d="m13.5 13.5 4 4"/></svg>';
    const CHECK_SVG = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10.5l3.5 3.5 7.5-8"/></svg>';
    const SHARE_NODES_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.59 13.51 15.42 17.49M15.41 6.51 8.59 10.49"/></svg>';
    const LINK_SVG = '<svg class="share-copy-clip" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg><svg class="share-copy-check" viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10.5l3.5 3.5 7.5-8"/></svg>';
    const WHATSAPP_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" stroke="none" d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.816 9.816 0 0 0 12.04 2m.01 1.67c2.2 0 4.26.86 5.82 2.42a8.225 8.225 0 0 1 2.41 5.83c0 4.54-3.7 8.23-8.24 8.23-1.48 0-2.93-.39-4.19-1.15l-.3-.18-3.12.82.83-3.04-.19-.31a8.18 8.18 0 0 1-1.26-4.38c.01-4.54 3.7-8.24 8.24-8.24M8.53 7.33c-.16 0-.43.06-.66.31-.22.25-.87.85-.87 2.07 0 1.22.89 2.4 1.01 2.56.13.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.46-.6 1.67-1.18.21-.58.21-1.07.14-1.18-.06-.1-.22-.16-.47-.29-.25-.12-1.46-.72-1.69-.8-.22-.08-.39-.12-.55.12-.17.25-.64.8-.79.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.12-.14.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.55-1.34-.76-1.84-.2-.48-.4-.42-.55-.43h-.47Z"/></svg>';
    const TELEGRAM_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 4.5 3.6 11.2c-1.2.5-1.2 1.2-.2 1.5l4.4 1.4 1.7 5.2c.2.6.1.8.8.8.5 0 .8-.2 1.1-.5l2.1-2.1 4.4 3.3c.8.5 1.4.2 1.6-.8L22.4 6c.3-1.2-.5-1.8-1.4-1.5ZM9.6 13.7l8.5-5.3c.4-.2.8-.1.5.2l-7 6.3-.3 3.1-1.4-4.3Z" fill="currentColor" stroke="none"/></svg>';

    let activeSharePost = null;
    let activeShareTrigger = null;
    let shareFriendsCache = [];
    let shareSelectedHandles = new Set();
    let shareSentHandles = new Set();
    let shareSending = false;

    function shareDmErrorText(code) {
        if (code === 'dm_mutual_required') return STR.shareErrMutual;
        if (code === 'dm_closed') return STR.shareErrClosed;
        if (code === 'blocked_user') return STR.shareErrBlocked;
        if (code === 'not_found' || code === 'invalid_username') return STR.shareErrNotFound;
        if (code === 'setup_required') return STR.shareErrSetup;
        return errMsg(code);
    }

    function buildShareDmBody(post, note) {
        const cleanNote = String(note || '').replace(/\s+/g, ' ').trim().slice(0, 240);
        let head;
        if (post.is_spoiler) {
            head = _tt('📌 @{user}’s post (contains spoilers)', {user: post.username});
        } else {
            const safeSnippet = String(post.body || '')
                .replace(/https?:\/\/\S+|www\.\S+/gi, '')
                .replace(/\s+/g, ' ')
                .trim()
                .slice(0, 240);
            head = safeSnippet
                ? `📌 @${post.username}: “${safeSnippet}”`
                : _tt('📌 @{user} shared a film', {user: post.username});
        }
        return (cleanNote ? `${head}\n\n${cleanNote}` : head).slice(0, 980);
    }

    function buildExternalShareInfo(post) {
        const url = post.movie && post.movie.tmdb_id
            ? `https://myshelf.cloud/movie/${post.movie.tmdb_id}`
            : (post.username ? `https://myshelf.cloud/u/${post.username}` : 'https://myshelf.cloud/feed');
        const excerpt = post.is_spoiler
            ? _tt('@{user} shared a post on MyMovieList (contains spoilers)', {user: post.username})
            : String(post.body || '').replace(/\s+/g, ' ').trim().slice(0, 180);
        const text = post.is_spoiler
            ? excerpt
            : (excerpt ? `@${post.username}: “${excerpt}” — MyMovieList` : `MyMovieList · @${post.username}`);
        return {url, text};
    }

    function openExternalShareUrl(url) {
        if (document.documentElement.dataset.androidApp === '1') {
            location.assign(url);
        } else {
            window.open(url, '_blank', 'noopener,noreferrer');
        }
    }

    async function copyTextSafe(text) {
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(text);
                return true;
            }
        } catch (_) {}
        try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.className = 'sr-only';
            document.body.append(ta);
            ta.select();
            document.execCommand('copy');
            ta.remove();
            return true;
        } catch (_) {
            return false;
        }
    }

    function ensureShareDialog() {
        let dlg = document.getElementById('share-post-dialog');
        if (dlg) return dlg;
        dlg = document.createElement('dialog');
        dlg.id = 'share-post-dialog';
        dlg.className = 'share-dm-dialog';
        dlg.setAttribute('closedby', 'any');
        dlg.setAttribute('aria-labelledby', 'share-dm-title');
        dlg.innerHTML =
            `<div class="share-dm-shell">` +
                `<div class="share-dm-grab" aria-hidden="true"><span></span></div>` +
                `<h1 id="share-dm-title" class="sr-only">${e(STR.shareTitle)}</h1>` +
                `<div class="share-dm-search-row">` +
                    `<div class="share-dm-search-pill">` +
                        `<span class="share-dm-search-ico" aria-hidden="true">${SEARCH_SVG}</span>` +
                        `<input type="search" class="share-dm-search-input" data-share-search maxlength="32" autocomplete="off" placeholder="${e(STR.shareSearchPh)}" autofocus>` +
                    `</div>` +
                    `<button type="button" class="share-dm-close" data-share-close aria-label="${e(STR.close)}">×</button>` +
                `</div>` +
                `<div class="share-dm-context" data-share-preview hidden></div>` +
                `<p class="share-dm-error" data-share-error role="alert" hidden></p>` +
                `<div class="share-dm-list" data-share-list><p class="share-dm-state">${e(STR.shareLoading)}</p></div>` +
                `<footer class="share-dm-footer">` +
                    `<div class="share-dm-quickbar" data-share-quickbar>` +
                        `<button type="button" class="share-quick-item" data-share-ext="native"><span class="share-quick-circle is-light" aria-hidden="true">${SHARE_NODES_SVG}</span><span>${e(STR.shareActionNative)}</span></button>` +
                        `<button type="button" class="share-quick-item" data-share-ext="copy"><span class="share-quick-circle is-light share-copy-circle" aria-hidden="true">${LINK_SVG}</span><span data-share-copy-label>${e(STR.shareActionCopy)}</span></button>` +
                        `<button type="button" class="share-quick-item" data-share-ext="whatsapp"><span class="share-quick-circle is-wa" aria-hidden="true">${WHATSAPP_SVG}</span><span>${e(STR.shareActionWa)}</span></button>` +
                        `<button type="button" class="share-quick-item" data-share-ext="telegram"><span class="share-quick-circle is-tg" aria-hidden="true">${TELEGRAM_SVG}</span><span>${e(STR.shareActionTg)}</span></button>` +
                    `</div>` +
                    `<div class="share-dm-sendbar" data-share-sendbar hidden>` +
                        `<input type="text" class="share-dm-note-input" data-share-note maxlength="240" autocomplete="off" placeholder="${e(STR.shareNotePh)}">` +
                        `<button type="button" class="share-dm-send-btn" data-share-submit>` +
                            `<span class="send-plane" aria-hidden="true">${PLANE_SVG}</span>` +
                            `<span class="send-swap"><span class="send-label-idle" data-share-submit-label>${e(STR.send)}</span><span class="send-label-done" aria-hidden="true">${e(STR.sentDone)}</span></span>` +
                        `</button>` +
                    `</div>` +
                `</footer>` +
            `</div>`;
        document.body.append(dlg);

        // Fallback light-dismiss for browsers without <dialog closedby="any">
        if (!('closedBy' in HTMLDialogElement.prototype)) {
            const isOutside = ev => {
                const r = dlg.getBoundingClientRect();
                return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
            };
            let pressedOut = false;
            dlg.addEventListener('pointerdown', ev => { pressedOut = isOutside(ev); });
            dlg.addEventListener('pointerup', ev => { if (pressedOut && isOutside(ev)) dlg.close(); });
        }
        dlg.addEventListener('close', () => {
            dlg.returnValue = '';
            activeSharePost = null;
            activeShareTrigger = null;
            shareSelectedHandles.clear();
            shareSending = false;
        });
        dlg.querySelector('[data-share-close]')?.addEventListener('click', () => dlg.close());
        dlg.querySelector('[data-share-search]')?.addEventListener('input', () => renderShareFriendsList(dlg));
        return dlg;
    }

    function syncShareFooter(dlg) {
        const count = shareSelectedHandles.size;
        const quickbar = dlg.querySelector('[data-share-quickbar]');
        const sendbar = dlg.querySelector('[data-share-sendbar]');
        const submitBtn = dlg.querySelector('[data-share-submit]');
        const submitLbl = dlg.querySelector('[data-share-submit-label]');
        if (quickbar) quickbar.hidden = count > 0;
        if (sendbar) sendbar.hidden = count === 0;
        if (submitLbl) {
            submitLbl.textContent = count > 1 ? STR.shareSendCount.replace('{n}', String(count)) : STR.send;
        }
        if (submitBtn && !shareSending) {
            delete submitBtn.dataset.done;
            submitBtn.disabled = count === 0;
            const p = submitBtn.querySelector('.send-plane');
            if (p) p.getAnimations?.().forEach(a => a.cancel());
        }
    }

    function renderShareFriendsList(dlg) {
        const listEl = dlg.querySelector('[data-share-list]');
        if (!listEl) return;
        const rawQuery = String(dlg.querySelector('[data-share-search]')?.value || '').trim().toLowerCase();
        const cleanHandle = rawQuery.replace(/^@+/, '');
        const matches = shareFriendsCache.filter(person => {
            if (!cleanHandle) return true;
            return person.username.includes(cleanHandle) || (person.display_name || '').toLowerCase().includes(cleanHandle);
        });
        const rows = [...matches];
        if (cleanHandle && SHARE_HANDLE_RE.test(cleanHandle) && !rows.some(p => p.username === cleanHandle)) {
            rows.unshift({
                username: cleanHandle,
                display_name: '@' + cleanHandle,
                avatar_id: 'cat-luna',
                subtitle: STR.shareDirectHint
            });
        }
        if (!rows.length) {
            listEl.innerHTML = `<p class="share-dm-state">${e(STR.shareEmpty)}</p>`;
            return;
        }
        listEl.innerHTML = rows.map(person => {
            const selected = shareSelectedHandles.has(person.username);
            const sent = shareSentHandles.has(person.username);
            const av = `/static/avatars/${e(person.avatar_id || 'cat-luna')}.svg`;
            const sub = person.subtitle || ('@' + person.username);
            return `<button type="button" class="share-dm-row${selected ? ' is-selected' : ''}${sent ? ' is-sent' : ''}" role="checkbox" aria-checked="${selected}" data-share-toggle="${e(person.username)}">` +
                `<div class="share-dm-person">` +
                    `<img class="share-dm-avatar" src="${av}" width="42" height="42" alt="">` +
                    `<div class="share-dm-person-copy">` +
                        `<strong>${e(person.display_name || person.username)}</strong>` +
                        `<small>${e(sub)}</small>` +
                    `</div>` +
                `</div>` +
                (sent && !selected
                    ? `<span class="share-row-sent-pill">✓ ${e(STR.sentDone)}</span>`
                    : `<span class="share-check-ring${selected ? ' is-checked' : ''}" aria-hidden="true">${CHECK_SVG}</span>`) +
            `</button>`;
        }).join('');
    }

    async function openSharePostDialog(postId, triggerBtn) {
        if (!isSignedIn()) { location.assign('/account'); return; }
        const post = postShareCache.get(String(postId));
        if (!post) return;
        const dlg = ensureShareDialog();
        activeSharePost = post;
        activeShareTrigger = triggerBtn || null;
        shareSelectedHandles = new Set();
        shareSentHandles = new Set();
        shareSending = false;

        const previewEl = dlg.querySelector('[data-share-preview]');
        if (previewEl) {
            const filmChip = post.movie && post.movie.tmdb_id
                ? `<span class="share-dm-film-tag">🎬 ${e(post.movie.title || 'TMDB #' + post.movie.tmdb_id)}${post.movie.year ? ' (' + e(post.movie.year) + ')' : ''}</span>`
                : '';
            const shortLine = post.is_spoiler
                ? STR.shareSpoilerPreview
                : String(post.body || '').replace(/\s+/g, ' ').trim().slice(0, 90);
            previewEl.innerHTML =
                `<span class="share-dm-context-copy"><strong>@${e(post.username)}</strong>${shortLine ? ' · ' + e(shortLine) : ''}</span>` +
                filmChip;
            previewEl.hidden = false;
        }
        const errEl = dlg.querySelector('[data-share-error]');
        if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
        const searchIn = dlg.querySelector('[data-share-search]');
        const noteIn = dlg.querySelector('[data-share-note]');
        if (searchIn) searchIn.value = '';
        if (noteIn) noteIn.value = '';
        const copyBtn = dlg.querySelector('[data-share-ext="copy"]');
        if (copyBtn) {
            delete copyBtn.dataset.done;
            const cl = copyBtn.querySelector('[data-share-copy-label]');
            if (cl) cl.textContent = STR.shareActionCopy;
        }
        syncShareFooter(dlg);
        const listEl = dlg.querySelector('[data-share-list]');
        if (listEl) listEl.innerHTML = `<p class="share-dm-state">${e(STR.shareLoading)}</p>`;
        if (!dlg.open) dlg.showModal();

        const [threadsRes, followsRes] = await Promise.all([
            apiGet('/api/dm/threads?limit=20').catch(() => ({})),
            apiGet('/api/follows/mine?tab=following&limit=40').catch(() => ({}))
        ]);
        const seen = new Set();
        const combined = [];
        for (const th of (Array.isArray(threadsRes?.threads) ? threadsRes.threads : [])) {
            const u = String(th?.peer?.username || '').toLowerCase();
            if (!u || seen.has(u)) continue;
            seen.add(u);
            combined.push({
                username: u,
                display_name: th.peer.display_name || u,
                avatar_id: th.peer.avatar_id || 'cat-luna',
                subtitle: STR.shareRecentBadge
            });
        }
        const followRows = Array.isArray(followsRes?.rows) ? followsRes.rows : [];
        followRows.sort((a, b) => Number(Boolean(b?.follows_me)) - Number(Boolean(a?.follows_me)));
        for (const f of followRows) {
            const u = String(f?.username || '').toLowerCase();
            if (!u || seen.has(u)) continue;
            seen.add(u);
            combined.push({
                username: u,
                display_name: f.display_name || u,
                avatar_id: f.avatar_id || 'cat-luna',
                subtitle: f.follows_me ? STR.shareMutualBadge : '@' + u
            });
        }
        shareFriendsCache = combined;
        if (dlg.open) renderShareFriendsList(dlg);
    }

    document.addEventListener('click', async event => {
        const dlg = document.getElementById('share-post-dialog');
        if (!dlg || !dlg.open || !activeSharePost) return;

        const toggleRow = event.target.closest?.('[data-share-toggle]');
        if (toggleRow && !shareSending) {
            const u = toggleRow.dataset.shareToggle;
            if (!u) return;
            if (shareSelectedHandles.has(u)) shareSelectedHandles.delete(u);
            else shareSelectedHandles.add(u);
            const errEl = dlg.querySelector('[data-share-error]');
            if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
            renderShareFriendsList(dlg);
            syncShareFooter(dlg);
            return;
        }

        const extBtn = event.target.closest?.('[data-share-ext]');
        if (extBtn) {
            const kind = extBtn.dataset.shareExt;
            const {url, text} = buildExternalShareInfo(activeSharePost);
            if (kind === 'copy') {
                await copyTextSafe(url);
                extBtn.dataset.done = '';
                const cl = extBtn.querySelector('[data-share-copy-label]');
                if (cl) cl.textContent = STR.shareActionCopied;
                showToast(STR.shareCopiedToast);
                setTimeout(() => {
                    if (!extBtn.isConnected) return;
                    delete extBtn.dataset.done;
                    if (cl) cl.textContent = STR.shareActionCopy;
                }, 1600);
            } else if (kind === 'native') {
                if (typeof navigator.share === 'function') {
                    try { await navigator.share({title: 'MyMovieList', text, url}); dlg.close(); } catch (_) {}
                } else {
                    await copyTextSafe(`${text}\n${url}`);
                    showToast(STR.shareCopiedToast);
                }
            } else if (kind === 'whatsapp') {
                openExternalShareUrl(`https://wa.me/?text=${encodeURIComponent(text + ' ' + url)}`);
            } else if (kind === 'telegram') {
                openExternalShareUrl(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`);
            }
            return;
        }

        const submitBtn = event.target.closest?.('[data-share-submit]');
        if (!submitBtn || shareSending || shareSelectedHandles.size === 0) return;
        const targets = [...shareSelectedHandles];
        const errEl = dlg.querySelector('[data-share-error]');
        if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
        const note = dlg.querySelector('[data-share-note]')?.value || '';
        const plane = submitBtn.querySelector('.send-plane');
        shareSending = true;
        submitBtn.disabled = true;
        flyPaperPlane(plane);

        const body = buildShareDmBody(activeSharePost, note);
        const movieFields = (activeSharePost.movie && activeSharePost.movie.tmdb_id)
            ? {
                movie_tmdb_id: activeSharePost.movie.tmdb_id,
                movie_title: activeSharePost.movie.title || '',
                movie_year: activeSharePost.movie.year || null,
                movie_poster_path: activeSharePost.movie.poster_path || ''
            }
            : {};

        const succeeded = [];
        const failed = [];
        for (const username of targets) {
            try {
                await apiPost('/api/dm/send', {username, body, ...movieFields});
                succeeded.push(username);
                shareSentHandles.add(username);
                shareSelectedHandles.delete(username);
            } catch (err) {
                failed.push({username, code: err?.code});
            }
        }

        if (succeeded.length > 0) {
            submitBtn.dataset.done = '';
            showToast(
                succeeded.length === 1
                    ? STR.shareSentToast.replace('{user}', succeeded[0])
                    : STR.shareSentMultiToast.replace('{n}', String(succeeded.length))
            );
            if (activeShareTrigger && activeShareTrigger.isConnected) {
                const cardPlane = activeShareTrigger.querySelector('.send-plane');
                flyPaperPlane(cardPlane);
                setTimeout(() => returnPaperPlane(cardPlane), 640);
            }
        }

        if (failed.length > 0) {
            shareSending = false;
            if (succeeded.length === 0) returnPaperPlane(plane);
            if (errEl) {
                errEl.textContent = `@${failed[0].username}: ${shareDmErrorText(failed[0].code)}`;
                errEl.hidden = false;
            }
            renderShareFriendsList(dlg);
            syncShareFooter(dlg);
            return;
        }

        const noteEl = dlg.querySelector('[data-share-note]');
        if (noteEl) noteEl.value = '';
        renderShareFriendsList(dlg);
        setTimeout(() => {
            shareSending = false;
            if (!dlg.open) return;
            syncShareFooter(dlg);
        }, 1250);
    });

    // ── Inline First-Post Welcome Composer on /feed (Desktop & Android) ──
    function currentOwnerKey() {
        return (document.body.dataset.accountOwner || document.body.dataset.username || '').trim();
    }
    function lsGet(k) { try { return localStorage.getItem(k) || ''; } catch { return ''; } }
    function lsSet(k, v) { try { localStorage.setItem(k, v); } catch {} }
    function lsDel(k) { try { localStorage.removeItem(k); } catch {} }
    function markFirstPostState(val) {
        const owner = currentOwnerKey();
        if (!owner) return;
        lsDel(`mml-first-post-pending:${owner}`);
        const key = `mml-first-post-state:${owner}`;
        if (lsGet(key) === 'posted' && val !== 'posted') return;
        lsSet(key, val);
    }
    function ackFirstPostServer() {
        document.body.dataset.firstPostPending = '0';
        apiPost('/api/account/first-post-ack', {}).catch(() => {});
    }
    function dismissFirstPostWelcome() {
        const owner = currentOwnerKey();
        if (owner) {
            lsSet(`mml-first-post-invite-dismissed:${owner}`, '1');
            lsDel(`mml-first-post-pending:${owner}`);
        }
        ackFirstPostServer();
    }
    function shouldShowFirstPostWelcome(rows) {
        if (!isSignedIn()) return false;
        const owner = currentOwnerKey();
        if (!owner) return false;
        if (lsGet(`mml-first-post-state:${owner}`) === 'posted') {
            if (document.body.dataset.firstPostPending === '1') ackFirstPostServer();
            return false;
        }
        if (lsGet(`mml-first-post-invite-dismissed:${owner}`) === '1') {
            if (document.body.dataset.firstPostPending === '1') ackFirstPostServer();
            return false;
        }
        const me = (document.body.dataset.username || '').trim().toLowerCase();
        if (me && Array.isArray(rows) && rows.some(r => String(r?.username || '').toLowerCase() === me)) {
            markFirstPostState('posted');
            if (document.body.dataset.firstPostPending === '1') ackFirstPostServer();
            return false;
        }
        const serverPending = document.body.dataset.firstPostPending === '1';
        if (serverPending) {
            lsSet(`mml-first-post-pending:${owner}`, '1');
            ackFirstPostServer();
            return true;
        }
        return lsGet(`mml-first-post-pending:${owner}`) === '1';
    }

    window.MyMovieListReviews = {scan};
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan);
    else scan();
    document.addEventListener('mml-soft-nav-done', scan);
})();
