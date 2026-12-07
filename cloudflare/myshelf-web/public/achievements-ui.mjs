// CSP-safe Cinema Achievements Gallery, Profile Showcase & Unlock Toast UI for MyShelf Web PWA.
import { MAX_SHOWCASE_BADGES } from './achievements-model.mjs';

const SOUND_MUTE_KEY = 'mml_badge_sound_muted';
const CHIME_MOTIFS = {
  bronze: [
    { f: 587.33, t: 0.0, d: 0.58, g: 0.075 },
    { f: 880.0, t: 0.095, d: 0.78, g: 0.07 },
  ],
  silver: [
    { f: 659.25, t: 0.0, d: 0.52, g: 0.07 },
    { f: 830.61, t: 0.085, d: 0.62, g: 0.068 },
    { f: 987.77, t: 0.175, d: 0.88, g: 0.072 },
  ],
  gold: [
    { f: 739.99, t: 0.0, d: 0.55, g: 0.068 },
    { f: 932.33, t: 0.08, d: 0.64, g: 0.068 },
    { f: 1108.73, t: 0.16, d: 0.76, g: 0.072 },
    { f: 1479.98, t: 0.25, d: 1.05, g: 0.068 },
  ],
  secret: [
    { f: 587.33, t: 0.0, d: 0.6, g: 0.064 },
    { f: 830.61, t: 0.09, d: 0.72, g: 0.066 },
    { f: 880.0, t: 0.17, d: 0.84, g: 0.062 },
    { f: 1318.51, t: 0.27, d: 1.15, g: 0.064 },
  ],
};

let sharedAudioCtx = null;
let lastChimeAt = 0;
let audioArmed = false;

export function isAchievementSoundEnabled() {
  try {
    return localStorage.getItem(SOUND_MUTE_KEY) !== '1';
  } catch {
    return true;
  }
}

export function toggleAchievementSound() {
  const next = !isAchievementSoundEnabled();
  try {
    if (next) localStorage.removeItem(SOUND_MUTE_KEY);
    else localStorage.setItem(SOUND_MUTE_KEY, '1');
  } catch {}
  if (next) playAchievementChime('gold', { force: true });
  return next;
}

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    try {
      sharedAudioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
}

export function armAchievementAudio() {
  if (audioArmed || typeof document === 'undefined') return;
  audioArmed = true;
  const wake = () => {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      try { ctx.resume().catch(() => {}); } catch {}
    }
  };
  document.addEventListener('pointerdown', wake, { once: true, passive: true });
  document.addEventListener('keydown', wake, { once: true, passive: true });
}

export function playAchievementChime(tier = 'bronze', { force = false } = {}) {
  if (!force && !isAchievementSoundEnabled()) return false;
  const nowMs = Date.now();
  if (!force && nowMs - lastChimeAt < 420) return false;
  const ctx = getAudioContext();
  if (!ctx) return false;
  lastChimeAt = nowMs;

  const trigger = () => {
    try {
      const t0 = ctx.currentTime + 0.015;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2800, t0);
      filter.Q.setValueAtTime(0.7, t0);
      filter.connect(ctx.destination);

      const notes = CHIME_MOTIFS[tier] || CHIME_MOTIFS.bronze;
      for (const n of notes) {
        const start = t0 + n.t;
        const end = start + n.d;

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.f, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(n.g, start + 0.016);
        gain.gain.exponentialRampToValueAtTime(0.0001, end);
        osc.connect(gain);
        gain.connect(filter);
        osc.start(start);
        osc.stop(end + 0.03);

        const shimmer = ctx.createOscillator();
        const sGain = ctx.createGain();
        shimmer.type = 'triangle';
        shimmer.frequency.setValueAtTime(n.f * 2, start);
        sGain.gain.setValueAtTime(0.0001, start);
        sGain.gain.linearRampToValueAtTime(n.g * 0.18, start + 0.014);
        sGain.gain.exponentialRampToValueAtTime(0.0001, start + n.d * 0.65);
        shimmer.connect(sGain);
        sGain.connect(filter);
        shimmer.start(start);
        shimmer.stop(start + n.d * 0.68);
      }
    } catch {}
  };

  if (ctx.state === 'suspended') {
    try {
      ctx.resume().then(trigger).catch(() => {});
    } catch {}
  } else {
    trigger();
  }
  return true;
}

export function achKey(id, suffix) {
  return 'ach_' + String(id || '').replace(/-/g, '_') + '_' + suffix;
}

export function badgeTitle(id, t) {
  return t(achKey(id, 'title'));
}

export function badgeDesc(id, t) {
  return t(achKey(id, 'desc'));
}

export function tierLabel(tier, t) {
  return t('achTier_' + String(tier || 'bronze'));
}

export function renderAchievementsSection(achievements, { e, t, pinnedIds = [], activeFilter = 'all', isSample = false, signedIn = false } = {}) {
  const items = achievements?.items || [];
  const unlockedCount = achievements?.unlockedCount ?? 0;
  const totalCount = achievements?.totalCount ?? items.length;
  const completionPct = achievements?.completionPct ?? 0;
  const tierCounts = achievements?.tierCounts || { bronze: 0, silver: 0, gold: 0, secret: 0 };
  const pinnedSet = new Set(Array.isArray(pinnedIds) ? pinnedIds : []);
  const ringCircumference = 251;
  const ringDash = Math.round((completionPct / 100) * ringCircumference);

  const filters = [
    { key: 'all', label: `${t('achFilterAll')} (${totalCount})` },
    { key: 'unlocked', label: `${t('achFilterUnlocked')} (${unlockedCount})` },
    { key: 'archive', label: t('achCatArchive') },
    { key: 'craft', label: t('achCatCraft') },
    { key: 'rhythm', label: t('achCatRhythm') },
    { key: 'social', label: t('achCatSocial') },
    { key: 'secret', label: t('achCatSecret') },
  ];

  const visibleItems = items.filter(item => {
    if (activeFilter === 'all') return true;
    if (activeFilter === 'unlocked') return item.unlocked;
    if (activeFilter === 'social') return Boolean(item.social || item.category === 'social');
    return item.category === activeFilter;
  });

  const cardsHtml = visibleItems.length
    ? visibleItems.map(item => {
        const isSecretHidden = Boolean(item.secret && !item.unlocked);
        const isSocialLockedGuest = Boolean(item.social && !item.unlocked && !signedIn);
        const isPinned = Boolean(item.unlocked && pinnedSet.has(item.id));
        const imgSrc = `/assets/badges/${isSecretHidden ? 'secret-locked' : item.id}.svg`;
        const title = isSecretHidden ? t('achSecretLockedTitle') : badgeTitle(item.id, t);
        const desc = isSecretHidden ? t('achSecretLockedDesc') : badgeDesc(item.id, t);
        const tierTxt = tierLabel(item.tier, t);
        const progressMarkup = isSecretHidden
          ? `<div class="ach-secret-hint">${e(t('achSecretMystery'))}</div>`
          : isSocialLockedGuest
            ? `<div class="ach-secret-hint">🔒 ${e(t('achSocialAccountNote'))}</div>`
            : `<div class="ach-progress-wrap">` +
                `<svg class="ach-progress-svg" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">` +
                  `<rect class="ach-progress-track" x="0" y="0" width="100" height="6" rx="3"></rect>` +
                  (item.pct > 0 ? `<rect class="ach-progress-fill is-tier-${item.tier}" x="0" y="0" width="${item.pct}" height="6" rx="3"></rect>` : '') +
                `</svg>` +
                `<span class="ach-progress-meta">${item.unlocked ? `✓ ${e(t('achUnlockedLabel'))}` : `${item.current} / ${item.target}`}</span>` +
              `</div>`;
        const pinBtn = (item.unlocked && !isSample)
          ? `<button type="button" class="ach-pin-btn ${isPinned ? 'is-pinned' : ''}" data-ach-pin="${e(item.id)}" aria-pressed="${isPinned}" title="${e(isPinned ? t('achUnpinProfile') : t('achPinProfile'))}">${isPinned ? '★ ' + e(t('achPinnedLabel')) : '☆ ' + e(t('achPinLabel'))}</button>`
          : '';
        return `<article class="ach-card is-tier-${item.tier} ${item.unlocked ? 'is-unlocked' : 'is-locked'} ${isSecretHidden ? 'is-secret-hidden' : ''} ${isPinned ? 'is-pinned' : ''}" data-ach-id="${e(item.id)}" data-ach-cat="${e(item.category)}" data-ach-unlocked="${item.unlocked ? '1' : '0'}">` +
          `<div class="ach-card-top">` +
            `<span class="ach-tier-pill is-tier-${item.tier}">${e(tierTxt)}</span>` +
            pinBtn +
          `</div>` +
          `<div class="ach-medallion-wrap">` +
            `<img class="ach-medallion" src="${imgSrc}" width="88" height="88" loading="lazy" decoding="async" alt="${e(title)}">` +
          `</div>` +
          `<div class="ach-card-body">` +
            `<h3>${e(title)}</h3>` +
            `<p>${e(desc)}</p>` +
          `</div>` +
          progressMarkup +
        `</article>`;
      }).join('')
    : `<p class="stats-empty-note ach-filter-empty">${e(t('achEmptyFilter'))}</p>`;

  return `<section id="achievements" class="achievements-section" aria-labelledby="ach-gallery-heading">` +
    `<div class="ach-summary-banner">` +
      `<div class="ach-summary-ring">` +
        `<svg class="stats-ring-svg" viewBox="0 0 100 100" role="img" aria-label="${e(unlockedCount + ' / ' + totalCount)}">` +
          `<circle class="stats-ring-track" cx="50" cy="50" r="40" fill="none" stroke-width="8"></circle>` +
          `<circle class="ach-ring-fill" cx="50" cy="50" r="40" fill="none" stroke-width="8" stroke-linecap="round" stroke-dasharray="${ringDash} ${ringCircumference}" transform="rotate(-90 50 50)"></circle>` +
        `</svg>` +
        `<div class="stats-ring-center"><strong>${unlockedCount}/${totalCount}</strong><span>${completionPct}%</span></div>` +
      `</div>` +
      `<div class="ach-summary-copy">` +
        `<div class="eyebrow"><span class="dot"></span>${e(t('achEyebrow'))}</div>` +
        `<h2 id="ach-gallery-heading">${e(t('achGalleryTitle'))}</h2>` +
        `<p>${e(t('achGallerySubtitle'))}</p>` +
        `<div class="ach-tier-pills">` +
          `<span class="ach-tier-stat is-tier-bronze"><strong>${tierCounts.bronze || 0}</strong> ${e(t('achTier_bronze'))}</span>` +
          `<span class="ach-tier-stat is-tier-silver"><strong>${tierCounts.silver || 0}</strong> ${e(t('achTier_silver'))}</span>` +
          `<span class="ach-tier-stat is-tier-gold"><strong>${tierCounts.gold || 0}</strong> ${e(t('achTier_gold'))}</span>` +
          `<span class="ach-tier-stat is-tier-secret"><strong>${tierCounts.secret || 0}</strong> ${e(t('achTier_secret'))}</span>` +
          `<button type="button" class="ach-sound-toggle ${isAchievementSoundEnabled() ? 'is-on' : 'is-off'}" data-ach-sound-toggle aria-pressed="${isAchievementSoundEnabled()}">${isAchievementSoundEnabled() ? '🔊 ' + e(t('achSoundOn')) : '🔇 ' + e(t('achSoundOff'))}</button>` +
        `</div>` +
        (!isSample ? `<p class="ach-pin-hint">★ ${e(t('achPinHint').replace('{max}', String(MAX_SHOWCASE_BADGES)))}</p>` : '') +
      `</div>` +
    `</div>` +
    `<div class="ach-filter-bar" role="tablist" aria-label="${e(t('achGalleryTitle'))}">` +
      filters.map(f =>
        `<button type="button" role="tab" class="ach-filter-btn ${activeFilter === f.key ? 'is-active' : ''}" data-ach-filter="${f.key}" aria-selected="${activeFilter === f.key}">${e(f.label)}</button>`
      ).join('') +
    `</div>` +
    `<div class="ach-grid">${cardsHtml}</div>` +
  `</section>`;
}

export function renderProfileBadgesStrip(showcaseBadges, achievements, { e, t } = {}) {
  const list = Array.isArray(showcaseBadges) ? showcaseBadges : [];
  const unlocked = achievements?.unlockedCount ?? 0;
  const total = achievements?.totalCount ?? 36;
  const chips = list.map(item => {
    const title = badgeTitle(item.id, t);
    const desc = badgeDesc(item.id, t);
    return `<a class="profile-badge-chip is-tier-${item.tier}" href="/stats#achievements" data-route title="${e(title + ' — ' + desc)}">` +
      `<img src="/assets/badges/${e(item.id)}.svg" width="44" height="44" loading="lazy" decoding="async" alt="${e(title)}">` +
      `<span class="profile-badge-chip-meta"><strong>${e(title)}</strong><small>${e(tierLabel(item.tier, t))}</small></span>` +
    `</a>`;
  }).join('');

  return `<section class="settings-panel profile-badges-panel" aria-label="${e(t('achProfileShowcaseTitle'))}">` +
    `<div class="profile-badges-head">` +
      `<div>` +
        `<h2>${e(t('achProfileShowcaseTitle'))}</h2>` +
        `<p>${e(list.length ? t('achProfileShowcaseP') : t('achProfileShowcaseEmpty'))}</p>` +
      `</div>` +
      `<a class="button secondary small" href="/stats#achievements" data-route>✦ ${unlocked}/${total} · ${e(t('achViewAll'))} →</a>` +
    `</div>` +
    (list.length ? `<div class="profile-badges-strip">${chips}</div>` : '') +
  `</section>`;
}

let toastQueue = [];
let toastActive = false;

export function showAchievementUnlockToast(newlyUnlocked, { e, t, onOpenGallery } = {}) {
  const list = Array.isArray(newlyUnlocked) ? newlyUnlocked.filter(Boolean) : [];
  if (!list.length || typeof document === 'undefined') return;
  toastQueue.push(...list.slice(0, 4));
  if (toastActive) return;

  const ensureStack = () => {
    let stack = document.getElementById('ach-toast-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'ach-toast-stack';
      stack.className = 'ach-toast-stack';
      stack.setAttribute('aria-live', 'polite');
      stack.setAttribute('role', 'status');
      document.body.append(stack);
    }
    return stack;
  };

  const pump = () => {
    if (!toastQueue.length) {
      toastActive = false;
      return;
    }
    toastActive = true;
    const item = toastQueue.shift();
    const stack = ensureStack();
    const title = badgeTitle(item.id, t);
    const desc = badgeDesc(item.id, t);
    const tierTxt = tierLabel(item.tier, t);

    const card = document.createElement('div');
    card.className = `ach-unlock-toast is-tier-${item.tier}`;
    card.innerHTML =
      `<img class="ach-unlock-toast-icon" src="/assets/badges/${e(item.id)}.svg" width="54" height="54" alt="">` +
      `<div class="ach-unlock-toast-copy">` +
        `<div class="ach-unlock-toast-eyebrow">✦ ${e(t('achToastUnlocked'))} · <span>${e(tierTxt)}</span></div>` +
        `<strong>${e(title)}</strong>` +
        `<p>${e(desc)}</p>` +
      `</div>` +
      `<button type="button" class="ach-unlock-toast-close" aria-label="${e(t('close'))}">×</button>`;

    const dismiss = () => {
      if (card.dataset.closing) return;
      card.dataset.closing = '1';
      card.classList.remove('is-visible');
      window.setTimeout(() => {
        card.remove();
        pump();
      }, 260);
    };

    card.querySelector('.ach-unlock-toast-close')?.addEventListener('click', ev => {
      ev.stopPropagation();
      dismiss();
    });
    card.addEventListener('click', () => {
      dismiss();
      if (typeof onOpenGallery === 'function') onOpenGallery();
    });

    stack.append(card);
    playAchievementChime(item.tier);
    requestAnimationFrame(() => card.classList.add('is-visible'));
    window.setTimeout(dismiss, 5200);
  };

  pump();
}
