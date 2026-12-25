/* =================================================================
   Pocket Arena — Simplified Card DOM Renderer
   4 stats (CP, ATK, DEF, SPD), 2 Moves with 1–3 / 4–6 dice badges,
   and a highlighted Ability Box that animates when triggered.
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
      onInspect = null,
      entity = null,
    } = options;

    const rarity = CD.RARITIES[card.rarityTier];
    const affinity = CD.AFFINITIES[card.affinity];
    const stats = entity
      ? {
          hp: Math.max(0, Math.round(entity.hp)),
          maxHp: Math.round(entity.maxHp),
          atk: Math.round(entity.atk),
          def: Math.round(entity.def),
          spd: Math.round(entity.spd),
          shield: Math.round(entity.shield || 0),
          maxShield: Math.round(entity.maxShield || 0),
        }
      : (() => {
          const s = CD.getScaledStats(card, flair);
          return { ...s, maxHp: s.hp, shield: 0, maxShield: 0 };
        })();

    const cp = CD.computeCardPower(card, flair);
    const abilityId = entity ? entity.activeAbilityId : card.abilityId;
    const ability = CE.ABILITIES[abilityId] || CE.ABILITIES.iron_guard;
    const moves = entity ? entity.moves : card.moves;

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
      : moves.slice(0, 2).map((mName, idx) => {
          const def = CE.MOVES[mName] || { name: mName, mult: 1, isMagic: false, shortDesc: '' };
          const range = idx === 0 ? '1–3' : '4–6';
          const est = Math.round(stats.atk * def.mult);
          return `<div class="card-move" data-move-idx="${idx}" title="${def.shortDesc}">
            <span class="move-die-tag ${idx === 1 ? 'is-sig' : ''}">${range}</span>
            <span class="move-name">${def.name}</span>
            <span class="move-dmg">~${est}</span>
          </div>`;
        }).join('');

    const abilityBoxHtml = variant === 'mini' ? '' : `
      <div class="card-ability-box tone-${ability.tone}" data-ability-id="${ability.id}" title="${ability.fullText}">
        <div class="ability-head">
          <span class="ability-trigger">${ability.trigger}</span>
          <strong class="ability-name">${ability.name}</strong>
          ${ability.diceRule !== 'Always' ? `<span class="ability-die-req">${ability.diceRule}</span>` : ''}
        </div>
        <div class="ability-text">${ability.shortText}</div>
      </div>
    `;

    const flairHtml = flair > 0
      ? `<span class="card-flair-pips" title="Flair Rank ${flair}">${'✦'.repeat(Math.min(3, flair))}</span>`
      : '';

    const artSvg = Art.renderCardArtwork(card.artKey, {
      fullArt: rarity.fullArt,
      rarityTier: card.rarityTier,
      plate: card.plate || 'std',
      uid,
    });

    const hpBarHtml = (variant === 'battle' || variant === 'mini') ? `
      <div class="card-live-bars">
        <div class="live-bar hp-bar">
          <div class="live-bar-fill" style="width:${Math.max(0, Math.min(100, (stats.hp / Math.max(1, stats.maxHp)) * 100))}%"></div>
        </div>
        ${variant === 'battle' ? `<div class="live-bar shield-bar" ${stats.shield > 0 ? '' : 'hidden'}><div class="live-bar-fill" style="width:${Math.max(0, Math.min(100, (stats.shield / Math.max(1, stats.maxShield || stats.maxHp * 0.25)) * 100))}%"></div></div>` : ''}
      </div>
    ` : '';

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
                <span class="shield-chip" data-role="shield-chip" hidden>⛨ 0</span>
                <span class="poison-chip" data-role="poison-chip" hidden>PSN</span>
              </div>
            ` : `<div class="card-full-art-spacer">${flairHtml}<span class="shield-chip" data-role="shield-chip" hidden>⛨ 0</span><span class="poison-chip" data-role="poison-chip" hidden>PSN</span></div>`}

            ${hpBarHtml}

            ${variant !== 'mini' ? `
              <div class="card-stat-ribbon">
                <span title="Power Rating">CP <b>${cp}</b></span>
                <span title="Attack">ATK <b data-role="atk-val">${stats.atk}</b></span>
                <span title="Defense">DEF <b data-role="def-val">${stats.def}</b></span>
                <span title="Speed">SPD <b data-role="spd-val">${stats.spd}</b></span>
              </div>
              ${abilityBoxHtml}
              <div class="card-moves">${atkListHtml}</div>
              <div class="card-footer">
                <span class="card-set-num">${card.setNum}</span>
                <span class="card-rarity-sigil" title="${rarity.label}">${rarity.symbol}</span>
                <span class="card-weakness" title="1.5× weak to ${CD.AFFINITIES[affinity.weakTo].label}">WK ${Art.renderAffinityIconSVG(affinity.weakTo, 11)}</span>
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
      ${onInspect ? '<button class="card-inspect-btn" type="button" aria-label="Inspect card">i</button>' : ''}
    `;

    if (onInspect) {
      const btn = wrap.querySelector('.card-inspect-btn');
      if (btn) btn.addEventListener('click', (e) => {
        e.stopPropagation();
        onInspect(card, wrap, e);
      });
    }
    if (tilt) attachTiltHandlers(wrap);
    if (typeof onClick === 'function') {
      wrap.addEventListener('click', (e) => onClick(card, wrap, e));
    }
    return wrap;
  }

  /**
   * Smoothly updates a live battle card DOM node's HP, Shield, Stats & Statuses.
   */
  function updateBattleCardHUD(cardEl, entity) {
    if (!cardEl || !entity) return;
    const hp = Math.max(0, Math.round(entity.hp));
    const maxHp = Math.max(1, Math.round(entity.maxHp));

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

    const shieldBar = cardEl.querySelector('.shield-bar');
    const shieldChip = cardEl.querySelector('[data-role="shield-chip"]');
    const sh = Math.max(0, Math.round(entity.shield || 0));
    if (shieldBar) {
      shieldBar.hidden = sh <= 0;
      const f = shieldBar.querySelector('.live-bar-fill');
      if (f) f.style.width = `${Math.max(0, Math.min(100, (sh / Math.max(1, entity.maxShield || maxHp * 0.25)) * 100))}%`;
    }
    if (shieldChip) {
      shieldChip.hidden = sh <= 0;
      shieldChip.textContent = `⛨ ${sh}`;
    }

    const poisonChip = cardEl.querySelector('[data-role="poison-chip"]');
    if (poisonChip) poisonChip.hidden = !entity.poisoned;

    const atkEl = cardEl.querySelector('[data-role="atk-val"]');
    if (atkEl) atkEl.textContent = String(Math.round(entity.atk));
    const defEl = cardEl.querySelector('[data-role="def-val"]');
    if (defEl) defEl.textContent = String(Math.round(entity.def));
    const spdEl = cardEl.querySelector('[data-role="spd-val"]');
    if (spdEl) spdEl.textContent = String(Math.round(entity.spd));

    // Sync copied ability box if Mirror Mask changed activeAbilityId
    const abBox = cardEl.querySelector('.card-ability-box');
    const ab = CE.ABILITIES[entity.activeAbilityId];
    if (abBox && ab && abBox.dataset.abilityId !== ab.id) {
      abBox.dataset.abilityId = ab.id;
      abBox.className = `card-ability-box tone-${ab.tone}`;
      abBox.innerHTML = `
        <div class="ability-head">
          <span class="ability-trigger">${ab.trigger}</span>
          <strong class="ability-name">${ab.name}</strong>
          ${ab.diceRule !== 'Always' ? `<span class="ability-die-req">${ab.diceRule}</span>` : ''}
        </div>
        <div class="ability-text">${ab.shortText}</div>
      `;
    }

    cardEl.classList.toggle('is-fainted', hp <= 0);
    cardEl.classList.toggle('is-poisoned', !!entity.poisoned);
    cardEl.classList.toggle('is-shielded', sh > 0);
  }

  /**
   * Highlights the card's Ability Box and pops an unmistakable animated toast.
   */
  function triggerAbilityHighlight(cardEl, { name, toast, tone = 'gold', succeeded = true } = {}) {
    if (!cardEl) return;
    const abBox = cardEl.querySelector('.card-ability-box');
    if (abBox) {
      abBox.classList.remove('is-ability-firing', 'is-ability-missed');
      void abBox.offsetWidth; // restart CSS animation cleanly
      abBox.classList.add(succeeded ? 'is-ability-firing' : 'is-ability-missed');
      setTimeout(() => abBox.classList.remove('is-ability-firing', 'is-ability-missed'), 950);
    }

    const banner = document.createElement('div');
    banner.className = `ability-toast tone-${tone} ${succeeded ? '' : 'is-missed'}`;
    banner.innerHTML = `<strong>${succeeded ? '✦ ' : ''}${name}</strong>${toast ? `<span>${toast}</span>` : ''}`;
    cardEl.appendChild(banner);
    setTimeout(() => banner.remove(), 1100);
  }

  function highlightActiveMove(cardEl, moveIdx) {
    if (!cardEl) return;
    cardEl.querySelectorAll('.card-move').forEach(el => {
      el.classList.toggle('is-move-active', Number(el.dataset.moveIdx) === moveIdx);
    });
    setTimeout(() => {
      cardEl.querySelectorAll('.card-move').forEach(el => el.classList.remove('is-move-active'));
    }, 850);
  }

  function createEntityCardElement(entity, variant = 'battle') {
    const catalogCard = entity.cardId && CD.CARD_BY_ID[entity.cardId];
    if (catalogCard) {
      return createCardElement(catalogCard, { variant, entity, tilt: variant === 'battle' });
    }
    const synthetic = {
      id: `syn_${entity.name}`,
      setNum: 'CL/00',
      name: entity.name,
      artKey: entity.artKey || 'human',
      rarityTier: entity.rarityTier || 2,
      affinity: entity.affinity || 'martial',
      stats: { hp: entity.maxHp, atk: entity.baseStats.atk, def: entity.baseStats.def, spd: entity.baseStats.spd },
      moves: entity.moves,
      abilityId: entity.baseAbilityId,
      flavor: 'Classic arena contender.',
    };
    return createCardElement(synthetic, { variant, entity, tilt: variant === 'battle' });
  }

  global.CardRenderer = {
    createCardElement,
    createEntityCardElement,
    updateBattleCardHUD,
    triggerAbilityHighlight,
    highlightActiveMove,
    attachTiltHandlers,
  };
})(typeof window !== 'undefined' ? window : globalThis);
