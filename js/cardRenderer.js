/* =================================================================
   Pocket Arena — Interactive Card DOM Renderer
   Supports grid / battle / inspect / mini variants, live 3D tilt,
   foil shaders (holo / prismatic / rainbow / crown), and flip state.
   ================================================================= */
(function (global) {
  'use strict';

  const CD = global.CardData;
  const CE = global.CombatEngine;
  const Art = global.ArtStudio;

  function attachTiltHandlers(el) {
    let rafId = null;
    const onMove = (e) => {
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const clientY = e.touches ? e.touches[0].clientY : e.clientY;
      const px = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const py = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      const rx = (0.5 - py) * 18;
      const ry = (px - 0.5) * 20;
      const hyp = Math.min(1, Math.hypot(px - 0.5, py - 0.5) * 2);

      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        el.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
        el.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
        el.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
        el.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
        el.style.setProperty('--hyp', hyp.toFixed(2));
        el.classList.add('is-tilting');
      });
    };
    const onLeave = () => {
      if (rafId) cancelAnimationFrame(rafId);
      el.style.setProperty('--rx', '0deg');
      el.style.setProperty('--ry', '0deg');
      el.style.setProperty('--mx', '50%');
      el.style.setProperty('--my', '50%');
      el.style.setProperty('--hyp', '0');
      el.classList.remove('is-tilting');
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onLeave);
    el.addEventListener('pointercancel', onLeave);
  }

  function attackBadgeText(atkName) {
    const def = CE.attacks_dict[atkName];
    if (!def) return '';
    const p = Math.round(def.physical_damage);
    const m = Math.round(def.magic_damage);
    if (def.types.includes('counter')) return 'SHLD';
    if (def.types.includes('poison2')) return 'PSN';
    if (p > 0 && m > 0) return `${p}+${m}`;
    return String(p || m);
  }

  function createCardElement(card, options = {}) {
    const {
      variant = 'grid',      // 'grid' | 'battle' | 'inspect' | 'mini'
      flair = 0,
      count = null,
      isNew = false,
      inDeck = false,
      locked = false,
      faceDown = false,
      tilt = (variant !== 'mini' && !locked),
      onClick = null,
      entity = null,         // live combat entity for battle variant
    } = options;

    const rarity = CD.RARITIES[card.rarityTier];
    const affinity = CD.AFFINITIES[card.affinity];
    const stats = entity
      ? {
          hp: Math.max(0, Math.round(entity.health)),
          maxHp: Math.round(entity.original_health),
          mp: Math.max(0, Math.round(entity.mana)),
          maxMp: Math.round(entity.original_mana),
          pAtk: Math.round(entity.physical_attack),
          pDef: Math.round(entity.physical_defense),
          mAtk: Math.round(entity.magic_attack),
          mDef: Math.round(entity.magic_defense),
          spd: Math.round(entity.speed),
        }
      : (() => {
          const s = CD.getScaledStats(card, flair);
          return { ...s, maxHp: s.hp, maxMp: s.mp };
        })();
    const cp = CD.computeCardPower(card, flair);

    const wrap = document.createElement('div');
    wrap.className = [
      'tcg-card-wrap',
      `variant-${variant}`,
      `rarity-${rarity.key}`,
      `foil-${rarity.foil}`,
      rarity.fullArt ? 'is-full-art' : 'is-framed',
      locked ? 'is-locked' : '',
      inDeck ? 'is-in-deck' : '',
      faceDown ? 'is-face-down' : '',
    ].filter(Boolean).join(' ');
    wrap.dataset.cardId = card.id;
    wrap.dataset.rarity = String(card.rarityTier);
    wrap.style.setProperty('--aff-color', affinity.color);
    wrap.style.setProperty('--aff-soft', affinity.soft);
    wrap.style.setProperty('--rar-color', rarity.color);
    wrap.style.setProperty('--rar-accent', rarity.accent);

    const uid = Art.nextUid('card');

    const atkListHtml = variant === 'mini'
      ? ''
      : card.attacks.slice(0, variant === 'inspect' ? 4 : 2).map(a => {
          const def = CE.attacks_dict[a] || {};
          const cost = def.mana_cost ? Math.round(def.mana_cost) : 0;
          const isMagic = (def.magic_damage || 0) > (def.physical_damage || 0);
          return `<div class="card-move">
            <span class="move-cost ${isMagic ? 'is-magic' : ''}" title="${cost} MP">${cost}</span>
            <span class="move-name">${a}</span>
            <span class="move-dmg">${attackBadgeText(a)}</span>
          </div>`;
        }).join('');

    const flairHtml = flair > 0
      ? `<span class="card-flair-pips" title="Flair Rank ${flair}">${'✦'.repeat(Math.min(3, flair))}</span>`
      : '';

    const artSvg = Art.renderCardArtwork(card.artKey, {
      fullArt: rarity.fullArt,
      rarityTier: card.rarityTier,
      uid,
    });

    const hpBarHtml = (variant === 'battle' || variant === 'mini') ? `
      <div class="card-live-bars">
        <div class="live-bar hp-bar">
          <div class="live-bar-fill" style="width:${Math.max(0, Math.min(100, (stats.hp / Math.max(1, stats.maxHp)) * 100))}%"></div>
        </div>
        ${variant === 'battle' ? `<div class="live-bar mp-bar"><div class="live-bar-fill" style="width:${Math.max(0, Math.min(100, (stats.mp / Math.max(1, stats.maxMp)) * 100))}%"></div></div>` : ''}
      </div>
    ` : '';

    const traitPillHtml = (variant !== 'mini' && card.traits.length > 0)
      ? `<div class="card-trait-row">${card.traits.slice(0, variant === 'inspect' ? 4 : 2).map(t => `<span class="card-trait-chip">${t}</span>`).join('')}</div>`
      : '';

    const faceFront = `
      <div class="tcg-card-face tcg-card-front">
        <div class="card-surface">
          ${rarity.fullArt ? `<div class="card-full-art-layer">${artSvg}</div>` : ''}
          <div class="card-foil-layer"></div>
          <div class="card-glare-layer"></div>

          <div class="card-content">
            <div class="card-header">
              <div class="card-title-group">
                <span class="card-name">${card.name}</span>
                ${rarity.tier === 4 ? '<span class="card-ex-tag">EX</span>' : ''}
              </div>
              <div class="card-hp-group">
                <span class="hp-lbl">HP</span>
                <span class="hp-val" data-role="hp-val">${stats.hp}</span>
                <span class="card-aff-stamp" style="color:${affinity.color}">${Art.renderAffinityIconSVG(card.affinity, variant === 'mini' ? 11 : 14)}</span>
              </div>
            </div>

            ${!rarity.fullArt ? `
              <div class="card-art-window">
                ${artSvg}
                <div class="art-win-foil"></div>
                ${flairHtml}
              </div>
            ` : `<div class="card-full-art-spacer">${flairHtml}</div>`}

            ${hpBarHtml}

            ${variant !== 'mini' ? `
              <div class="card-stat-ribbon">
                <span title="Power Rating">CP <b>${cp}</b></span>
                <span title="Physical Attack">ATK <b data-role="atk-val">${stats.pAtk}</b></span>
                <span title="Magic Attack">mATK <b data-role="matk-val">${stats.mAtk}</b></span>
                <span title="Speed">SPD <b data-role="spd-val">${stats.spd}</b></span>
              </div>
              <div class="card-moves">${atkListHtml}</div>
              ${traitPillHtml}
              <div class="card-footer">
                <span class="card-set-num">${card.setNum}</span>
                <span class="card-rarity-sigil" title="${rarity.label}">${rarity.symbol}</span>
                <span class="card-weakness" title="Weak to ${CD.AFFINITIES[affinity.weakTo].label}">WK ${Art.renderAffinityIconSVG(affinity.weakTo, 11)}</span>
              </div>
            ` : `
              <div class="mini-cp-row">
                <span class="card-rarity-sigil">${rarity.symbol}</span>
                <span class="mini-hp-txt" data-role="hp-txt">${stats.hp}/${stats.maxHp}</span>
              </div>
            `}
          </div>

          ${locked ? `<div class="card-locked-overlay"><span>${card.setNum}</span><strong>Uncollected</strong></div>` : ''}
        </div>
      </div>
    `;

    const faceBack = faceDown ? `
      <div class="tcg-card-face tcg-card-back">
        ${Art.renderCardBackSVG(`${uid}_bk`)}
      </div>
    ` : '';

    wrap.innerHTML = `
      <div class="tcg-card-inner">
        ${faceFront}
        ${faceBack}
      </div>
      ${isNew ? '<span class="card-badge badge-new">NEW</span>' : ''}
      ${inDeck ? '<span class="card-badge badge-deck">DECK</span>' : ''}
      ${(count !== null && count > 1 && variant === 'grid') ? `<span class="card-badge badge-count">×${count}</span>` : ''}
    `;

    if (tilt) attachTiltHandlers(wrap);
    if (typeof onClick === 'function') {
      wrap.addEventListener('click', (e) => onClick(card, wrap, e));
    }
    return wrap;
  }

  /**
   * Smoothly updates a live battle card DOM node's HP, MP, and stats.
   */
  function updateBattleCardHUD(cardEl, entity) {
    if (!cardEl || !entity) return;
    const hp = Math.max(0, Math.round(entity.health));
    const maxHp = Math.max(1, Math.round(entity.original_health));
    const mp = Math.max(0, Math.round(entity.mana));
    const maxMp = Math.max(1, Math.round(entity.original_mana));

    const hpVal = cardEl.querySelector('[data-role="hp-val"]');
    if (hpVal) hpVal.textContent = String(hp);
    const hpTxt = cardEl.querySelector('[data-role="hp-txt"]');
    if (hpTxt) hpTxt.textContent = `${hp}/${maxHp}`;

    const hpFill = cardEl.querySelector('.hp-bar .live-bar-fill');
    if (hpFill) {
      const pct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
      hpFill.style.width = `${pct}%`;
      hpFill.dataset.state = pct < 25 ? 'low' : pct < 55 ? 'mid' : 'high';
    }
    const mpFill = cardEl.querySelector('.mp-bar .live-bar-fill');
    if (mpFill) {
      mpFill.style.width = `${Math.max(0, Math.min(100, (mp / maxMp) * 100))}%`;
    }

    const atkEl = cardEl.querySelector('[data-role="atk-val"]');
    if (atkEl) atkEl.textContent = String(Math.round(entity.physical_attack));
    const matkEl = cardEl.querySelector('[data-role="matk-val"]');
    if (matkEl) matkEl.textContent = String(Math.round(entity.magic_attack));
    const spdEl = cardEl.querySelector('[data-role="spd-val"]');
    if (spdEl) spdEl.textContent = String(Math.round(entity.speed));

    cardEl.classList.toggle('is-fainted', hp <= 0);
    cardEl.classList.toggle('is-poisoned', entity.traits.includes('Poison 1'));
    cardEl.classList.toggle('is-shielded', entity.traits.includes('Counter Shield'));
  }

  /**
   * Builds a lightweight Battle Card element directly from an Entity
   * (used for Classic Sandbox entities not in the 26-card catalog).
   */
  function createEntityCardElement(entity, variant = 'battle') {
    const catalogCard = entity.cardId && CD.CARD_BY_ID[entity.cardId];
    if (catalogCard) {
      return createCardElement(catalogCard, { variant, entity, tilt: variant === 'battle' });
    }
    const synthetic = {
      id: `syn_${entity.name}`,
      setNum: 'CL/00',
      name: entity.name,
      archetype: entity.name,
      artKey: entity.artKey || 'human',
      rarityTier: entity.rarityTier || 2,
      affinity: entity.affinity || 'martial',
      stats: {
        hp: Math.round(entity.original_health),
        mp: Math.round(entity.original_mana),
        pAtk: Math.round(entity.physical_attack),
        pDef: Math.round(entity.physical_defense),
        mAtk: Math.round(entity.magic_attack),
        mDef: Math.round(entity.magic_defense),
        spd: Math.round(entity.speed),
      },
      attacks: entity.attacks,
      traits: entity.traits,
      attackStyle: entity.attack_style,
      flavor: 'Classic sandbox contender.',
    };
    return createCardElement(synthetic, { variant, entity, tilt: variant === 'battle' });
  }

  global.CardRenderer = {
    createCardElement,
    createEntityCardElement,
    updateBattleCardHUD,
    attachTiltHandlers,
  };
})(typeof window !== 'undefined' ? window : globalThis);
