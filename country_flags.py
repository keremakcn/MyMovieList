"""Optional ISO 3166-1 alpha-2 country catalog and crisp inline SVG flag badges.

Flags are rendered as self-contained 3:2 inline SVGs (no external network requests,
no inline style attributes, and crisp on Windows where flag emojis render as letters).
"""

import re
from markupsafe import Markup, escape

COUNTRY_CODE_RE = re.compile(r"^[A-Z]{2}$")

# (ISO code, English name, Turkish name)
COUNTRIES = (
    ("TR", "Turkey", "Türkiye"),
    ("US", "United States", "Amerika Birleşik Devletleri"),
    ("GB", "United Kingdom", "Birleşik Krallık"),
    ("DE", "Germany", "Almanya"),
    ("FR", "France", "Fransa"),
    ("IT", "Italy", "İtalya"),
    ("ES", "Spain", "İspanya"),
    ("NL", "Netherlands", "Hollanda"),
    ("BE", "Belgium", "Belçika"),
    ("CH", "Switzerland", "İsviçre"),
    ("AT", "Austria", "Avusturya"),
    ("SE", "Sweden", "İsveç"),
    ("NO", "Norway", "Norveç"),
    ("DK", "Denmark", "Danimarka"),
    ("FI", "Finland", "Finlandiya"),
    ("PL", "Poland", "Polonya"),
    ("CZ", "Czechia", "Çekya"),
    ("GR", "Greece", "Yunanistan"),
    ("PT", "Portugal", "Portekiz"),
    ("IE", "Ireland", "İrlanda"),
    ("UA", "Ukraine", "Ukrayna"),
    ("RU", "Russia", "Rusya"),
    ("RO", "Romania", "Romanya"),
    ("BG", "Bulgaria", "Bulgaristan"),
    ("HU", "Hungary", "Macaristan"),
    ("HR", "Croatia", "Hırvatistan"),
    ("RS", "Serbia", "Sırbistan"),
    ("AZ", "Azerbaijan", "Azerbaycan"),
    ("GE", "Georgia", "Gürcistan"),
    ("KZ", "Kazakhstan", "Kazakistan"),
    ("CY", "Cyprus", "Kıbrıs"),
    ("CA", "Canada", "Kanada"),
    ("MX", "Mexico", "Meksika"),
    ("BR", "Brazil", "Brezilya"),
    ("AR", "Argentina", "Arjantin"),
    ("CL", "Chile", "Şili"),
    ("CO", "Colombia", "Kolombiya"),
    ("JP", "Japan", "Japonya"),
    ("KR", "South Korea", "Güney Kore"),
    ("CN", "China", "Çin"),
    ("TW", "Taiwan", "Tayvan"),
    ("IN", "India", "Hindistan"),
    ("ID", "Indonesia", "Endonezya"),
    ("TH", "Thailand", "Tayland"),
    ("VN", "Vietnam", "Vietnam"),
    ("PH", "Philippines", "Filipinler"),
    ("AU", "Australia", "Avustralya"),
    ("NZ", "New Zealand", "Yeni Zelanda"),
    ("IL", "Israel", "İsrail"),
    ("SA", "Saudi Arabia", "Suudi Arabistan"),
    ("AE", "United Arab Emirates", "Birleşik Arap Emirlikleri"),
    ("EG", "Egypt", "Mısır"),
    ("MA", "Morocco", "Fas"),
    ("ZA", "South Africa", "Güney Afrika"),
    ("NG", "Nigeria", "Nijerya"),
    ("PK", "Pakistan", "Pakistan"),
    ("IR", "Iran", "İran"),
    ("IQ", "Iraq", "Irak"),
)

COUNTRY_NAMES = {code: {"en": en, "tr": tr} for code, en, tr in COUNTRIES}
COUNTRY_CODES = frozenset(COUNTRY_NAMES)

# Clean geometric 24x16 SVG inner shapes (strict-CSP safe: attributes only, zero style="").
FLAG_SVGS = {
    "TR": '<rect width="24" height="16" fill="#E30A17"/><circle cx="10" cy="8" r="4.2" fill="#FFF"/><circle cx="11.1" cy="8" r="3.35" fill="#E30A17"/><polygon points="15.2,8 16.6,8.5 15.8,9.7 15.8,8.2 17.1,7.5 15.7,7.5 15.2,6.2 14.8,7.5 13.4,7.5 14.5,8.3 14.1,9.7" fill="#FFF"/>',
    "US": '<rect width="24" height="16" fill="#B22234"/><rect y="2" width="24" height="2" fill="#FFF"/><rect y="6" width="24" height="2" fill="#FFF"/><rect y="10" width="24" height="2" fill="#FFF"/><rect y="14" width="24" height="2" fill="#FFF"/><rect width="11" height="9" fill="#3C3B6E"/><circle cx="2.5" cy="2.3" r=".7" fill="#FFF"/><circle cx="5.5" cy="2.3" r=".7" fill="#FFF"/><circle cx="8.5" cy="2.3" r=".7" fill="#FFF"/><circle cx="4" cy="4.5" r=".7" fill="#FFF"/><circle cx="7" cy="4.5" r=".7" fill="#FFF"/><circle cx="2.5" cy="6.7" r=".7" fill="#FFF"/><circle cx="5.5" cy="6.7" r=".7" fill="#FFF"/><circle cx="8.5" cy="6.7" r=".7" fill="#FFF"/>',
    "GB": '<rect width="24" height="16" fill="#012169"/><path d="M0,0 L24,16 M24,0 L0,16" stroke="#FFF" stroke-width="3"/><path d="M0,0 L24,16 M24,0 L0,16" stroke="#C8102E" stroke-width="1.4"/><path d="M12,0 V16 M0,8 H24" stroke="#FFF" stroke-width="4.6"/><path d="M12,0 V16 M0,8 H24" stroke="#C8102E" stroke-width="2.6"/>',
    "DE": '<rect width="24" height="5.4" fill="#111"/><rect y="5.3" width="24" height="5.4" fill="#DD0000"/><rect y="10.7" width="24" height="5.3" fill="#FFCE00"/>',
    "FR": '<rect width="8" height="16" fill="#0055A4"/><rect x="8" width="8" height="16" fill="#FFF"/><rect x="16" width="8" height="16" fill="#EF4135"/>',
    "IT": '<rect width="8" height="16" fill="#009246"/><rect x="8" width="8" height="16" fill="#FFF"/><rect x="16" width="8" height="16" fill="#CE2B37"/>',
    "ES": '<rect width="24" height="16" fill="#AA151B"/><rect y="4" width="24" height="8" fill="#F1BF00"/><rect x="5" y="6" width="3" height="4" rx=".6" fill="#AA151B"/>',
    "NL": '<rect width="24" height="5.4" fill="#AE1C28"/><rect y="5.3" width="24" height="5.4" fill="#FFF"/><rect y="10.7" width="24" height="5.3" fill="#21468B"/>',
    "BE": '<rect width="8" height="16" fill="#111"/><rect x="8" width="8" height="16" fill="#FAE042"/><rect x="16" width="8" height="16" fill="#ED2939"/>',
    "CH": '<rect width="24" height="16" fill="#D52B1E"/><rect x="10.2" y="3.5" width="3.6" height="9" fill="#FFF"/><rect x="7.5" y="6.2" width="9" height="3.6" fill="#FFF"/>',
    "AT": '<rect width="24" height="5.4" fill="#ED2939"/><rect y="5.3" width="24" height="5.4" fill="#FFF"/><rect y="10.7" width="24" height="5.3" fill="#ED2939"/>',
    "SE": '<rect width="24" height="16" fill="#006AA7"/><rect x="7" width="3.2" height="16" fill="#FECC00"/><rect y="6.4" width="24" height="3.2" fill="#FECC00"/>',
    "NO": '<rect width="24" height="16" fill="#BA0C2F"/><rect x="6.4" width="4.4" height="16" fill="#FFF"/><rect y="5.8" width="24" height="4.4" fill="#FFF"/><rect x="7.5" width="2.2" height="16" fill="#00205B"/><rect y="6.9" width="24" height="2.2" fill="#00205B"/>',
    "DK": '<rect width="24" height="16" fill="#C60C30"/><rect x="7.2" width="2.8" height="16" fill="#FFF"/><rect y="6.6" width="24" height="2.8" fill="#FFF"/>',
    "FI": '<rect width="24" height="16" fill="#FFF"/><rect x="6.8" width="3.6" height="16" fill="#003580"/><rect y="6.2" width="24" height="3.6" fill="#003580"/>',
    "PL": '<rect width="24" height="8" fill="#FFF"/><rect y="8" width="24" height="8" fill="#DC143C"/>',
    "CZ": '<rect width="24" height="8" fill="#FFF"/><rect y="8" width="24" height="8" fill="#D7141A"/><polygon points="0,0 11,8 0,16" fill="#11457E"/>',
    "GR": '<rect width="24" height="16" fill="#0D5EAF"/><rect y="2" width="24" height="1.8" fill="#FFF"/><rect y="5.6" width="24" height="1.8" fill="#FFF"/><rect y="9.2" width="24" height="1.8" fill="#FFF"/><rect y="12.8" width="24" height="1.8" fill="#FFF"/><rect width="9.5" height="9" fill="#0D5EAF"/><rect x="3.9" width="1.7" height="9" fill="#FFF"/><rect y="3.6" width="9.5" height="1.7" fill="#FFF"/>',
    "PT": '<rect width="9.5" height="16" fill="#006600"/><rect x="9.5" width="14.5" height="16" fill="#FF0000"/><circle cx="9.5" cy="8" r="3" fill="#FFCC00"/><circle cx="9.5" cy="8" r="1.8" fill="#FF0000"/>',
    "IE": '<rect width="8" height="16" fill="#169B62"/><rect x="8" width="8" height="16" fill="#FFF"/><rect x="16" width="8" height="16" fill="#FF883E"/>',
    "UA": '<rect width="24" height="8" fill="#005BBB"/><rect y="8" width="24" height="8" fill="#FFD500"/>',
    "RU": '<rect width="24" height="5.4" fill="#FFF"/><rect y="5.3" width="24" height="5.4" fill="#0039A6"/><rect y="10.7" width="24" height="5.3" fill="#D52B1E"/>',
    "RO": '<rect width="8" height="16" fill="#002B7F"/><rect x="8" width="8" height="16" fill="#FCD116"/><rect x="16" width="8" height="16" fill="#CE1126"/>',
    "BG": '<rect width="24" height="5.4" fill="#FFF"/><rect y="5.3" width="24" height="5.4" fill="#00966E"/><rect y="10.7" width="24" height="5.3" fill="#D62612"/>',
    "HU": '<rect width="24" height="5.4" fill="#CD2A3E"/><rect y="5.3" width="24" height="5.4" fill="#FFF"/><rect y="10.7" width="24" height="5.3" fill="#436F4D"/>',
    "HR": '<rect width="24" height="5.4" fill="#FF0000"/><rect y="5.3" width="24" height="5.4" fill="#FFF"/><rect y="10.7" width="24" height="5.3" fill="#171796"/><rect x="10" y="5.5" width="4" height="4.8" fill="#FF0000"/><rect x="11" y="6.5" width="1" height="1" fill="#FFF"/><rect x="12" y="7.5" width="1" height="1" fill="#FFF"/>',
    "RS": '<rect width="24" height="5.4" fill="#C6363C"/><rect y="5.3" width="24" height="5.4" fill="#0C4076"/><rect y="10.7" width="24" height="5.3" fill="#FFF"/><rect x="6.5" y="5.2" width="3.2" height="4.8" rx=".8" fill="#C6363C" stroke="#F1C40F" stroke-width=".6"/>',
    "AZ": '<rect width="24" height="5.4" fill="#00B5E2"/><rect y="5.3" width="24" height="5.4" fill="#EF3340"/><rect y="10.7" width="24" height="5.3" fill="#509E2F"/><circle cx="11.4" cy="8" r="2" fill="#FFF"/><circle cx="12" cy="8" r="1.5" fill="#EF3340"/><circle cx="13.8" cy="8" r=".7" fill="#FFF"/>',
    "GE": '<rect width="24" height="16" fill="#FFF"/><rect x="10.5" width="3" height="16" fill="#FF0000"/><rect y="6.5" width="24" height="3" fill="#FF0000"/><rect x="4.5" y="2.3" width="1.2" height="2.4" fill="#FF0000"/><rect x="3.9" y="2.9" width="2.4" height="1.2" fill="#FF0000"/><rect x="18.3" y="2.3" width="1.2" height="2.4" fill="#FF0000"/><rect x="17.7" y="2.9" width="2.4" height="1.2" fill="#FF0000"/><rect x="4.5" y="11.3" width="1.2" height="2.4" fill="#FF0000"/><rect x="3.9" y="11.9" width="2.4" height="1.2" fill="#FF0000"/><rect x="18.3" y="11.3" width="1.2" height="2.4" fill="#FF0000"/><rect x="17.7" y="11.9" width="2.4" height="1.2" fill="#FF0000"/>',
    "KZ": '<rect width="24" height="16" fill="#00AFCA"/><circle cx="12.5" cy="7.5" r="2.6" fill="#FEC50C"/><path d="M9,11.5 Q12.5,10 16,11.5" stroke="#FEC50C" stroke-width="1.2" fill="none"/><rect x="1.5" y="1.5" width="1.4" height="13" fill="#FEC50C"/>',
    "CY": '<rect width="24" height="16" fill="#FFF"/><path d="M8,9 Q11,5 16,6.5 Q14.5,9.5 11.5,10 Z" fill="#D57800"/><path d="M8.5,11.8 Q12,13.5 15.5,11.8" stroke="#4E5B31" stroke-width="1.1" fill="none"/>',
    "CA": '<rect width="6" height="16" fill="#FF0000"/><rect x="6" width="12" height="16" fill="#FFF"/><rect x="18" width="6" height="16" fill="#FF0000"/><polygon points="12,3.5 13.2,6.5 15.5,6.2 14,8.6 15,10 12.6,9.8 12.6,12.5 11.4,12.5 11.4,9.8 9,10 10,8.6 8.5,6.2 10.8,6.5" fill="#FF0000"/>',
    "MX": '<rect width="8" height="16" fill="#006847"/><rect x="8" width="8" height="16" fill="#FFF"/><rect x="16" width="8" height="16" fill="#CE1126"/><circle cx="12" cy="8" r="1.8" fill="#8B5A2B"/>',
    "BR": '<rect width="24" height="16" fill="#009C3B"/><polygon points="12,2 21.5,8 12,14 2.5,8" fill="#FFDF00"/><circle cx="12" cy="8" r="3.4" fill="#002776"/><path d="M8.8,7.4 Q12,6.5 15.2,8.4" stroke="#FFF" stroke-width=".9" fill="none"/>',
    "AR": '<rect width="24" height="5.4" fill="#74ACDF"/><rect y="5.3" width="24" height="5.4" fill="#FFF"/><rect y="10.7" width="24" height="5.3" fill="#74ACDF"/><circle cx="12" cy="8" r="1.7" fill="#F6B40E"/>',
    "CL": '<rect width="24" height="8" fill="#FFF"/><rect y="8" width="24" height="8" fill="#D52B1E"/><rect width="8" height="8" fill="#0039A6"/><circle cx="4" cy="4" r="1.4" fill="#FFF"/>',
    "CO": '<rect width="24" height="8" fill="#FCD116"/><rect y="8" width="24" height="4" fill="#003893"/><rect y="12" width="24" height="4" fill="#CE1126"/>',
    "JP": '<rect width="24" height="16" fill="#FFF"/><circle cx="12" cy="8" r="4.5" fill="#BC002D"/>',
    "KR": '<rect width="24" height="16" fill="#FFF"/><circle cx="12" cy="8" r="3.8" fill="#CD2E3A"/><path d="M8.2,8 A3.8,3.8 0 0,0 15.8,8 A1.9,1.9 0 0,1 12,8 A1.9,1.9 0 0,0 8.2,8 Z" fill="#0047A0"/><path d="M4,4.5 L6.2,2.5 M17.8,2.5 L20,4.5 M4,11.5 L6.2,13.5 M17.8,13.5 L20,11.5" stroke="#111" stroke-width="1.2"/>',
    "CN": '<rect width="24" height="16" fill="#DE2910"/><polygon points="4.5,3 5.2,5 7.2,5 5.6,6.1 6.2,8 4.5,6.8 2.8,8 3.4,6.1 1.8,5 3.8,5" fill="#FFDE00"/><circle cx="9" cy="2.8" r=".7" fill="#FFDE00"/><circle cx="10.2" cy="4.6" r=".7" fill="#FFDE00"/><circle cx="10.2" cy="6.8" r=".7" fill="#FFDE00"/><circle cx="9" cy="8.6" r=".7" fill="#FFDE00"/>',
    "TW": '<rect width="24" height="16" fill="#FE0000"/><rect width="12" height="8" fill="#000095"/><circle cx="6" cy="4" r="2.2" fill="#FFF"/>',
    "IN": '<rect width="24" height="5.4" fill="#FF9933"/><rect y="5.3" width="24" height="5.4" fill="#FFF"/><rect y="10.7" width="24" height="5.3" fill="#138808"/><circle cx="12" cy="8" r="1.8" fill="none" stroke="#000080" stroke-width=".8"/>',
    "ID": '<rect width="24" height="8" fill="#CE1126"/><rect y="8" width="24" height="8" fill="#FFF"/>',
    "TH": '<rect width="24" height="2.7" fill="#A51931"/><rect y="2.7" width="24" height="2.6" fill="#FFF"/><rect y="5.3" width="24" height="5.4" fill="#2D2A4A"/><rect y="10.7" width="24" height="2.6" fill="#FFF"/><rect y="13.3" width="24" height="2.7" fill="#A51931"/>',
    "VN": '<rect width="24" height="16" fill="#DA251D"/><polygon points="12,3.5 13.1,6.9 16.7,6.9 13.8,9 14.9,12.4 12,10.3 9.1,12.4 10.2,9 7.3,6.9 10.9,6.9" fill="#FFFF00"/>',
    "PH": '<rect width="24" height="8" fill="#0038A8"/><rect y="8" width="24" height="8" fill="#CE1126"/><polygon points="0,0 10.5,8 0,16" fill="#FFF"/><circle cx="3.8" cy="8" r="1.8" fill="#FCD116"/>',
    "AU": '<rect width="24" height="16" fill="#00008B"/><rect width="11" height="7.5" fill="#012169"/><path d="M0,0 L11,7.5 M11,0 L0,7.5" stroke="#FFF" stroke-width="1.4"/><path d="M5.5,0 V7.5 M0,3.75 H11" stroke="#FFF" stroke-width="2.4"/><path d="M5.5,0 V7.5 M0,3.75 H11" stroke="#C8102E" stroke-width="1.2"/><circle cx="5.5" cy="12" r="1.4" fill="#FFF"/><circle cx="17.5" cy="4.5" r=".9" fill="#FFF"/><circle cx="20.5" cy="7.5" r=".9" fill="#FFF"/><circle cx="17.5" cy="11.5" r=".9" fill="#FFF"/><circle cx="15" cy="8" r=".8" fill="#FFF"/>',
    "NZ": '<rect width="24" height="16" fill="#00247D"/><rect width="11" height="7.5" fill="#012169"/><path d="M0,0 L11,7.5 M11,0 L0,7.5" stroke="#FFF" stroke-width="1.4"/><path d="M5.5,0 V7.5 M0,3.75 H11" stroke="#FFF" stroke-width="2.4"/><path d="M5.5,0 V7.5 M0,3.75 H11" stroke="#C8102E" stroke-width="1.2"/><circle cx="17.5" cy="4.2" r="1" fill="#CC142B" stroke="#FFF" stroke-width=".4"/><circle cx="20.5" cy="7.5" r="1" fill="#CC142B" stroke="#FFF" stroke-width=".4"/><circle cx="17.5" cy="12" r="1.1" fill="#CC142B" stroke="#FFF" stroke-width=".4"/><circle cx="15" cy="7.8" r=".9" fill="#CC142B" stroke="#FFF" stroke-width=".4"/>',
    "IL": '<rect width="24" height="16" fill="#FFF"/><rect y="2" width="24" height="2.2" fill="#0038B8"/><rect y="11.8" width="24" height="2.2" fill="#0038B8"/><polygon points="12,5.3 14.4,9.5 9.6,9.5" fill="none" stroke="#0038B8" stroke-width=".9"/><polygon points="12,10.7 14.4,6.5 9.6,6.5" fill="none" stroke="#0038B8" stroke-width=".9"/>',
    "SA": '<rect width="24" height="16" fill="#006C35"/><rect x="5" y="5.5" width="14" height="2.2" rx="1" fill="#FFF"/><rect x="6" y="10.2" width="12" height="1.2" rx=".6" fill="#FFF"/>',
    "AE": '<rect x="6.5" width="17.5" height="5.4" fill="#00732F"/><rect x="6.5" y="5.3" width="17.5" height="5.4" fill="#FFF"/><rect x="6.5" y="10.7" width="17.5" height="5.3" fill="#111"/><rect width="6.5" height="16" fill="#FF0000"/>',
    "EG": '<rect width="24" height="5.4" fill="#CE1126"/><rect y="5.3" width="24" height="5.4" fill="#FFF"/><rect y="10.7" width="24" height="5.3" fill="#111"/><circle cx="12" cy="8" r="1.4" fill="#C09300"/>',
    "MA": '<rect width="24" height="16" fill="#C1272D"/><polygon points="12,4.5 13,7.3 16,7.3 13.6,9 14.5,11.8 12,10.1 9.5,11.8 10.4,9 8,7.3 11,7.3" fill="none" stroke="#006233" stroke-width="1.1"/>',
    "ZA": '<rect width="24" height="8" fill="#E03C31"/><rect y="8" width="24" height="8" fill="#001489"/><path d="M0,0 L10,8 L0,16 M10,8 H24" fill="none" stroke="#FFF" stroke-width="4.4"/><path d="M0,0 L10,8 L0,16 M10,8 H24" fill="none" stroke="#007749" stroke-width="2.6"/><polygon points="0,3.2 6,8 0,12.8" fill="#111" stroke="#FFB81C" stroke-width="1"/>',
    "NG": '<rect width="8" height="16" fill="#008751"/><rect x="8" width="8" height="16" fill="#FFF"/><rect x="16" width="8" height="16" fill="#008751"/>',
    "PK": '<rect width="6.5" height="16" fill="#FFF"/><rect x="6.5" width="17.5" height="16" fill="#01411C"/><circle cx="15" cy="8" r="3.6" fill="#FFF"/><circle cx="16.2" cy="7.3" r="3.1" fill="#01411C"/><circle cx="17.8" cy="6.2" r=".9" fill="#FFF"/>',
    "IR": '<rect width="24" height="5.4" fill="#239F40"/><rect y="5.3" width="24" height="5.4" fill="#FFF"/><rect y="10.7" width="24" height="5.3" fill="#DA0000"/><circle cx="12" cy="8" r="1.5" fill="#DA0000"/>',
    "IQ": '<rect width="24" height="5.4" fill="#CE1126"/><rect y="5.3" width="24" height="5.4" fill="#FFF"/><rect y="10.7" width="24" height="5.3" fill="#111"/><rect x="8" y="7.1" width="8" height="1.8" rx=".6" fill="#007A3D"/>',
}


def normalize_country_code(value):
    if value is None:
        return ""
    if not isinstance(value, str):
        raise ValueError("Choose a valid country.")
    code = value.strip().upper()
    if not code:
        return ""
    if not COUNTRY_CODE_RE.fullmatch(code):
        raise ValueError("Choose a valid country.")
    return code


_COUNTRY_LOCALIZED = {
    "TR": {"es": "Turquía", "de": "Türkei", "pt": "Turquia", "fr": "Turquie", "it": "Turchia", "sv": "Turkiet"},
    "US": {"es": "Estados Unidos", "de": "Vereinigte Staaten", "pt": "Estados Unidos", "fr": "États-Unis", "it": "Stati Uniti", "sv": "USA"},
    "GB": {"es": "Reino Unido", "de": "Vereinigtes Königreich", "pt": "Reino Unido", "fr": "Royaume-Uni", "it": "Regno Unito", "sv": "Storbritannien"},
    "DE": {"es": "Alemania", "de": "Deutschland", "pt": "Alemanha", "fr": "Allemagne", "it": "Germania", "sv": "Tyskland"},
    "FR": {"es": "Francia", "de": "Frankreich", "pt": "França", "fr": "France", "it": "Francia", "sv": "Frankrike"},
    "IT": {"es": "Italia", "de": "Italien", "pt": "Itália", "fr": "Italie", "it": "Italia", "sv": "Italien"},
    "ES": {"es": "España", "de": "Spanien", "pt": "Espanha", "fr": "Espagne", "it": "Spagna", "sv": "Spanien"},
    "NL": {"es": "Países Bajos", "de": "Niederlande", "pt": "Países Baixos", "fr": "Pays-Bas", "it": "Paesi Bassi", "sv": "Nederländerna"},
    "BE": {"es": "Bélgica", "de": "Belgien", "pt": "Bélgica", "fr": "Belgique", "it": "Belgio", "sv": "Belgien"},
    "CH": {"es": "Suiza", "de": "Schweiz", "pt": "Suíça", "fr": "Suisse", "it": "Svizzera", "sv": "Schweiz"},
    "AT": {"es": "Austria", "de": "Österreich", "pt": "Áustria", "fr": "Autriche", "it": "Austria", "sv": "Österrike"},
    "SE": {"es": "Suecia", "de": "Schweden", "pt": "Suécia", "fr": "Suède", "it": "Svezia", "sv": "Sverige"},
    "NO": {"es": "Noruega", "de": "Norwegen", "pt": "Noruega", "fr": "Norvège", "it": "Norvegia", "sv": "Norge"},
    "DK": {"es": "Dinamarca", "de": "Dänemark", "pt": "Dinamarca", "fr": "Danemark", "it": "Danimarca", "sv": "Danmark"},
    "FI": {"es": "Finlandia", "de": "Finnland", "pt": "Finlândia", "fr": "Finlande", "it": "Finlandia", "sv": "Finland"},
    "PL": {"es": "Polonia", "de": "Polen", "pt": "Polônia", "fr": "Pologne", "it": "Polonia", "sv": "Polen"},
    "CZ": {"es": "Chequia", "de": "Tschechien", "pt": "Tchéquia", "fr": "Tchéquie", "it": "Cechia", "sv": "Tjeckien"},
    "GR": {"es": "Grecia", "de": "Griechenland", "pt": "Grécia", "fr": "Grèce", "it": "Grecia", "sv": "Grekland"},
    "PT": {"es": "Portugal", "de": "Portugal", "pt": "Portugal", "fr": "Portugal", "it": "Portogallo", "sv": "Portugal"},
    "IE": {"es": "Irlanda", "de": "Irland", "pt": "Irlanda", "fr": "Irlande", "it": "Irlanda", "sv": "Irland"},
    "UA": {"es": "Ucrania", "de": "Ukraine", "pt": "Ucrânia", "fr": "Ukraine", "it": "Ucraina", "sv": "Ukraina"},
    "RU": {"es": "Rusia", "de": "Russland", "pt": "Rússia", "fr": "Russie", "it": "Russia", "sv": "Ryssland"},
    "RO": {"es": "Rumania", "de": "Rumänien", "pt": "Romênia", "fr": "Roumanie", "it": "Romania", "sv": "Rumänien"},
    "BG": {"es": "Bulgaria", "de": "Bulgarien", "pt": "Bulgária", "fr": "Bulgarie", "it": "Bulgaria", "sv": "Bulgarien"},
    "HU": {"es": "Hungría", "de": "Ungarn", "pt": "Hungria", "fr": "Hongrie", "it": "Ungheria", "sv": "Ungern"},
    "HR": {"es": "Croacia", "de": "Kroatien", "pt": "Croácia", "fr": "Croatie", "it": "Croazia", "sv": "Kroatien"},
    "RS": {"es": "Serbia", "de": "Serbien", "pt": "Sérvia", "fr": "Serbie", "it": "Serbia", "sv": "Serbien"},
    "AZ": {"es": "Azerbaiyán", "de": "Aserbaidschan", "pt": "Azerbaijão", "fr": "Azerbaïdjan", "it": "Azerbaigian", "sv": "Azerbajdzjan"},
    "GE": {"es": "Georgia", "de": "Georgien", "pt": "Geórgia", "fr": "Géorgie", "it": "Georgia", "sv": "Georgien"},
    "KZ": {"es": "Kazajistán", "de": "Kasachstan", "pt": "Cazaquistão", "fr": "Kazakhstan", "it": "Kazakistan", "sv": "Kazakstan"},
    "CY": {"es": "Chipre", "de": "Zypern", "pt": "Chipre", "fr": "Chypre", "it": "Cipro", "sv": "Cypern"},
    "CA": {"es": "Canadá", "de": "Kanada", "pt": "Canadá", "fr": "Canada", "it": "Canada", "sv": "Kanada"},
    "MX": {"es": "México", "de": "Mexiko", "pt": "México", "fr": "Mexique", "it": "Messico", "sv": "Mexiko"},
    "BR": {"es": "Brasil", "de": "Brasilien", "pt": "Brasil", "fr": "Brésil", "it": "Brasile", "sv": "Brasilien"},
    "AR": {"es": "Argentina", "de": "Argentinien", "pt": "Argentina", "fr": "Argentine", "it": "Argentina", "sv": "Argentina"},
    "CL": {"es": "Chile", "de": "Chile", "pt": "Chile", "fr": "Chili", "it": "Cile", "sv": "Chile"},
    "CO": {"es": "Colombia", "de": "Kolumbien", "pt": "Colômbia", "fr": "Colombie", "it": "Colombia", "sv": "Colombia"},
    "JP": {"es": "Japón", "de": "Japan", "pt": "Japão", "fr": "Japon", "it": "Giappone", "sv": "Japan"},
    "KR": {"es": "Corea del Sur", "de": "Südkorea", "pt": "Coreia do Sul", "fr": "Corée du Sud", "it": "Corea del Sud", "sv": "Sydkorea"},
    "CN": {"es": "China", "de": "China", "pt": "China", "fr": "Chine", "it": "Cina", "sv": "Kina"},
    "TW": {"es": "Taiwán", "de": "Taiwan", "pt": "Taiwan", "fr": "Taïwan", "it": "Taiwan", "sv": "Taiwan"},
    "IN": {"es": "India", "de": "Indien", "pt": "Índia", "fr": "Inde", "it": "India", "sv": "Indien"},
    "ID": {"es": "Indonesia", "de": "Indonesien", "pt": "Indonésia", "fr": "Indonésie", "it": "Indonesia", "sv": "Indonesien"},
    "TH": {"es": "Tailandia", "de": "Thailand", "pt": "Tailândia", "fr": "Thaïlande", "it": "Thailandia", "sv": "Thailand"},
    "VN": {"es": "Vietnam", "de": "Vietnam", "pt": "Vietnã", "fr": "Viêt Nam", "it": "Vietnam", "sv": "Vietnam"},
    "PH": {"es": "Filipinas", "de": "Philippinen", "pt": "Filipinas", "fr": "Philippines", "it": "Filippine", "sv": "Filippinerna"},
    "AU": {"es": "Australia", "de": "Australien", "pt": "Austrália", "fr": "Australie", "it": "Australia", "sv": "Australien"},
    "NZ": {"es": "Nueva Zelanda", "de": "Neuseeland", "pt": "Nova Zelândia", "fr": "Nouvelle-Zélande", "it": "Nuova Zelanda", "sv": "Nya Zeeland"},
    "IL": {"es": "Israel", "de": "Israel", "pt": "Israel", "fr": "Israël", "it": "Israele", "sv": "Israel"},
    "SA": {"es": "Arabia Saudita", "de": "Saudi-Arabien", "pt": "Arábia Saudita", "fr": "Arabie saoudite", "it": "Arabia Saudita", "sv": "Saudiarabien"},
    "AE": {"es": "Emiratos Árabes Unidos", "de": "Vereinigte Arabische Emirate", "pt": "Emirados Árabes Unidos", "fr": "Émirats arabes unis", "it": "Emirati Arabi Uniti", "sv": "Förenade Arabemiraten"},
    "EG": {"es": "Egipto", "de": "Ägypten", "pt": "Egito", "fr": "Égypte", "it": "Egitto", "sv": "Egypten"},
    "MA": {"es": "Marruecos", "de": "Marokko", "pt": "Marrocos", "fr": "Maroc", "it": "Marocco", "sv": "Marocko"},
    "ZA": {"es": "Sudáfrica", "de": "Südafrika", "pt": "África do Sul", "fr": "Afrique du Sud", "it": "Sudafrica", "sv": "Sydafrika"},
    "NG": {"es": "Nigeria", "de": "Nigeria", "pt": "Nigéria", "fr": "Nigeria", "it": "Nigeria", "sv": "Nigeria"},
    "PK": {"es": "Pakistán", "de": "Pakistan", "pt": "Paquistão", "fr": "Pakistan", "it": "Pakistan", "sv": "Pakistan"},
    "IR": {"es": "Irán", "de": "Iran", "pt": "Irã", "fr": "Iran", "it": "Iran", "sv": "Iran"},
    "IQ": {"es": "Irak", "de": "Irak", "pt": "Iraque", "fr": "Irak", "it": "Iraq", "sv": "Irak"},
}

_LOCALE_HOME_COUNTRY = {
    "tr": "TR",
    "es": "ES",
    "de": "DE",
    "pt": "BR",
    "fr": "FR",
    "it": "IT",
    "sv": "SE",
    "en": "US",
}


def country_label(code, locale="en"):
    code = (code or "").strip().upper()
    entry = COUNTRY_NAMES.get(code)
    if not entry:
        return code
    if locale in entry:
        return entry[locale]
    extra = _COUNTRY_LOCALIZED.get(code)
    if extra and locale in extra:
        return extra[locale]
    return entry["en"]


def country_options(locale="en"):
    home = _LOCALE_HOME_COUNTRY.get(locale, "TR")
    items = [(code, country_label(code, locale)) for code, _, _ in COUNTRIES]
    return sorted(items, key=lambda pair: (pair[0] != home, pair[1].casefold()))


def country_flag_html(code, locale="en", size="md"):
    code = (code or "").strip().upper()
    if not code or not COUNTRY_CODE_RE.fullmatch(code):
        return Markup("")
    label = escape(country_label(code, locale))
    cls = f"country-flag country-flag-{escape(size)}"
    inner = FLAG_SVGS.get(code)
    if inner:
        return Markup(
            f'<span class="{cls}" title="{label}" aria-label="{label}" role="img">'
            f'<svg viewBox="0 0 24 16" aria-hidden="true" focusable="false">{inner}</svg>'
            f"</span>"
        )
    return Markup(
        f'<span class="{cls} is-code-pill" title="{label}" aria-label="{label}">{escape(code)}</span>'
    )
