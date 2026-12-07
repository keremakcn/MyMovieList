/* Timezone-first country detection (no IP / no GPS) and crisp inline SVG flag badges. */
(() => {
    'use strict';

    const COUNTRIES = [
        ['TR', 'Turkey', 'Türkiye'],
        ['US', 'United States', 'Amerika Birleşik Devletleri'],
        ['GB', 'United Kingdom', 'Birleşik Krallık'],
        ['DE', 'Germany', 'Almanya'],
        ['FR', 'France', 'Fransa'],
        ['IT', 'Italy', 'İtalya'],
        ['ES', 'Spain', 'İspanya'],
        ['NL', 'Netherlands', 'Hollanda'],
        ['BE', 'Belgium', 'Belçika'],
        ['CH', 'Switzerland', 'İsviçre'],
        ['AT', 'Austria', 'Avusturya'],
        ['SE', 'Sweden', 'İsveç'],
        ['NO', 'Norway', 'Norveç'],
        ['DK', 'Denmark', 'Danimarka'],
        ['FI', 'Finland', 'Finlandiya'],
        ['PL', 'Poland', 'Polonya'],
        ['CZ', 'Czechia', 'Çekya'],
        ['GR', 'Greece', 'Yunanistan'],
        ['PT', 'Portugal', 'Portekiz'],
        ['IE', 'Ireland', 'İrlanda'],
        ['UA', 'Ukraine', 'Ukrayna'],
        ['RU', 'Russia', 'Rusya'],
        ['RO', 'Romania', 'Romanya'],
        ['BG', 'Bulgaria', 'Bulgaristan'],
        ['HU', 'Hungary', 'Macaristan'],
        ['HR', 'Croatia', 'Hırvatistan'],
        ['RS', 'Serbia', 'Sırbistan'],
        ['AZ', 'Azerbaijan', 'Azerbaycan'],
        ['GE', 'Georgia', 'Gürcistan'],
        ['KZ', 'Kazakhstan', 'Kazakistan'],
        ['CY', 'Cyprus', 'Kıbrıs'],
        ['CA', 'Canada', 'Kanada'],
        ['MX', 'Mexico', 'Meksika'],
        ['BR', 'Brazil', 'Brezilya'],
        ['AR', 'Argentina', 'Arjantin'],
        ['CL', 'Chile', 'Şili'],
        ['CO', 'Colombia', 'Kolombiya'],
        ['JP', 'Japan', 'Japonya'],
        ['KR', 'South Korea', 'Güney Kore'],
        ['CN', 'China', 'Çin'],
        ['TW', 'Taiwan', 'Tayvan'],
        ['IN', 'India', 'Hindistan'],
        ['ID', 'Indonesia', 'Endonezya'],
        ['TH', 'Thailand', 'Tayland'],
        ['VN', 'Vietnam', 'Vietnam'],
        ['PH', 'Philippines', 'Filipinler'],
        ['AU', 'Australia', 'Avustralya'],
        ['NZ', 'New Zealand', 'Yeni Zelanda'],
        ['IL', 'Israel', 'İsrail'],
        ['SA', 'Saudi Arabia', 'Suudi Arabistan'],
        ['AE', 'United Arab Emirates', 'Birleşik Arap Emirlikleri'],
        ['EG', 'Egypt', 'Mısır'],
        ['MA', 'Morocco', 'Fas'],
        ['ZA', 'South Africa', 'Güney Afrika'],
        ['NG', 'Nigeria', 'Nijerya'],
        ['PK', 'Pakistan', 'Pakistan'],
        ['IR', 'Iran', 'İran'],
        ['IQ', 'Iraq', 'Irak'],
    ];

    const COUNTRY_NAMES = Object.fromEntries(COUNTRIES.map(([c, en, tr]) => [c, { en, tr }]));

    const TZ_TO_COUNTRY = {
        'Europe/Istanbul': 'TR', 'Asia/Istanbul': 'TR', 'Turkey': 'TR',
        'Europe/Berlin': 'DE', 'Europe/Busingen': 'DE',
        'Europe/London': 'GB', 'Europe/Belfast': 'GB',
        'Europe/Paris': 'FR',
        'Europe/Rome': 'IT',
        'Europe/Madrid': 'ES', 'Atlantic/Canary': 'ES',
        'Europe/Amsterdam': 'NL',
        'Europe/Brussels': 'BE',
        'Europe/Zurich': 'CH',
        'Europe/Vienna': 'AT',
        'Europe/Stockholm': 'SE',
        'Europe/Oslo': 'NO',
        'Europe/Copenhagen': 'DK',
        'Europe/Helsinki': 'FI',
        'Europe/Warsaw': 'PL',
        'Europe/Prague': 'CZ',
        'Europe/Athens': 'GR',
        'Europe/Lisbon': 'PT', 'Atlantic/Madeira': 'PT',
        'Europe/Dublin': 'IE',
        'Europe/Kyiv': 'UA', 'Europe/Kiev': 'UA',
        'Europe/Moscow': 'RU', 'Europe/Samara': 'RU', 'Asia/Yekaterinburg': 'RU', 'Asia/Novosibirsk': 'RU', 'Asia/Vladivostok': 'RU',
        'Europe/Bucharest': 'RO',
        'Europe/Sofia': 'BG',
        'Europe/Budapest': 'HU',
        'Europe/Zagreb': 'HR',
        'Europe/Belgrade': 'RS',
        'Asia/Baku': 'AZ',
        'Asia/Tbilisi': 'GE',
        'Asia/Almaty': 'KZ', 'Asia/Aqtau': 'KZ', 'Asia/Qyzylorda': 'KZ',
        'Asia/Nicosia': 'CY', 'Europe/Nicosia': 'CY',
        'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US', 'America/Los_Angeles': 'US',
        'America/Phoenix': 'US', 'America/Anchorage': 'US', 'Pacific/Honolulu': 'US', 'America/Detroit': 'US',
        'America/Toronto': 'CA', 'America/Vancouver': 'CA', 'America/Edmonton': 'CA', 'America/Winnipeg': 'CA',
        'America/Halifax': 'CA', 'America/Montreal': 'CA',
        'America/Mexico_City': 'MX', 'America/Cancun': 'MX', 'America/Monterrey': 'MX', 'America/Tijuana': 'MX',
        'America/Sao_Paulo': 'BR', 'America/Fortaleza': 'BR', 'America/Recife': 'BR', 'America/Manaus': 'BR',
        'America/Argentina/Buenos_Aires': 'AR', 'America/Buenos_Aires': 'AR',
        'America/Santiago': 'CL',
        'America/Bogota': 'CO',
        'Asia/Tokyo': 'JP',
        'Asia/Seoul': 'KR',
        'Asia/Shanghai': 'CN', 'Asia/Chongqing': 'CN', 'Asia/Hong_Kong': 'CN',
        'Asia/Taipei': 'TW',
        'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN',
        'Asia/Jakarta': 'ID', 'Asia/Makassar': 'ID', 'Asia/Jayapura': 'ID',
        'Asia/Bangkok': 'TH',
        'Asia/Ho_Chi_Minh': 'VN', 'Asia/Saigon': 'VN',
        'Asia/Manila': 'PH',
        'Australia/Sydney': 'AU', 'Australia/Melbourne': 'AU', 'Australia/Brisbane': 'AU', 'Australia/Perth': 'AU', 'Australia/Adelaide': 'AU',
        'Pacific/Auckland': 'NZ',
        'Asia/Jerusalem': 'IL', 'Asia/Tel_Aviv': 'IL',
        'Asia/Riyadh': 'SA',
        'Asia/Dubai': 'AE',
        'Africa/Cairo': 'EG',
        'Africa/Casablanca': 'MA',
        'Africa/Johannesburg': 'ZA',
        'Africa/Lagos': 'NG',
        'Asia/Karachi': 'PK',
        'Asia/Tehran': 'IR',
        'Asia/Baghdad': 'IQ',
    };

    const LANG_FALLBACK = {
        tr: 'TR', de: 'DE', fr: 'FR', it: 'IT', nl: 'NL', sv: 'SE', nb: 'NO', nn: 'NO',
        da: 'DK', fi: 'FI', pl: 'PL', cs: 'CZ', el: 'GR', uk: 'UA', ru: 'RU', ro: 'RO',
        bg: 'BG', hu: 'HU', hr: 'HR', sr: 'RS', az: 'AZ', ka: 'GE', kk: 'KZ', ja: 'JP',
        ko: 'KR', th: 'TH', vi: 'VN', id: 'ID', he: 'IL', fa: 'IR',
    };

    const FLAG_SVGS = {
        TR: '<rect width="24" height="16" fill="#E30A17"/><circle cx="10" cy="8" r="4.2" fill="#FFF"/><circle cx="11.1" cy="8" r="3.35" fill="#E30A17"/><polygon points="15.2,8 16.6,8.5 15.8,9.7 15.8,8.2 17.1,7.5 15.7,7.5 15.2,6.2 14.8,7.5 13.4,7.5 14.5,8.3 14.1,9.7" fill="#FFF"/>',
        US: '<rect width="24" height="16" fill="#B22234"/><rect y="2" width="24" height="2" fill="#FFF"/><rect y="6" width="24" height="2" fill="#FFF"/><rect y="10" width="24" height="2" fill="#FFF"/><rect y="14" width="24" height="2" fill="#FFF"/><rect width="11" height="9" fill="#3C3B6E"/><circle cx="2.5" cy="2.3" r=".7" fill="#FFF"/><circle cx="5.5" cy="2.3" r=".7" fill="#FFF"/><circle cx="8.5" cy="2.3" r=".7" fill="#FFF"/><circle cx="4" cy="4.5" r=".7" fill="#FFF"/><circle cx="7" cy="4.5" r=".7" fill="#FFF"/><circle cx="2.5" cy="6.7" r=".7" fill="#FFF"/><circle cx="5.5" cy="6.7" r=".7" fill="#FFF"/><circle cx="8.5" cy="6.7" r=".7" fill="#FFF"/>',
        GB: '<rect width="24" height="16" fill="#012169"/><path d="M0,0 L24,16 M24,0 L0,16" stroke="#FFF" stroke-width="3"/><path d="M0,0 L24,16 M24,0 L0,16" stroke="#C8102E" stroke-width="1.4"/><path d="M12,0 V16 M0,8 H24" stroke="#FFF" stroke-width="4.6"/><path d="M12,0 V16 M0,8 H24" stroke="#C8102E" stroke-width="2.6"/>',
        DE: '<rect width="24" height="5.4" fill="#111"/><rect y="5.3" width="24" height="5.4" fill="#DD0000"/><rect y="10.7" width="24" height="5.3" fill="#FFCE00"/>',
        FR: '<rect width="8" height="16" fill="#0055A4"/><rect x="8" width="8" height="16" fill="#FFF"/><rect x="16" width="8" height="16" fill="#EF4135"/>',
        IT: '<rect width="8" height="16" fill="#009246"/><rect x="8" width="8" height="16" fill="#FFF"/><rect x="16" width="8" height="16" fill="#CE2B37"/>',
        ES: '<rect width="24" height="16" fill="#AA151B"/><rect y="4" width="24" height="8" fill="#F1BF00"/><rect x="5" y="6" width="3" height="4" rx=".6" fill="#AA151B"/>',
        NL: '<rect width="24" height="5.4" fill="#AE1C28"/><rect y="5.3" width="24" height="5.4" fill="#FFF"/><rect y="10.7" width="24" height="5.3" fill="#21468B"/>',
        BE: '<rect width="8" height="16" fill="#111"/><rect x="8" width="8" height="16" fill="#FAE042"/><rect x="16" width="8" height="16" fill="#ED2939"/>',
        CH: '<rect width="24" height="16" fill="#D52B1E"/><rect x="10.2" y="3.5" width="3.6" height="9" fill="#FFF"/><rect x="7.5" y="6.2" width="9" height="3.6" fill="#FFF"/>',
        AT: '<rect width="24" height="5.4" fill="#ED2939"/><rect y="5.3" width="24" height="5.4" fill="#FFF"/><rect y="10.7" width="24" height="5.3" fill="#ED2939"/>',
        SE: '<rect width="24" height="16" fill="#006AA7"/><rect x="7" width="3.2" height="16" fill="#FECC00"/><rect y="6.4" width="24" height="3.2" fill="#FECC00"/>',
        NO: '<rect width="24" height="16" fill="#BA0C2F"/><rect x="6.4" width="4.4" height="16" fill="#FFF"/><rect y="5.8" width="24" height="4.4" fill="#FFF"/><rect x="7.5" width="2.2" height="16" fill="#00205B"/><rect y="6.9" width="24" height="2.2" fill="#00205B"/>',
        DK: '<rect width="24" height="16" fill="#C60C30"/><rect x="7.2" width="2.8" height="16" fill="#FFF"/><rect y="6.6" width="24" height="2.8" fill="#FFF"/>',
        FI: '<rect width="24" height="16" fill="#FFF"/><rect x="6.8" width="3.6" height="16" fill="#003580"/><rect y="6.2" width="24" height="3.6" fill="#003580"/>',
        PL: '<rect width="24" height="8" fill="#FFF"/><rect y="8" width="24" height="8" fill="#DC143C"/>',
        CZ: '<rect width="24" height="8" fill="#FFF"/><rect y="8" width="24" height="8" fill="#D7141A"/><polygon points="0,0 11,8 0,16" fill="#11457E"/>',
        GR: '<rect width="24" height="16" fill="#0D5EAF"/><rect y="2" width="24" height="1.8" fill="#FFF"/><rect y="5.6" width="24" height="1.8" fill="#FFF"/><rect y="9.2" width="24" height="1.8" fill="#FFF"/><rect y="12.8" width="24" height="1.8" fill="#FFF"/><rect width="9.5" height="9" fill="#0D5EAF"/><rect x="3.9" width="1.7" height="9" fill="#FFF"/><rect y="3.6" width="9.5" height="1.7" fill="#FFF"/>',
        PT: '<rect width="9.5" height="16" fill="#006600"/><rect x="9.5" width="14.5" height="16" fill="#FF0000"/><circle cx="9.5" cy="8" r="3" fill="#FFCC00"/><circle cx="9.5" cy="8" r="1.8" fill="#FF0000"/>',
        IE: '<rect width="8" height="16" fill="#169B62"/><rect x="8" width="8" height="16" fill="#FFF"/><rect x="16" width="8" height="16" fill="#FF883E"/>',
        UA: '<rect width="24" height="8" fill="#005BBB"/><rect y="8" width="24" height="8" fill="#FFD500"/>',
        RU: '<rect width="24" height="5.4" fill="#FFF"/><rect y="5.3" width="24" height="5.4" fill="#0039A6"/><rect y="10.7" width="24" height="5.3" fill="#D52B1E"/>',
        RO: '<rect width="8" height="16" fill="#002B7F"/><rect x="8" width="8" height="16" fill="#FCD116"/><rect x="16" width="8" height="16" fill="#CE1126"/>',
        BG: '<rect width="24" height="5.4" fill="#FFF"/><rect y="5.3" width="24" height="5.4" fill="#00966E"/><rect y="10.7" width="24" height="5.3" fill="#D62612"/>',
        HU: '<rect width="24" height="5.4" fill="#CD2A3E"/><rect y="5.3" width="24" height="5.4" fill="#FFF"/><rect y="10.7" width="24" height="5.3" fill="#436F4D"/>',
        HR: '<rect width="24" height="5.4" fill="#FF0000"/><rect y="5.3" width="24" height="5.4" fill="#FFF"/><rect y="10.7" width="24" height="5.3" fill="#171796"/><rect x="10" y="5.5" width="4" height="4.8" fill="#FF0000"/><rect x="11" y="6.5" width="1" height="1" fill="#FFF"/><rect x="12" y="7.5" width="1" height="1" fill="#FFF"/>',
        RS: '<rect width="24" height="5.4" fill="#C6363C"/><rect y="5.3" width="24" height="5.4" fill="#0C4076"/><rect y="10.7" width="24" height="5.3" fill="#FFF"/><rect x="6.5" y="5.2" width="3.2" height="4.8" rx=".8" fill="#C6363C" stroke="#F1C40F" stroke-width=".6"/>',
        AZ: '<rect width="24" height="5.4" fill="#00B5E2"/><rect y="5.3" width="24" height="5.4" fill="#EF3340"/><rect y="10.7" width="24" height="5.3" fill="#509E2F"/><circle cx="11.4" cy="8" r="2" fill="#FFF"/><circle cx="12" cy="8" r="1.5" fill="#EF3340"/><circle cx="13.8" cy="8" r=".7" fill="#FFF"/>',
        GE: '<rect width="24" height="16" fill="#FFF"/><rect x="10.5" width="3" height="16" fill="#FF0000"/><rect y="6.5" width="24" height="3" fill="#FF0000"/><rect x="4.5" y="2.3" width="1.2" height="2.4" fill="#FF0000"/><rect x="3.9" y="2.9" width="2.4" height="1.2" fill="#FF0000"/><rect x="18.3" y="2.3" width="1.2" height="2.4" fill="#FF0000"/><rect x="17.7" y="2.9" width="2.4" height="1.2" fill="#FF0000"/><rect x="4.5" y="11.3" width="1.2" height="2.4" fill="#FF0000"/><rect x="3.9" y="11.9" width="2.4" height="1.2" fill="#FF0000"/><rect x="18.3" y="11.3" width="1.2" height="2.4" fill="#FF0000"/><rect x="17.7" y="11.9" width="2.4" height="1.2" fill="#FF0000"/>',
        KZ: '<rect width="24" height="16" fill="#00AFCA"/><circle cx="12.5" cy="7.5" r="2.6" fill="#FEC50C"/><path d="M9,11.5 Q12.5,10 16,11.5" stroke="#FEC50C" stroke-width="1.2" fill="none"/><rect x="1.5" y="1.5" width="1.4" height="13" fill="#FEC50C"/>',
        CY: '<rect width="24" height="16" fill="#FFF"/><path d="M8,9 Q11,5 16,6.5 Q14.5,9.5 11.5,10 Z" fill="#D57800"/><path d="M8.5,11.8 Q12,13.5 15.5,11.8" stroke="#4E5B31" stroke-width="1.1" fill="none"/>',
        CA: '<rect width="6" height="16" fill="#FF0000"/><rect x="6" width="12" height="16" fill="#FFF"/><rect x="18" width="6" height="16" fill="#FF0000"/><polygon points="12,3.5 13.2,6.5 15.5,6.2 14,8.6 15,10 12.6,9.8 12.6,12.5 11.4,12.5 11.4,9.8 9,10 10,8.6 8.5,6.2 10.8,6.5" fill="#FF0000"/>',
        MX: '<rect width="8" height="16" fill="#006847"/><rect x="8" width="8" height="16" fill="#FFF"/><rect x="16" width="8" height="16" fill="#CE1126"/><circle cx="12" cy="8" r="1.8" fill="#8B5A2B"/>',
        BR: '<rect width="24" height="16" fill="#009C3B"/><polygon points="12,2 21.5,8 12,14 2.5,8" fill="#FFDF00"/><circle cx="12" cy="8" r="3.4" fill="#002776"/><path d="M8.8,7.4 Q12,6.5 15.2,8.4" stroke="#FFF" stroke-width=".9" fill="none"/>',
        AR: '<rect width="24" height="5.4" fill="#74ACDF"/><rect y="5.3" width="24" height="5.4" fill="#FFF"/><rect y="10.7" width="24" height="5.3" fill="#74ACDF"/><circle cx="12" cy="8" r="1.7" fill="#F6B40E"/>',
        CL: '<rect width="24" height="8" fill="#FFF"/><rect y="8" width="24" height="8" fill="#D52B1E"/><rect width="8" height="8" fill="#0039A6"/><circle cx="4" cy="4" r="1.4" fill="#FFF"/>',
        CO: '<rect width="24" height="8" fill="#FCD116"/><rect y="8" width="24" height="4" fill="#003893"/><rect y="12" width="24" height="4" fill="#CE1126"/>',
        JP: '<rect width="24" height="16" fill="#FFF"/><circle cx="12" cy="8" r="4.5" fill="#BC002D"/>',
        KR: '<rect width="24" height="16" fill="#FFF"/><circle cx="12" cy="8" r="3.8" fill="#CD2E3A"/><path d="M8.2,8 A3.8,3.8 0 0,0 15.8,8 A1.9,1.9 0 0,1 12,8 A1.9,1.9 0 0,0 8.2,8 Z" fill="#0047A0"/><path d="M4,4.5 L6.2,2.5 M17.8,2.5 L20,4.5 M4,11.5 L6.2,13.5 M17.8,13.5 L20,11.5" stroke="#111" stroke-width="1.2"/>',
        CN: '<rect width="24" height="16" fill="#DE2910"/><polygon points="4.5,3 5.2,5 7.2,5 5.6,6.1 6.2,8 4.5,6.8 2.8,8 3.4,6.1 1.8,5 3.8,5" fill="#FFDE00"/><circle cx="9" cy="2.8" r=".7" fill="#FFDE00"/><circle cx="10.2" cy="4.6" r=".7" fill="#FFDE00"/><circle cx="10.2" cy="6.8" r=".7" fill="#FFDE00"/><circle cx="9" cy="8.6" r=".7" fill="#FFDE00"/>',
        TW: '<rect width="24" height="16" fill="#FE0000"/><rect width="12" height="8" fill="#000095"/><circle cx="6" cy="4" r="2.2" fill="#FFF"/>',
        IN: '<rect width="24" height="5.4" fill="#FF9933"/><rect y="5.3" width="24" height="5.4" fill="#FFF"/><rect y="10.7" width="24" height="5.3" fill="#138808"/><circle cx="12" cy="8" r="1.8" fill="none" stroke="#000080" stroke-width=".8"/>',
        ID: '<rect width="24" height="8" fill="#CE1126"/><rect y="8" width="24" height="8" fill="#FFF"/>',
        TH: '<rect width="24" height="2.7" fill="#A51931"/><rect y="2.7" width="24" height="2.6" fill="#FFF"/><rect y="5.3" width="24" height="5.4" fill="#2D2A4A"/><rect y="10.7" width="24" height="2.6" fill="#FFF"/><rect y="13.3" width="24" height="2.7" fill="#A51931"/>',
        VN: '<rect width="24" height="16" fill="#DA251D"/><polygon points="12,3.5 13.1,6.9 16.7,6.9 13.8,9 14.9,12.4 12,10.3 9.1,12.4 10.2,9 7.3,6.9 10.9,6.9" fill="#FFFF00"/>',
        PH: '<rect width="24" height="8" fill="#0038A8"/><rect y="8" width="24" height="8" fill="#CE1126"/><polygon points="0,0 10.5,8 0,16" fill="#FFF"/><circle cx="3.8" cy="8" r="1.8" fill="#FCD116"/>',
        AU: '<rect width="24" height="16" fill="#00008B"/><rect width="11" height="7.5" fill="#012169"/><path d="M0,0 L11,7.5 M11,0 L0,7.5" stroke="#FFF" stroke-width="1.4"/><path d="M5.5,0 V7.5 M0,3.75 H11" stroke="#FFF" stroke-width="2.4"/><path d="M5.5,0 V7.5 M0,3.75 H11" stroke="#C8102E" stroke-width="1.2"/><circle cx="5.5" cy="12" r="1.4" fill="#FFF"/><circle cx="17.5" cy="4.5" r=".9" fill="#FFF"/><circle cx="20.5" cy="7.5" r=".9" fill="#FFF"/><circle cx="17.5" cy="11.5" r=".9" fill="#FFF"/><circle cx="15" cy="8" r=".8" fill="#FFF"/>',
        NZ: '<rect width="24" height="16" fill="#00247D"/><rect width="11" height="7.5" fill="#012169"/><path d="M0,0 L11,7.5 M11,0 L0,7.5" stroke="#FFF" stroke-width="1.4"/><path d="M5.5,0 V7.5 M0,3.75 H11" stroke="#FFF" stroke-width="2.4"/><path d="M5.5,0 V7.5 M0,3.75 H11" stroke="#C8102E" stroke-width="1.2"/><circle cx="17.5" cy="4.2" r="1" fill="#CC142B" stroke="#FFF" stroke-width=".4"/><circle cx="20.5" cy="7.5" r="1" fill="#CC142B" stroke="#FFF" stroke-width=".4"/><circle cx="17.5" cy="12" r="1.1" fill="#CC142B" stroke="#FFF" stroke-width=".4"/><circle cx="15" cy="7.8" r=".9" fill="#CC142B" stroke="#FFF" stroke-width=".4"/>',
        IL: '<rect width="24" height="16" fill="#FFF"/><rect y="2" width="24" height="2.2" fill="#0038B8"/><rect y="11.8" width="24" height="2.2" fill="#0038B8"/><polygon points="12,5.3 14.4,9.5 9.6,9.5" fill="none" stroke="#0038B8" stroke-width=".9"/><polygon points="12,10.7 14.4,6.5 9.6,6.5" fill="none" stroke="#0038B8" stroke-width=".9"/>',
        SA: '<rect width="24" height="16" fill="#006C35"/><rect x="5" y="5.5" width="14" height="2.2" rx="1" fill="#FFF"/><rect x="6" y="10.2" width="12" height="1.2" rx=".6" fill="#FFF"/>',
        AE: '<rect x="6.5" width="17.5" height="5.4" fill="#00732F"/><rect x="6.5" y="5.3" width="17.5" height="5.4" fill="#FFF"/><rect x="6.5" y="10.7" width="17.5" height="5.3" fill="#111"/><rect width="6.5" height="16" fill="#FF0000"/>',
        EG: '<rect width="24" height="5.4" fill="#CE1126"/><rect y="5.3" width="24" height="5.4" fill="#FFF"/><rect y="10.7" width="24" height="5.3" fill="#111"/><circle cx="12" cy="8" r="1.4" fill="#C09300"/>',
        MA: '<rect width="24" height="16" fill="#C1272D"/><polygon points="12,4.5 13,7.3 16,7.3 13.6,9 14.5,11.8 12,10.1 9.5,11.8 10.4,9 8,7.3 11,7.3" fill="none" stroke="#006233" stroke-width="1.1"/>',
        ZA: '<rect width="24" height="8" fill="#E03C31"/><rect y="8" width="24" height="8" fill="#001489"/><path d="M0,0 L10,8 L0,16 M10,8 H24" fill="none" stroke="#FFF" stroke-width="4.4"/><path d="M0,0 L10,8 L0,16 M10,8 H24" fill="none" stroke="#007749" stroke-width="2.6"/><polygon points="0,3.2 6,8 0,12.8" fill="#111" stroke="#FFB81C" stroke-width="1"/>',
        NG: '<rect width="8" height="16" fill="#008751"/><rect x="8" width="8" height="16" fill="#FFF"/><rect x="16" width="8" height="16" fill="#008751"/>',
        PK: '<rect width="6.5" height="16" fill="#FFF"/><rect x="6.5" width="17.5" height="16" fill="#01411C"/><circle cx="15" cy="8" r="3.6" fill="#FFF"/><circle cx="16.2" cy="7.3" r="3.1" fill="#01411C"/><circle cx="17.8" cy="6.2" r=".9" fill="#FFF"/>',
        IR: '<rect width="24" height="5.4" fill="#239F40"/><rect y="5.3" width="24" height="5.4" fill="#FFF"/><rect y="10.7" width="24" height="5.3" fill="#DA0000"/><circle cx="12" cy="8" r="1.5" fill="#DA0000"/>',
        IQ: '<rect width="24" height="5.4" fill="#CE1126"/><rect y="5.3" width="24" height="5.4" fill="#FFF"/><rect y="10.7" width="24" height="5.3" fill="#111"/><rect x="8" y="7.1" width="8" height="1.8" rx=".6" fill="#007A3D"/>',
    };

    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    function detectCountryCode() {
        try {
            const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
            if (tz && TZ_TO_COUNTRY[tz]) return TZ_TO_COUNTRY[tz];
        } catch {}
        try {
            const langs = Array.isArray(navigator.languages) && navigator.languages.length
                ? navigator.languages
                : [navigator.language || ''];
            for (const raw of langs) {
                const match = String(raw || '').match(/[-_]([A-Za-z]{2})\b/);
                if (match) {
                    const region = match[1].toUpperCase();
                    if (COUNTRY_NAMES[region]) return region;
                }
            }
            for (const raw of langs) {
                const base = String(raw || '').split(/[-_]/)[0].toLowerCase();
                if (LANG_FALLBACK[base]) return LANG_FALLBACK[base];
            }
        } catch {}
        return '';
    }

    const _regionDisplayCache = {};
    function countryLabel(code, locale) {
        const clean = String(code || '').trim().toUpperCase();
        const entry = COUNTRY_NAMES[clean];
        const lang = String(locale || document.documentElement.lang || 'en').toLowerCase().slice(0, 2);
        if (lang !== 'en' && lang !== 'tr' && typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function') {
            try {
                if (!_regionDisplayCache[lang]) {
                    _regionDisplayCache[lang] = new Intl.DisplayNames([lang], {type: 'region'});
                }
                const localized = _regionDisplayCache[lang].of(clean);
                if (localized && localized !== clean) return localized;
            } catch (_) {}
        }
        if (!entry) return clean;
        return lang === 'tr' ? entry.tr : entry.en;
    }

    function flagHtml(code, size = 'sm', locale) {
        const clean = String(code || '').trim().toUpperCase();
        if (!/^[A-Z]{2}$/.test(clean)) return '';
        const label = esc(countryLabel(clean, locale));
        const inner = FLAG_SVGS[clean];
        if (inner) {
            return `<span class="country-flag country-flag-${esc(size)}" title="${label}" aria-label="${label}" role="img"><svg viewBox="0 0 24 16" aria-hidden="true" focusable="false">${inner}</svg></span>`;
        }
        return `<span class="country-flag country-flag-${esc(size)} is-code-pill" title="${label}" aria-label="${label}">${esc(clean)}</span>`;
    }

    function initSelectors() {
        document.querySelectorAll('select[data-country-select]').forEach(sel => {
            if (sel.dataset.cfBound === '1') return;
            sel.dataset.cfBound = '1';
            if (sel.dataset.countryAuto === '1' && !sel.value) {
                const detected = detectCountryCode();
                if (detected && sel.querySelector(`option[value="${detected}"]`)) {
                    sel.value = detected;
                }
            }
            const wrap = sel.closest('.country-select-wrap');
            const preview = wrap ? wrap.querySelector('[data-country-flag-preview]') : null;
            const syncPreview = () => {
                if (!preview) return;
                preview.innerHTML = flagHtml(sel.value, 'md') || '<span class="country-flag-empty" aria-hidden="true">◎</span>';
            };
            syncPreview();
            sel.addEventListener('change', syncPreview);
        });
    }

    window.MMLCountryFlags = {
        COUNTRIES,
        detectCountryCode,
        countryLabel,
        flagHtml,
        initSelectors,
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initSelectors);
    } else {
        initSelectors();
    }
})();
