/* =================================================================
   Pocket Arena — Art Studio Module
   35 hand-inked character artworks + 12 item/upgrade artworks
   in assets/art/ with subtle print-plate ink tints.
   ================================================================= */
(function (global) {
  'use strict';

  const ART_VER = 'v=37';
  const PACK_SHARD_VER = 'v=37';
  const PLACEHOLDER_GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==';

  let _uidCounter = 0;
  function nextUid(prefix = 'pa') {
    return `${prefix}_${++_uidCounter}`;
  }

  const INK = '#1A1714';

  // 168 unique 1-of-1 cel-shaded card illustrations (c_001..c_156 + i_001..i_012)
  const ART_MAP = {};
  const FULL_ART_MAP = {};
  const FULL_ART_KEY_MAP = {};
  for (let n = 1; n <= 156; n++) {
    const id = `c_${String(n).padStart(3, '0')}`;
    ART_MAP[id] = `assets/art/${id}.jpg`;
    if ((n >= 22 && n <= 26) || (n >= 142 && n <= 156)) {
      FULL_ART_MAP[id] = `assets/art/${id}.jpg`;
      FULL_ART_KEY_MAP[id] = id;
    }
  }
  for (let n = 1; n <= 12; n++) {
    const id = `i_${String(n).padStart(3, '0')}`;
    ART_MAP[id] = `assets/art/${id}.jpg`;
  }

  // Backwards-compatible aliases in case legacy saved state references an old archetype key
  const LEGACY_ALIASES = {
    zombie: 'c_001', human: 'c_002', tanker: 'c_003', wizard: 'c_004', poisoner: 'c_005',
    speedster: 'c_006', fighter: 'c_007', trickster: 'c_012', angel: 'c_016', demon: 'c_017',
    titan: 'c_018', dragon: 'c_019', demigod: 'c_025', eclipse: 'c_026', samurai: 'c_027',
    archer: 'c_028', monk: 'c_029', assassin: 'c_030', necromancer: 'c_031', druid: 'c_032',
    golem: 'c_033', serpent: 'c_034', phoenix: 'c_035', tengu: 'c_036', paladin: 'c_037',
    witch: 'c_038', oni: 'c_039', valkyrie: 'c_082',
    item_ramen: 'i_001', item_vial: 'i_002', item_shield: 'i_003', item_scroll: 'i_004',
    item_chili: 'i_005', item_teacup: 'i_006', item_thorns: 'i_007', item_dice: 'i_008',
    item_fan: 'i_009', item_mirror: 'i_010', item_katana: 'i_011', item_crown: 'i_012',
  };
  Object.entries(LEGACY_ALIASES).forEach(([k, id]) => {
    ART_MAP[k] = ART_MAP[id];
  });
  ['dragon', 'titan', 'trickster', 'phoenix', 'serpent', 'valkyrie', 'oni', 'demigod', 'eclipse'].forEach(k => {
    const faId = k === 'dragon' ? 'c_022' : k === 'titan' ? 'c_023' : k === 'trickster' ? 'c_024'
      : k === 'demigod' ? 'c_025' : k === 'eclipse' ? 'c_026' : k === 'phoenix' ? 'c_142'
      : k === 'serpent' ? 'c_143' : k === 'valkyrie' ? 'c_144' : 'c_145';
    FULL_ART_MAP[k] = ART_MAP[faId];
    FULL_ART_KEY_MAP[k] = faId;
  });

  function resolveCanonicalArtKey(artKey, fullArt = false) {
    if (fullArt && FULL_ART_KEY_MAP[artKey]) return FULL_ART_KEY_MAP[artKey];
    if (LEGACY_ALIASES[artKey]) return LEGACY_ALIASES[artKey];
    if (ART_MAP[artKey]) return artKey;
    return 'c_002';
  }

  // Instant in-memory Blob URL store unpacked from 3 static pack shards (art_0..2.pack).
  // Fetches all 168 JPEGs in just 4 HTTP requests total — zero burst rate-limiting!
  const BLOB_URLS = {};
  let _shardsLoading = typeof fetch === 'function' && typeof Blob === 'function' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
  let _shardsFailed = false;

  function _directFileUrl(canonKey) {
    const base = ART_MAP[canonKey] || ART_MAP.c_002;
    return `${base}?${ART_VER}`;
  }

  function artUrlFor(artKey, fullArt = false) {
    const canonKey = resolveCanonicalArtKey(artKey, fullArt);
    if (BLOB_URLS[canonKey]) return BLOB_URLS[canonKey];
    if (_shardsLoading && !_shardsFailed) {
      return `${PLACEHOLDER_GIF}#pa_${canonKey}`;
    }
    return _directFileUrl(canonKey);
  }

  function _extractPendingKey(rawUrl, el) {
    if (el && el.dataset && el.dataset.artKey) return el.dataset.artKey;
    if (!rawUrl) return null;
    const idx = rawUrl.indexOf('#pa_');
    return idx >= 0 ? rawUrl.slice(idx + 4) : null;
  }

  function _upgradeLiveArtDOM() {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('img[data-art-key], img[src*="#pa_"]').forEach((img) => {
      const key = _extractPendingKey(img.getAttribute('src'), img);
      if (!key) return;
      const readyUrl = BLOB_URLS[key] || (_shardsFailed ? _directFileUrl(key) : null);
      if (readyUrl && img.getAttribute('src') !== readyUrl) {
        img.setAttribute('src', readyUrl);
        img.setAttribute('data-art-src', readyUrl);
      }
    });
    document.querySelectorAll('image[data-art-key], image[href*="#pa_"]').forEach((svgImg) => {
      const key = _extractPendingKey(svgImg.getAttribute('href'), svgImg);
      if (!key) return;
      const readyUrl = BLOB_URLS[key] || (_shardsFailed ? _directFileUrl(key) : null);
      if (readyUrl && svgImg.getAttribute('href') !== readyUrl) {
        svgImg.setAttribute('href', readyUrl);
        svgImg.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', readyUrl);
      }
    });
  }

  async function _bootArtShards() {
    if (!_shardsLoading) return;
    try {
      const idxRes = await fetch(`assets/art_index.json?${PACK_SHARD_VER}`);
      if (!idxRes.ok) throw new Error(`art_index ${idxRes.status}`);
      const index = await idxRes.json();

      const byShard = [[], [], []];
      Object.entries(index).forEach(([key, meta]) => {
        const s = meta[0];
        if (!byShard[s]) byShard[s] = [];
        byShard[s].push([key, meta[1], meta[2]]);
      });

      await Promise.all(byShard.map(async (entries, shardId) => {
        if (!entries || entries.length === 0) return;
        const res = await fetch(`assets/art_${shardId}.pack?${PACK_SHARD_VER}`);
        if (!res.ok) throw new Error(`art_${shardId}.pack ${res.status}`);
        const buf = await res.arrayBuffer();
        for (let i = 0; i < entries.length; i++) {
          const [key, off, len] = entries[i];
          const slice = new Uint8Array(buf, off, len);
          BLOB_URLS[key] = URL.createObjectURL(new Blob([slice], { type: 'image/jpeg' }));
        }
        _upgradeLiveArtDOM();
      }));
      _shardsLoading = false;
      _upgradeLiveArtDOM();
    } catch {
      _shardsLoading = false;
      _shardsFailed = true;
      _upgradeLiveArtDOM();
    }
  }

  if (typeof window !== 'undefined') {
    _bootArtShards();
  }

  function halftonePattern(id, color = '#1A1714', opacity = 0.12, spacing = 7, r = 1.2) {
    return `<pattern id="${id}" width="${spacing}" height="${spacing}" patternUnits="userSpaceOnUse">
      <circle cx="${spacing * 0.5}" cy="${spacing * 0.5}" r="${r}" fill="${color}" fill-opacity="${opacity}"/>
    </pattern>`;
  }

  function preloadArtKeys() {
    // Shards unpack all 168 illustrations into memory automatically on startup.
    _upgradeLiveArtDOM();
  }

  let _errJitter = 0;
  if (typeof global !== 'undefined') {
    global.__paArtErr = function (img) {
      if (!img) return;
      const key = img.dataset && img.dataset.artKey;
      if (key && BLOB_URLS[key]) {
        img.src = BLOB_URLS[key];
        return;
      }
      const orig = (key ? _directFileUrl(key) : (img.getAttribute('data-art-src') || img.getAttribute('src') || ''));
      if (orig.startsWith('data:')) return;
      const tries = Number(img.dataset.retried || '0');
      const baseDelays = [700, 1800, 3200];
      if (tries < baseDelays.length && orig) {
        img.dataset.retried = String(tries + 1);
        _errJitter = (_errJitter + 1) % 16;
        const delayMs = baseDelays[tries] + _errJitter * 160;
        setTimeout(() => {
          if (key && BLOB_URLS[key]) {
            img.src = BLOB_URLS[key];
          } else {
            img.src = orig;
          }
        }, delayMs);
        return;
      }
      img.onerror = null;
      img.src = BLOB_URLS.c_002 || `${ART_MAP.c_002}?${ART_VER}`;
    };
  }

  /**
   * Renders 1-of-1 cel-shaded card illustration HTML without tint distortion.
   */
  function renderCardArtwork(artKey, { fullArt = false, rarityTier = 1, plate = 'std', uid = null } = {}) {
    const canonKey = resolveCanonicalArtKey(artKey, fullArt);
    const src = artUrlFor(artKey, fullArt);
    const alt = `${canonKey} illustration`;
    const errAttr = `data-art-key="${canonKey}" data-art-src="${src}" onerror="window.__paArtErr && window.__paArtErr(this)"`;

    if (!fullArt) {
      return `<img class="card-art-img" src="${src}" alt="${alt}" loading="eager" draggable="false" ${errAttr} />`;
    }

    const isCrown = rarityTier === 6;
    const u = uid || nextUid('fa');
    return `
      <img class="card-art-img card-art-full-img" src="${src}" alt="${alt}" loading="eager" draggable="false" ${errAttr} />
      <div class="card-full-art-veil ${isCrown ? 'is-crown-veil' : ''}"></div>
      ${isCrown ? `
        <svg class="crown-filigree-svg" viewBox="0 0 240 336" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <defs>
            <linearGradient id="${u}_gold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#F7DC88"/>
              <stop offset="50%" stop-color="#C8952A"/>
              <stop offset="100%" stop-color="#F5D576"/>
            </linearGradient>
          </defs>
          <rect x="8" y="8" width="224" height="320" rx="8" fill="none" stroke="url(#${u}_gold)" stroke-width="1.6" stroke-opacity="0.88"/>
          <path d="M14,14 L34,14 L14,34 Z M226,14 L206,14 L226,34 Z M14,322 L34,322 L14,302 Z M226,322 L206,322 L226,302 Z"
                fill="url(#${u}_gold)" fill-opacity="0.9"/>
        </svg>
      ` : ''}
    `;
  }

  function renderCardBackSVG(uid = null) {
    const u = uid || nextUid('cb');
    return `<svg class="card-back-svg" viewBox="0 0 240 336" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>${halftonePattern(`${u}_ht`, '#E4BA4E', 0.12, 8, 1.1)}</defs>
      <rect width="240" height="336" rx="14" fill="#1E3548"/>
      <rect x="10" y="10" width="220" height="316" rx="9" fill="#233E54" stroke="#E0BC68" stroke-width="2.6"/>
      <rect x="18" y="18" width="204" height="300" rx="6" fill="url(#${u}_ht)" stroke="#D4AF5A" stroke-width="1.1"/>
      <g transform="translate(120, 168)">
        <circle r="68" fill="#1A2E3F" stroke="#E0BC68" stroke-width="2.6"/>
        <circle r="54" fill="none" stroke="#D4AF5A" stroke-width="1.2" stroke-dasharray="4 3"/>
        <path d="M0,-58 L11,-11 L58,0 L11,11 L0,58 L-11,11 L-58,0 L-11,-11 Z"
              fill="#C43E2F" stroke="#E8C97A" stroke-width="1.8" stroke-linejoin="round"/>
        <path d="M0,-38 L8,-8 L38,0 L8,8 L0,38 L-8,8 L-38,0 L-8,-8 Z"
              fill="#FBF5E6" stroke="${INK}" stroke-width="1.6"/>
        <circle r="11" fill="#E4BA4E" stroke="${INK}" stroke-width="2"/>
        <circle r="4.5" fill="#1E3548"/>
      </g>
      <g fill="#E0BC68">
        <circle cx="28" cy="28" r="3.5"/><circle cx="212" cy="28" r="3.5"/>
        <circle cx="28" cy="308" r="3.5"/><circle cx="212" cy="308" r="3.5"/>
      </g>
      <text x="120" y="64" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="14" letter-spacing="3" fill="#F0D488" font-weight="600">POCKET ARENA</text>
      <text x="120" y="282" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="9" letter-spacing="2.2" fill="#E0BC68" opacity="0.85">SERIES I • 168</text>
    </svg>`;
  }

  function renderAffinityIconSVG(affinityKey, size = 16) {
    const paths = {
      martial:  '<path d="M13 3L5 11l2 2 8-8zM4 12l-1 1 2 2 1-1z" fill="currentColor" stroke="#1A1714" stroke-width="1"/>',
      arcane:   '<path d="M8 1.5l2 4.5 4.5 2-4.5 2-2 4.5-2-4.5L1.5 8 6 6z" fill="currentColor" stroke="#1A1714" stroke-width="1"/>',
      venom:    '<path d="M8 2C5 6 3.5 8.2 3.5 10.5a4.5 4.5 0 009 0C12.5 8.2 11 6 8 2z" fill="currentColor" stroke="#1A1714" stroke-width="1"/>',
      radiant:  '<circle cx="8" cy="8" r="3.5" fill="currentColor" stroke="#1A1714" stroke-width="1"/><path d="M8 1v2.2M8 12.8V15M1 8h2.2M12.8 8H15M3 3l1.6 1.6M11.4 11.4L13 13M13 3l-1.6 1.6M4.6 11.4L3 13" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
      infernal: '<path d="M8 1.5c1.5 3 4.5 4.5 4.5 8.2a4.5 4.5 0 01-9 0c0-2 1-3.5 2-4.5 0 1.4 1 2 1.8 2-.2-2 0-4 .7-5.7z" fill="currentColor" stroke="#1A1714" stroke-width="1"/>',
      colossal: '<path d="M8 2L2 6v4l6 4 6-4V6z" fill="currentColor" stroke="#1A1714" stroke-width="1"/>',
      draconic: '<path d="M2 12c2-6 5-9 11-9-1 4-2 6-5 8l4 1-6 2-4-2z" fill="currentColor" stroke="#1A1714" stroke-width="1"/>',
    };
    return `<svg class="affinity-icon" width="${size}" height="${size}" viewBox="0 0 16 16" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${paths[affinityKey] || paths.martial}</svg>`;
  }

  function _packCrimpLines(xStart, xEnd, step, y1, y2, color, opacity) {
    let out = '';
    for (let x = xStart; x <= xEnd; x += step) {
      out += `<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="${color}" stroke-width="1" stroke-opacity="${opacity}"/>`;
    }
    return out;
  }

  function renderPackArtSVG(pack, uid = null) {
    const u = uid || nextUid('pk');
    const featured = (global.CardData && global.CardData.CARD_BY_ID[pack.featuredCardId]) || null;
    const artKey = featured ? featured.artKey : 'c_025';
    const isFull = Boolean(FULL_ART_MAP[artKey]);
    const canonKey = resolveCanonicalArtKey(artKey, isFull);
    const imgSrc = artUrlFor(artKey, isFull);
    const pal = pack.palette;
    return `<svg class="pack-cover-svg" viewBox="0 0 240 340" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" aria-hidden="true">
      <defs>
        <clipPath id="${u}_win"><circle cx="120" cy="174" r="78"/></clipPath>
        ${halftonePattern(`${u}_ht`, pal.accent, 0.14, 7, 1.0)}
        <linearGradient id="${u}_foil" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.24"/>
          <stop offset="42%" stop-color="#FFFFFF" stop-opacity="0"/>
          <stop offset="68%" stop-color="${pal.accent}" stop-opacity="0.20"/>
          <stop offset="100%" stop-color="#000000" stop-opacity="0.24"/>
        </linearGradient>
        <linearGradient id="${u}_crimp" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#111214" stop-opacity="0.52"/>
          <stop offset="50%" stop-color="${pal.accent}" stop-opacity="0.28"/>
          <stop offset="100%" stop-color="#111214" stop-opacity="0.52"/>
        </linearGradient>
      </defs>
      <rect width="240" height="340" rx="9" fill="${pal.bg}"/>
      <rect width="240" height="340" rx="9" fill="url(#${u}_ht)"/>
      <rect x="0" y="0" width="240" height="22" rx="6" fill="url(#${u}_crimp)"/>
      ${_packCrimpLines(8, 232, 6, 2, 20, pal.trim, 0.34)}
      <path d="M0,22 L240,22" stroke="${pal.accent}" stroke-width="1.2" opacity="0.55"/>
      <rect x="6" y="22" width="2" height="298" fill="${pal.accent}" opacity="0.28"/>
      <rect x="232" y="22" width="2" height="298" fill="${pal.accent}" opacity="0.28"/>
      <rect x="14" y="48" width="212" height="264" rx="6" fill="none" stroke="${pal.accent}" stroke-width="2"/>
      <image data-art-key="${canonKey}" href="${imgSrc}" xlink:href="${imgSrc}" x="36" y="88" width="168" height="176" preserveAspectRatio="xMidYMid slice" clip-path="url(#${u}_win)" />
      <circle cx="120" cy="174" r="78" fill="none" stroke="${pal.accent}" stroke-width="3.6"/>
      <circle cx="120" cy="174" r="84" fill="none" stroke="${pal.trim}" stroke-width="1" stroke-dasharray="4 3"/>
      <text x="120" y="74" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="9" letter-spacing="2.4" fill="${pal.accent}">POCKET ARENA • 5 CARDS</text>
      <text x="120" y="279" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="18.5" font-weight="700" fill="${pal.ink}">${pack.name}</text>
      <text x="120" y="298" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="8.6" letter-spacing="0.6" fill="${pal.trim}" opacity="0.92">${pack.subtitle.toUpperCase()}</text>
      <rect width="240" height="340" rx="9" fill="url(#${u}_foil)"/>
      <rect x="0" y="320" width="240" height="20" fill="url(#${u}_crimp)"/>
      ${_packCrimpLines(8, 232, 6, 322, 338, pal.trim, 0.3)}
      <path d="M0,320 L240,320" stroke="${pal.accent}" stroke-width="1.2" opacity="0.55"/>
    </svg>`;
  }

  /**
   * Custom Collector Booster Pack Back Art SVG (with vertical foil back-fin seam,
   * bespoke Set Crest medallion, contents breakdown plate, and stamped serial number).
   */
  function renderPackBackSVG(pack, serialNum = 1, uid = null) {
    const u = uid || nextUid('pkb');
    const pal = pack.palette || { bg: '#203F36', accent: '#D5B15B', trim: '#E8DEC7', ink: '#FBF9F4' };
    const serialStr = String(serialNum).padStart(2, '0');

    let crestSvg = '';
    if (pack.id === 'iron') {
      // Iron & Arcana: Crossed Runeblade & Astral Compass Rose + Gear Ring
      crestSvg = `
        <circle r="48" fill="none" stroke="${pal.accent}" stroke-width="1.6" stroke-dasharray="6 3"/>
        <polygon points="0,-42 10,-10 42,0 10,10 0,42 -10,10 -42,0 -10,-10" fill="${pal.bg}" stroke="${pal.accent}" stroke-width="2.2"/>
        <path d="M-26,26 L24,-24 M16,-26 L26,-26 L26,-16" stroke="${pal.ink}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M-28,20 L-20,28 M-31,29 L-25,33" stroke="${pal.accent}" stroke-width="2.4" stroke-linecap="round"/>
        <circle r="11" fill="${pal.accent}" stroke="#151412" stroke-width="1.8"/>
        <circle r="4" fill="${pal.bg}"/>
      `;
    } else if (pack.id === 'abyss') {
      // Celestial & Abyss: Eclipse Crescent, Twin Seraph Wings & Radiant Halo
      crestSvg = `
        <ellipse cx="0" cy="-34" rx="22" ry="5.5" fill="none" stroke="${pal.accent}" stroke-width="2.2"/>
        <path d="M-46,6 C-34,-18 -16,-22 -8,-6 C-22,-4 -34,6 -46,6 Z" fill="${pal.trim}" fill-opacity="0.88" stroke="${pal.accent}" stroke-width="1.6"/>
        <path d="M46,6 C34,-18 16,-22 8,-6 C22,-4 34,6 46,6 Z" fill="${pal.trim}" fill-opacity="0.88" stroke="${pal.accent}" stroke-width="1.6"/>
        <path d="M-38,20 C-24,4 -12,2 -6,12 C-18,16 -28,22 -38,20 Z" fill="${pal.accent}" fill-opacity="0.72"/>
        <path d="M38,20 C24,4 12,2 6,12 C18,16 28,22 38,20 Z" fill="${pal.accent}" fill-opacity="0.72"/>
        <circle r="20" fill="#171215" stroke="${pal.accent}" stroke-width="2.4"/>
        <path d="M4,-14 A14,14 0 1,0 4,14 A10,10 0 1,1 4,-14 Z" fill="${pal.accent}"/>
      `;
    } else {
      // Primordial Crown: Faceted Sovereign D20 & 3-Point Crown Medallion
      crestSvg = `
        <polygon points="0,-44 38,-22 38,22 0,44 -38,22 -38,-22" fill="#14171C" stroke="${pal.accent}" stroke-width="2.4" stroke-linejoin="round"/>
        <polygon points="0,-32 27,-15 0,24 -27,-15" fill="none" stroke="${pal.trim}" stroke-width="1.3" opacity="0.8"/>
        <path d="M-20,-6 L-14,-22 L0,-11 L14,-22 L20,-6 Z" fill="${pal.accent}" stroke="#14171C" stroke-width="1.4" stroke-linejoin="round"/>
        <text x="0" y="14" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="13" font-weight="800" fill="${pal.ink}">d20</text>
      `;
    }

    return `<svg class="pack-cover-svg pack-back-svg" viewBox="0 0 240 340" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        ${halftonePattern(`${u}_ht`, pal.accent, 0.12, 8, 1.0)}
        <linearGradient id="${u}_fin" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#000000" stop-opacity="0.38"/>
          <stop offset="35%" stop-color="#FFFFFF" stop-opacity="0.24"/>
          <stop offset="68%" stop-color="${pal.accent}" stop-opacity="0.22"/>
          <stop offset="100%" stop-color="#000000" stop-opacity="0.44"/>
        </linearGradient>
        <linearGradient id="${u}_sheen" x1="1" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.18"/>
          <stop offset="50%" stop-color="#FFFFFF" stop-opacity="0"/>
          <stop offset="100%" stop-color="#000000" stop-opacity="0.26"/>
        </linearGradient>
      </defs>
      <rect width="240" height="340" rx="9" fill="${pal.bg}"/>
      <rect width="240" height="340" rx="9" fill="url(#${u}_ht)"/>

      <!-- Top & Bottom Crimped Foil Seals -->
      <rect x="0" y="0" width="240" height="22" rx="6" fill="#0E1012" opacity="0.44"/>
      ${_packCrimpLines(8, 232, 6, 2, 20, pal.trim, 0.36)}
      <path d="M0,22 L240,22" stroke="${pal.accent}" stroke-width="1.3" opacity="0.65"/>

      <rect x="0" y="320" width="240" height="20" rx="6" fill="#0E1012" opacity="0.44"/>
      ${_packCrimpLines(8, 232, 6, 322, 338, pal.trim, 0.34)}
      <path d="M0,320 L240,320" stroke="${pal.accent}" stroke-width="1.3" opacity="0.65"/>

      <!-- Outer Ornate Back Frame -->
      <rect x="14" y="32" width="212" height="278" rx="7" fill="none" stroke="${pal.accent}" stroke-width="1.8" opacity="0.88"/>
      <rect x="19" y="37" width="202" height="268" rx="5" fill="none" stroke="${pal.trim}" stroke-width="0.9" stroke-dasharray="3 3" opacity="0.55"/>

      <!-- Center Vertical Foil Back-Fin Seam (Authentic Booster Wrapper Spine!) -->
      <rect x="113" y="0" width="14" height="340" fill="url(#${u}_fin)"/>
      <line x1="113" y1="0" x2="113" y2="340" stroke="#0B0C0E" stroke-width="1" stroke-opacity="0.45"/>
      <line x1="127" y1="0" x2="127" y2="340" stroke="${pal.accent}" stroke-width="0.9" stroke-opacity="0.45"/>

      <!-- Top Back Header -->
      <rect x="44" y="45" width="152" height="18" rx="9" fill="#121316" fill-opacity="0.68" stroke="${pal.accent}" stroke-width="1.1"/>
      <text x="120" y="57.5" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="7.8" font-weight="700" letter-spacing="1.8" fill="${pal.accent}">SEALED FOIL • BACK</text>

      <!-- Custom Set Crest Medallion -->
      <g transform="translate(120, 134)">
        <circle r="56" fill="#121316" fill-opacity="0.62" stroke="${pal.accent}" stroke-width="2.4"/>
        ${crestSvg}
      </g>

      <!-- Collector Contents & Odds Plate -->
      <rect x="26" y="204" width="188" height="62" rx="6" fill="#121316" fill-opacity="0.72" stroke="${pal.accent}" stroke-width="1.3"/>
      <text x="120" y="220" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="13.5" font-weight="700" fill="${pal.ink}">${pack.name}</text>
      <text x="120" y="233" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="7.6" letter-spacing="1.2" fill="${pal.trim}" opacity="0.9">5 RANDOM CARDS • 168-CARD SERIES</text>
      <line x1="38" y1="240" x2="202" y2="240" stroke="${pal.accent}" stroke-width="0.8" opacity="0.45"/>
      <text x="62" y="254" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="7.5" font-weight="700" fill="${pal.accent}">1–3: ◊–◊◊</text>
      <text x="120" y="254" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="7.5" font-weight="700" fill="${pal.trim}">4: GEAR d6</text>
      <text x="178" y="254" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="7.5" font-weight="700" fill="${pal.accent}">5: d100 ★/👑</text>

      <!-- Bottom Foil Serial Number & Studio Seal -->
      <rect x="26" y="274" width="136" height="24" rx="5" fill="#101214" fill-opacity="0.78" stroke="${pal.trim}" stroke-width="1" stroke-opacity="0.5"/>
      <text x="94" y="289.5" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="9" font-weight="700" letter-spacing="1.4" fill="${pal.ink}">PACK NO. ${serialStr} / 07</text>

      <g transform="translate(184, 274)">
        <rect width="30" height="24" rx="5" fill="#C43E2F" stroke="${pal.accent}" stroke-width="1.3"/>
        <text x="15" y="16.5" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="13" font-weight="700" fill="#FBF9F4">印</text>
      </g>

      <!-- Tear Notch Triangles on Left/Right Neck -->
      <polygon points="0,34 8,38 0,42" fill="${pal.accent}"/>
      <polygon points="240,34 232,38 240,42" fill="${pal.accent}"/>

      <rect width="240" height="340" rx="9" fill="url(#${u}_sheen)"/>
    </svg>`;
  }

  function renderDieFaceSVG(value = 6, size = 34) {
    const v = Math.max(1, Math.min(6, Math.round(value)));
    const coords = {
      1: [[17, 17]],
      2: [[10, 10], [24, 24]],
      3: [[10, 10], [17, 17], [24, 24]],
      4: [[10, 10], [24, 10], [10, 24], [24, 24]],
      5: [[10, 10], [24, 10], [17, 17], [10, 24], [24, 24]],
      6: [[10, 9],  [24, 9],  [10, 17], [24, 17], [10, 25], [24, 25]],
    };
    const pips = coords[v].map(([x, y]) =>
      `<circle cx="${x}" cy="${y}" r="3.1" fill="${v === 1 ? '#C43E2F' : '#1C1B18'}"/>`
    ).join('');
    return `<svg width="${size}" height="${size}" viewBox="0 0 34 34" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="1.5" y="1.5" width="31" height="31" rx="6" fill="#FBF8F1" stroke="#1C1B18" stroke-width="2"/>
      ${pips}
    </svg>`;
  }

  function renderD20SVG(value = 20, size = 40) {
    const v = Math.max(1, Math.min(20, Math.round(value)));
    return `<svg width="${size}" height="${size}" viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <polygon points="20,2 36,11 36,29 20,38 4,29 4,11" fill="#E8C66B" stroke="#1C1B18" stroke-width="2" stroke-linejoin="round"/>
      <polygon points="20,6 32,13 20,30 8,13" fill="#F6E3A6" stroke="#8C6718" stroke-width="1" stroke-linejoin="round"/>
      <line x1="20" y1="2" x2="20" y2="6" stroke="#8C6718" stroke-width="1"/>
      <line x1="4" y1="11" x2="8" y2="13" stroke="#8C6718" stroke-width="1"/>
      <line x1="36" y1="11" x2="32" y2="13" stroke="#8C6718" stroke-width="1"/>
      <line x1="20" y1="38" x2="20" y2="30" stroke="#8C6718" stroke-width="1"/>
      <text x="20" y="21.5" text-anchor="middle" dominant-baseline="middle" font-family="JetBrains Mono, monospace" font-size="13" font-weight="800" fill="${v === 1 ? '#C43E2F' : '#1C1B18'}">${v}</text>
    </svg>`;
  }

  // Warm the 3 booster pack cover illustrations on load
  if (typeof window !== 'undefined' && typeof Image !== 'undefined') {
    window.addEventListener('load', () => {
      preloadArtKeys(['c_155', 'c_020', 'c_025']);
    });
  }

  global.ArtStudio = {
    nextUid,
    ART_MAP,
    FULL_ART_MAP,
    artUrlFor,
    preloadArtKeys,
    renderCardArtwork,
    renderCardBackSVG,
    renderAffinityIconSVG,
    renderPackArtSVG,
    renderPackBackSVG,
    renderDieFaceSVG,
    renderD20SVG,
  };
})(typeof window !== 'undefined' ? window : globalThis);
