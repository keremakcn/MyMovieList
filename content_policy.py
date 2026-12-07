"""Narrow red-line moderation policy for public community reviews & replies.

Personal library notes are NEVER passed through this module.
Ordinary cinema criticism and mild/contextual slang about fictional characters
are intentionally allowed; only hate speech, severe abuse/threats, explicit
sexual/family profanity red lines, external spam links, and repetition spam
are rejected.
"""

import re
import unicodedata

# Distinct multi-character roots for hate speech, threats, sexual violence,
# and extreme family-targeted profanity (TR & EN). Checked after accent folding,
# repeated-letter collapsing (e.g. "siiikeyim" -> "sikeyim"), and leetspeak.
RED_LINE_ROOTS = (
    # Hate speech / slurs / extremist praise
    "nigger",
    "faggot",
    "hitler",
    "heilhitler",
    "siegheil",
    "whitepower",
    "yahudilereolum",
    "ermenilereolum",
    "kurtlereolum",
    "turklereolum",
    # Self-harm / threats / sexual violence
    "killyourself",
    "kendinioldur",
    "intiharet",
    "tecavuz",
    "pedofil",
    "pedophile",
    # Extreme family/sexual profanity red lines
    "orospucocug",
    "orospucocu",
    "ananisik",
    "baciniisik",
    "bacinisik",
    "gotveren",
    "motherfucker",
    "cocksucker",
)

# Short or exact-boundary red-line tokens so normal words (e.g. "koca",
# "cocuk", "grape", "Nazim", "scunthorpe", "class") are never falsely blocked.
RED_LINE_TOKENS = frozenset(
    (
        "nazi",
        "nazis",
        "nazism",
        "nigga",
        "niggas",
        "kike",
        "chink",
        "spic",
        "wetback",
        "kys",
        "rape",
        "rapist",
        "cunt",
        "cunts",
        "pkk",
        "isid",
        "daesh",
        "isis",
        "orospu",
        "oc",
        "oç",
        "amcik",
        "yarrak",
        "yarak",
        "sikeyim",
        "sikerim",
        "sikim",
        "amk",
        "aq",
    )
)

# Block external spam/phishing links in public community text.
_LINK_RE = re.compile(
    r"(?i)(?:https?://|www\.|t\.me/|discord\.gg/|wa\.me/|bit\.ly/|tinyurl\.com/|"
    r"\b[a-z0-9-]{2,}\.(?:com|net|org|xyz|ru|click|shop|vip|gg|io|me|tv|co)(?:/|\b))"
)
_REPEAT_SPAM_RE = re.compile(r"(.)\1{11,}")
_CONTROL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_LEET = str.maketrans("0134578@$", "oieastbas")


def _normalize_tr_ascii(value: str) -> str:
    folded = (
        value.replace("İ", "i")
        .replace("I", "i")
        .replace("ı", "i")
        .replace("Ş", "s")
        .replace("ş", "s")
        .replace("Ğ", "g")
        .replace("ğ", "g")
        .replace("Ç", "c")
        .replace("ç", "c")
        .replace("Ö", "o")
        .replace("ö", "o")
        .replace("Ü", "u")
        .replace("ü", "u")
    )
    folded = unicodedata.normalize("NFKD", folded).lower()
    return "".join(c for c in folded if not ("\u0300" <= c <= "\u036f"))


def _collapse_repeats(text: str) -> str:
    return re.sub(r"(.)\1+", r"\1", text)


def check_review_text(value: str, *, max_length: int = 1000) -> tuple[bool, str, str]:
    """Validate and check community text.

    Returns ``(ok, code, cleaned_text)`` where ``code`` is ``""`` when allowed or
    one of ``empty_review``, ``too_long``, ``links_not_allowed``,
    ``spam_not_allowed``, ``moderation_blocked``.
    """
    if not isinstance(value, str):
        return False, "empty_review", ""
    cleaned = _CONTROL_RE.sub("", value).replace("\r\n", "\n").replace("\r", "\n")
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned).strip()
    if len(cleaned) < 2:
        return False, "empty_review", cleaned
    if len(cleaned) > max_length:
        return False, "too_long", cleaned
    if _LINK_RE.search(cleaned):
        return False, "links_not_allowed", cleaned
    if _REPEAT_SPAM_RE.search(cleaned):
        return False, "spam_not_allowed", cleaned

    base = _normalize_tr_ascii(cleaned)
    for variant in (base, base.translate(_LEET)):
        # Tokenized check (respects word boundaries so ordinary words survive)
        token_str = re.sub(r"[^a-z0-9]+", " ", variant).strip()
        tokens = token_str.split()
        for tok in tokens:
            collapsed_tok = _collapse_repeats(tok)
            if tok in RED_LINE_TOKENS or collapsed_tok in RED_LINE_TOKENS:
                return False, "moderation_blocked", cleaned
            # Catch obfuscated multi-word roots written with spaces/symbols (e.g. "o.r.o.s.p.u")
        compact = re.sub(r"[^a-z]+", "", variant)
        collapsed = _collapse_repeats(compact)
        for root in RED_LINE_ROOTS:
            c_root = _collapse_repeats(root)
            if root in compact or (len(c_root) >= 6 and c_root in collapsed):
                return False, "moderation_blocked", cleaned
        # Catch spaced single-letter evasion like "a m k" or "o c"
        spaced = re.sub(r"\b([a-z])\s+(?=[a-z]\b)", r"\1", token_str)
        for tok in spaced.split():
            if tok in RED_LINE_TOKENS or _collapse_repeats(tok) in RED_LINE_TOKENS:
                return False, "moderation_blocked", cleaned
    return True, "", cleaned


def review_text_allowed(value: str, *, max_length: int = 1000) -> bool:
    ok, _, _ = check_review_text(value, max_length=max_length)
    return ok


def check_profile_bio(value: str, *, max_length: int = 160) -> tuple[bool, str, str]:
    """Validate optional freeform profile bio (empty is allowed)."""
    if value is None:
        return True, "", ""
    if not isinstance(value, str):
        return False, "invalid_bio", ""
    cleaned = re.sub(r"[\x00-\x1f\x7f]+", " ", value)
    cleaned = unicodedata.normalize("NFC", " ".join(cleaned.split()))
    if not cleaned:
        return True, "", ""
    if len(cleaned) > max_length:
        return False, "too_long", cleaned
    if _LINK_RE.search(cleaned):
        return False, "links_not_allowed", cleaned
    if _REPEAT_SPAM_RE.search(cleaned):
        return False, "spam_not_allowed", cleaned
    base = _normalize_tr_ascii(cleaned)
    for variant in (base, base.translate(_LEET)):
        token_str = re.sub(r"[^a-z0-9]+", " ", variant).strip()
        for tok in token_str.split():
            if tok in RED_LINE_TOKENS or _collapse_repeats(tok) in RED_LINE_TOKENS:
                return False, "moderation_blocked", cleaned
        compact = re.sub(r"[^a-z]+", "", variant)
        collapsed = _collapse_repeats(compact)
        for root in RED_LINE_ROOTS:
            c_root = _collapse_repeats(root)
            if root in compact or (len(c_root) >= 6 and c_root in collapsed):
                return False, "moderation_blocked", cleaned
        spaced = re.sub(r"\b([a-z])\s+(?=[a-z]\b)", r"\1", token_str)
        for tok in spaced.split():
            if tok in RED_LINE_TOKENS or _collapse_repeats(tok) in RED_LINE_TOKENS:
                return False, "moderation_blocked", cleaned
    return True, "", cleaned


def require_clean_bio(value: str, *, max_length: int = 160) -> str:
    ok, code, cleaned = check_profile_bio(value, max_length=max_length)
    if ok:
        return cleaned
    messages = {
        "too_long": f"Keep your bio under {max_length} characters.",
        "links_not_allowed": "External links are not allowed in your bio.",
        "spam_not_allowed": "Please avoid repeated-character spam.",
        "moderation_blocked": "This text violates our community guidelines (hate speech, threats, or severe abuse).",
    }
    raise ValueError(messages.get(code, "Please enter a valid bio."))


def require_clean_review(value: str, *, max_length: int = 1000) -> str:
    ok, code, cleaned = check_review_text(value, max_length=max_length)
    if ok:
        return cleaned
    messages = {
        "empty_review": "Write at least 2 characters before posting.",
        "too_long": f"Keep text under {max_length} characters.",
        "links_not_allowed": "External links are not allowed in community posts.",
        "spam_not_allowed": "Please avoid repeated-character spam.",
        "moderation_blocked": "This text violates our community guidelines (hate speech, threats, or severe abuse).",
    }
    raise ValueError(messages.get(code, "Invalid community text."))
