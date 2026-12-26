/* =================================================================
   Pocket Arena — Art Studio Module
   35 hand-inked character artworks + 12 item/upgrade artworks
   in assets/art/ with subtle print-plate ink tints.
   ================================================================= */
(function (global) {
  'use strict';

  const ART_VER = 'v=15';

  let _uidCounter = 0;
  function nextUid(prefix = 'pa') {
    return `${prefix}_${++_uidCounter}`;
  }

  const INK = '#1A1714';

  const FULL_ART_MAP = {
    dragon:    'assets/art/dragon_full.jpg',
    titan:     'assets/art/titan_full.jpg',
    trickster: 'assets/art/trickster_full.jpg',
    phoenix:   'assets/art/phoenix_full.jpg',
    serpent:   'assets/art/serpent_full.jpg',
    valkyrie:  'assets/art/valkyrie_full.jpg',
    oni:       'assets/art/oni_full.jpg',
    demigod:   'assets/art/demigod.jpg',
    eclipse:   'assets/art/eclipse.jpg',
  };

  const ART_MAP = {
    zombie:      'assets/art/zombie.jpg',
    human:       'assets/art/human.jpg',
    tanker:      'assets/art/tanker.jpg',
    poisoner:    'assets/art/poisoner.jpg',
    fighter:     'assets/art/fighter.jpg',
    wizard:      'assets/art/wizard.jpg',
    speedster:   'assets/art/speedster.jpg',
    trickster:   'assets/art/trickster.jpg',
    angel:       'assets/art/angel.jpg',
    demon:       'assets/art/demon.jpg',
    titan:       'assets/art/titan.jpg',
    dragon:      'assets/art/dragon.jpg',
    demigod:     'assets/art/demigod.jpg',
    eclipse:     'assets/art/eclipse.jpg',
    samurai:     'assets/art/samurai.jpg',
    archer:      'assets/art/archer.jpg',
    monk:        'assets/art/monk.jpg',
    assassin:    'assets/art/assassin.jpg',
    necromancer: 'assets/art/necromancer.jpg',
    druid:       'assets/art/druid.jpg',
    valkyrie:    'assets/art/valkyrie.jpg',
    oni:         'assets/art/oni.jpg',
    golem:       'assets/art/golem.jpg',
    serpent:     'assets/art/serpent.jpg',
    phoenix:     'assets/art/phoenix.jpg',
    tengu:       'assets/art/tengu.jpg',
    paladin:     'assets/art/paladin.jpg',
    witch:       'assets/art/witch.jpg',
    item_ramen:  'assets/art/item_ramen.jpg',
    item_vial:   'assets/art/item_vial.jpg',
    item_shield: 'assets/art/item_shield.jpg',
    item_scroll: 'assets/art/item_scroll.jpg',
    item_chili:  'assets/art/item_chili.jpg',
    item_teacup: 'assets/art/item_teacup.jpg',
    item_thorns: 'assets/art/item_thorns.jpg',
    item_dice:   'assets/art/item_dice.jpg',
    item_fan:    'assets/art/item_fan.jpg',
    item_mirror: 'assets/art/item_mirror.jpg',
    item_katana: 'assets/art/item_katana.jpg',
    item_crown:  'assets/art/item_crown.jpg',
  };

  function artUrlFor(artKey, fullArt = false) {
    const base = (fullArt && FULL_ART_MAP[artKey])
      ? FULL_ART_MAP[artKey]
      : (ART_MAP[artKey] || ART_MAP.human);
    return `${base}?${ART_VER}`;
  }

  function halftonePattern(id, color = '#1A1714', opacity = 0.12, spacing = 7, r = 1.2) {
    return `<pattern id="${id}" width="${spacing}" height="${spacing}" patternUnits="userSpaceOnUse">
      <circle cx="${spacing * 0.5}" cy="${spacing * 0.5}" r="${r}" fill="${color}" fill-opacity="${opacity}"/>
    </pattern>`;
  }

  /**
   * Renders hand-inked illustration HTML with subtle print-plate tint.
   */
  function renderCardArtwork(artKey, { fullArt = false, rarityTier = 1, plate = 'std', uid = null } = {}) {
    const src = artUrlFor(artKey, fullArt);
    const alt = `${artKey} illustration`;
    const plateCls = plate && plate !== 'std' ? `plate-${plate}` : '';

    if (!fullArt) {
      return `<img class="card-art-img ${plateCls}" src="${src}" alt="${alt}" loading="eager" decoding="async" draggable="false" />`;
    }

    const isCrown = rarityTier === 6;
    const u = uid || nextUid('fa');
    return `
      <img class="card-art-img card-art-full-img ${plateCls}" src="${src}" alt="${alt}" loading="eager" decoding="async" draggable="false" />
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

  function renderPackArtSVG(pack, uid = null) {
    const u = uid || nextUid('pk');
    const featured = (global.CardData && global.CardData.CARD_BY_ID[pack.featuredCardId]) || null;
    const artKey = featured ? featured.artKey : 'demigod';
    const imgSrc = artUrlFor(artKey, Boolean(FULL_ART_MAP[artKey]));
    const pal = pack.palette;
    return `<svg class="pack-cover-svg" viewBox="0 0 240 340" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <clipPath id="${u}_win"><circle cx="120" cy="174" r="78"/></clipPath>
        ${halftonePattern(`${u}_ht`, pal.accent, 0.14, 7, 1.0)}
        <linearGradient id="${u}_foil" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.22"/>
          <stop offset="45%" stop-color="#FFFFFF" stop-opacity="0"/>
          <stop offset="68%" stop-color="${pal.accent}" stop-opacity="0.18"/>
          <stop offset="100%" stop-color="#000000" stop-opacity="0.22"/>
        </linearGradient>
      </defs>
      <rect width="240" height="340" rx="8" fill="${pal.bg}"/>
      <rect width="240" height="340" rx="8" fill="url(#${u}_ht)"/>
      <rect x="6" y="0" width="2" height="340" fill="${pal.accent}" opacity="0.28"/>
      <rect x="232" y="0" width="2" height="340" fill="${pal.accent}" opacity="0.28"/>
      <rect x="14" y="48" width="212" height="264" rx="6" fill="none" stroke="${pal.accent}" stroke-width="2"/>
      <image href="${imgSrc}" x="36" y="88" width="168" height="176" preserveAspectRatio="xMidYMin slice" clip-path="url(#${u}_win)" />
      <circle cx="120" cy="174" r="78" fill="none" stroke="${pal.accent}" stroke-width="3.6"/>
      <circle cx="120" cy="174" r="84" fill="none" stroke="${pal.trim}" stroke-width="1" stroke-dasharray="4 3"/>
      <text x="120" y="74" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="9" letter-spacing="2.4" fill="${pal.accent}">POCKET ARENA • 5 CARDS</text>
      <text x="120" y="279" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="18.5" font-weight="700" fill="${pal.ink}">${pack.name}</text>
      <text x="120" y="298" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="8.6" letter-spacing="0.6" fill="${pal.trim}" opacity="0.92">${pack.subtitle.toUpperCase()}</text>
      <rect width="240" height="340" rx="8" fill="url(#${u}_foil)"/>
      <rect x="0" y="320" width="240" height="20" fill="#101214" opacity="0.32"/>
      <path d="M0,320 L240,320" stroke="${pal.accent}" stroke-width="1.2" opacity="0.5"/>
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

  // Gently warm remaining artworks in small batches during idle time after initial load
  if (typeof window !== 'undefined' && typeof Image !== 'undefined') {
    window.addEventListener('load', () => {
      const urls = Array.from(new Set([
        ...Object.values(ART_MAP),
        ...Object.values(FULL_ART_MAP),
      ])).map(p => `${p}?${ART_VER}`);
      let idx = 0;
      const schedule = window.requestIdleCallback || ((cb) => setTimeout(cb, 120));
      const pump = () => {
        const end = Math.min(urls.length, idx + 4);
        for (; idx < end; idx++) {
          const img = new Image();
          img.decoding = 'async';
          img.src = urls[idx];
        }
        if (idx < urls.length) schedule(pump);
      };
      schedule(pump);
    });
  }

  global.ArtStudio = {
    nextUid,
    ART_MAP,
    FULL_ART_MAP,
    artUrlFor,
    renderCardArtwork,
    renderCardBackSVG,
    renderAffinityIconSVG,
    renderPackArtSVG,
    renderDieFaceSVG,
    renderD20SVG,
  };
})(typeof window !== 'undefined' ? window : globalThis);
