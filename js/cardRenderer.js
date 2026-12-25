/* =================================================================
   Pocket Arena — Card DOM Renderer
   Variants: 'grid' | 'slot' | 'hand' | 'inspect' | 'mini'
   Supports 3D tilt, foil shaders, Energy Cost Gems, Resonance
   discount glow, and animated Ability Box highlights.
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
      const rx = (0.5 - py) * 16;
      const ry = (px - 0.5) * 18;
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
      variant = 'grid',      // 'grid' | 'slot' | 'hand' | 'inspect' | 'mini'
      flair = 0,
      count = null,
      isNew = false,
      inDeck = false,
      locked = false,
      faceDown = false,
      tilt = (variant === 'grid' || variant === 'inspect') && !locked,
      onClick = null,
      onInspect = null,
      entity = null,
      effectiveCost = null,
      baseCost = null,
      discounted = false,
      playable = true,
      selected = false,
    } = options;

    const rarity = CD.RARITIES[card.rarityTier];
    const affinity = CD.AFFINITIES[card.affinity];
    const stats = entity
      ? {
          hp: Math.max(0, Math.round(entity.hp)),
          maxHp: Math.round(entity.maxHp),
          atk: Math.round(entity.effectiveAtk),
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
    const onPlay = CE.ON_PLAY_EFFECTS[card.affinity] || CE.ON_PLAY_EFFECTS.martial;
    const moves = entity ? entity.moves : card.moves;
    const bCost = baseCost !== null ? baseCost : CE.getBaseCost(card.rarityTier);
    const eCost = effectiveCost !== null ? effectiveCost : bCost;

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
      variant === 'hand' && !playable ? 'is-unplayable' : '',
      selected ? 'is-selected-hand' : '',
    ].filter(Boolean).join(' ');
    wrap.dataset.cardId = card.id;
    wrap.dataset.rarity = String(card.rarityTier);
    if (entity && entity.uid) wrap.dataset.entityUid = entity.uid;
    wrap.style.setProperty('--aff-color', affinity.color);
    wrap.style.setProperty('--aff-soft', affinity.soft);
    wrap.style.setProperty('--rar-color', rarity.color);
    wrap.style.setProperty('--rar-accent', rarity.accent);

    const uid = Art.nextUid('card');
    const artSvg = Art.renderCardArtwork(card.artKey, {
      fullArt: rarity.fullArt,
      rarityTier: card.rarityTier,
      plate: card.plate || 'std',
      uid,
    });

    const flairHtml = flair > 0
      ? `<span class="card-flair-pips" title="Flair Rank ${flair}">${'✦'.repeat(Math.min(3, flair))}</span>`
      : '';

    let innerBody = '';
    if (variant === 'mini') {
      innerBody = `
        <div class="card-header">
          <span class="hp-val">${stats.hp}</span>
          <span class="card-aff-stamp" style="color:${affinity.color}">${Art.renderAffinityIconSVG(card.affinity, 10)}</span>
        </div>
        <div class="card-art-window">${artSvg}</div>
        <div class="mini-cp-row"><span class="card-rarity-sigil">${rarity.symbol}</span></div>
      `;
    } else if (variant === 'hand') {
      innerBody = `
        <div class="card-header">
          <span class="hand-cost-gem ${discounted ? 'is-discounted' : ''}" title="${discounted ? 'Resonance Discount −1E!' : 'Energy Cost'}">⚡${eCost}</span>
          <span class="card-aff-stamp" style="color:${affinity.color}">${Art.renderAffinityIconSVG(card.affinity, 13)}</span>
        </div>
        <div class="card-art-window">${artSvg}</div>
        <div class="hand-card-name">${card.name}</div>
        <div class="hand-stat-line">
          <span><b>${stats.atk}</b> ATK</span>
          <span><b>${stats.hp}</b> HP</span>
        </div>
        <div class="hand-onplay tone-${onPlay.tone}" title="${onPlay.desc}">
          <span>ON PLAY</span> <strong>${onPlay.short}</strong>
        </div>
      `;
    } else if (variant === 'slot') {
      innerBody = `
        <div class="card-header">
          <span class="card-name">${card.name}</span>
          <div class="card-hp-group">
            <span class="hp-val" data-role="hp-val">${stats.hp}</span>
            <span class="card-aff-stamp" style="color:${affinity.color}">${Art.renderAffinityIconSVG(card.affinity, 12)}</span>
          </div>
        </div>
        <div class="card-art-window">
          ${artSvg}
          ${flairHtml}
          <span class="shield-chip" data-role="shield-chip" ${stats.shield > 0 ? '' : 'hidden'}>⛨${stats.shield}</span>
          <span class="poison-chip" data-role="poison-chip" ${entity && entity.poisoned ? '' : 'hidden'}>PSN</span>
        </div>
        <div class="card-live-bars">
          <div class="live-bar hp-bar">
            <div class="live-bar-trail" style="width:${Math.max(0, Math.min(100, (stats.hp / Math.max(1, stats.maxHp)) * 100))}%"></div>
            <div class="live-bar-fill" style="width:${Math.max(0, Math.min(100, (stats.hp / Math.max(1, stats.maxHp)) * 100))}%"></div>
          </div>
          <div class="live-bar shield-bar" ${stats.shield > 0 ? '' : 'hidden'}>
            <div class="live-bar-fill" style="width:${Math.max(0, Math.min(100, (stats.shield / Math.max(1, stats.maxShield || stats.maxHp * 0.25)) * 100))}%"></div>
          </div>
        </div>
        <div class="card-stat-ribbon slot-stats">
          <span>ATK <b data-role="atk-val">${stats.atk}</b></span>
          <span>DEF <b data-role="def-val">${stats.def}</b></span>
          <span>SPD <b data-role="spd-val">${stats.spd}</b></span>
        </div>
        <div class="card-ability-box tone-${ability.tone}" data-ability-id="${ability.id}" title="${ability.fullText}">
          <div class="ability-head">
            <span class="ability-trigger">${ability.trigger}</span>
            <strong class="ability-name">${ability.name}</strong>
          </div>
          <div class="ability-text">${ability.shortText}</div>
        </div>
      `;
    } else {
      // 'grid' or 'inspect'
      const atkListHtml = moves.slice(0, 2).map((mName, idx) => {
        const def = CE.MOVES[mName] || { name: mName, mult: 1, shortDesc: '' };
        const range = idx === 0 ? '1–3' : '4–6';
        return `<div class="card-move" data-move-idx="${idx}" title="${def.shortDesc}">
          <span class="move-die-tag ${idx === 1 ? 'is-sig' : ''}">${range}</span>
          <span class="move-name">${def.name}</span>
          <span class="move-dmg">~${Math.round(stats.atk * def.mult)}</span>
        </div>`;
      }).join('');

      innerBody = `
        <div class="card-header">
          <div class="card-title-group">
            <span class="cost-badge-inline" title="Deploy Energy Cost">⚡${bCost}</span>
            <span class="card-name">${card.name}</span>
            ${rarity.tier === 4 ? '<span class="card-ex-tag">EX</span>' : ''}
          </div>
          <div class="card-hp-group">
            <span class="hp-lbl">HP</span>
            <span class="hp-val" data-role="hp-val">${stats.hp}</span>
            <span class="card-aff-stamp" style="color:${affinity.color}">${Art.renderAffinityIconSVG(card.affinity, 13)}</span>
          </div>
        </div>
        ${!rarity.fullArt
          ? `<div class="card-art-window">${artSvg}<div class="art-win-foil"></div>${flairHtml}</div>`
          : `<div class="card-full-art-spacer">${flairHtml}</div>`
        }
        <div class="card-stat-ribbon">
          <span>CP <b>${cp}</b></span>
          <span>ATK <b>${stats.atk}</b></span>
          <span>DEF <b>${stats.def}</b></span>
          <span>SPD <b>${stats.spd}</b></span>
        </div>
        <div class="card-ability-box tone-${ability.tone}" data-ability-id="${ability.id}" title="${ability.fullText}">
          <div class="ability-head">
            <span class="ability-trigger">${ability.trigger}</span>
            <strong class="ability-name">${ability.name}</strong>
            ${ability.diceRule !== 'Always' ? `<span class="ability-die-req">${ability.diceRule}</span>` : ''}
          </div>
          <div class="ability-text">${ability.shortText}</div>
        </div>
        <div class="card-moves">${atkListHtml}</div>
        <div class="card-footer">
          <span class="card-set-num">${card.setNum}</span>
          <span class="card-rarity-sigil" title="${rarity.label}">${rarity.symbol}</span>
          <span class="card-weakness" title="1.5× weak to ${CD.AFFINITIES[affinity.weakTo].label}">WK ${Art.renderAffinityIconSVG(affinity.weakTo, 11)}</span>
        </div>
      `;
    }

    const faceFront = `
      <div class="tcg-card-face tcg-card-front">
        <div class="card-surface">
          ${(rarity.fullArt && variant !== 'mini' && variant !== 'hand' && variant !== 'slot') ? `<div class="card-full-art-layer">${artSvg}</div>` : ''}
          <div class="card-foil-layer"></div>
          <div class="card-glare-layer"></div>
          <div class="card-content">${innerBody}</div>
          ${locked ? `<div class="card-locked-overlay"><span>${card.setNum}</span><strong>Uncollected</strong></div>` : ''}
        </div>
      </div>
    `;

    const faceBack = faceDown ? `
      <div class="tcg-card-face tcg-card-back">${Art.renderCardBackSVG(`${uid}_bk`)}</div>
    ` : '';

    wrap.innerHTML = `
      <div class="tcg-card-inner">${faceFront}${faceBack}</div>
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

  function setStatText(el, nextText) {
    if (!el) return;
    if (el.textContent !== nextText) {
      el.textContent = nextText;
      el.classList.remove('anim-stat-bump');
      void el.offsetWidth;
      el.classList.add('anim-stat-bump');
      setTimeout(() => el.classList.remove('anim-stat-bump'), 280);
    }
  }

  function updateBattleCardHUD(cardEl, entity) {
    if (!cardEl || !entity) return;
    const hp = Math.max(0, Math.round(entity.hp));
    const maxHp = Math.max(1, Math.round(entity.maxHp));
    const pct = Math.max(0, Math.min(100, (hp / maxHp) * 100));

    const hpVal = cardEl.querySelector('[data-role="hp-val"]');
    setStatText(hpVal, String(hp));
    const hpFill = cardEl.querySelector('.hp-bar .live-bar-fill');
    if (hpFill) {
      hpFill.style.width = `${pct}%`;
      hpFill.dataset.state = pct < 25 ? 'low' : pct < 55 ? 'mid' : 'high';
    }
    const hpTrail = cardEl.querySelector('.hp-bar .live-bar-trail');
    if (hpTrail) hpTrail.style.width = `${pct}%`;

    const sh = Math.max(0, Math.round(entity.shield || 0));
    const shieldBar = cardEl.querySelector('.shield-bar');
    if (shieldBar) {
      shieldBar.hidden = sh <= 0;
      const f = shieldBar.querySelector('.live-bar-fill');
      if (f) f.style.width = `${Math.max(0, Math.min(100, (sh / Math.max(1, entity.maxShield || maxHp * 0.25)) * 100))}%`;
    }
    const shieldChip = cardEl.querySelector('[data-role="shield-chip"]');
    if (shieldChip) {
      shieldChip.hidden = sh <= 0;
      if (sh > 0) setStatText(shieldChip, `⛨${sh}`);
      else shieldChip.textContent = `⛨0`;
    }

    const poisonChip = cardEl.querySelector('[data-role="poison-chip"]');
    if (poisonChip) poisonChip.hidden = !entity.poisoned;

    const atkEl = cardEl.querySelector('[data-role="atk-val"]');
    setStatText(atkEl, String(Math.round(entity.effectiveAtk)));
    const defEl = cardEl.querySelector('[data-role="def-val"]');
    if (defEl) defEl.textContent = String(Math.round(entity.def));
    const spdEl = cardEl.querySelector('[data-role="spd-val"]');
    if (spdEl) spdEl.textContent = String(Math.round(entity.spd));

    cardEl.classList.toggle('is-fainted', hp <= 0);
    cardEl.classList.toggle('is-poisoned', !!entity.poisoned);
    cardEl.classList.toggle('is-shielded', sh > 0);
  }

  function triggerAbilityHighlight(cardEl, { name, toast, tone = 'gold', succeeded = true } = {}) {
    if (!cardEl) return;
    const abBox = cardEl.querySelector('.card-ability-box');
    if (abBox) {
      abBox.classList.remove('is-ability-firing', 'is-ability-missed');
      void abBox.offsetWidth;
      abBox.classList.add(succeeded ? 'is-ability-firing' : 'is-ability-missed');
      setTimeout(() => abBox.classList.remove('is-ability-firing', 'is-ability-missed'), 900);
    }
    const banner = document.createElement('div');
    banner.className = `ability-toast tone-${tone} ${succeeded ? '' : 'is-missed'}`;
    banner.innerHTML = `<strong>${succeeded ? '✦ ' : ''}${name}</strong>${toast ? `<span>${toast}</span>` : ''}`;
    cardEl.appendChild(banner);
    setTimeout(() => banner.remove(), 1000);
  }

  function createEntityCardElement(entity, variant = 'slot') {
    const catalogCard = entity.cardId && CD.CARD_BY_ID[entity.cardId];
    if (catalogCard) {
      return createCardElement(catalogCard, { variant, entity, tilt: false });
    }
    const synthetic = {
      id: `syn_${entity.name}`,
      setNum: 'CL/00',
      name: entity.name,
      artKey: entity.artKey || 'human',
      plate: entity.plate || 'std',
      rarityTier: entity.rarityTier || 2,
      affinity: entity.affinity || 'martial',
      stats: { hp: entity.maxHp, atk: entity.baseStats.atk, def: entity.baseStats.def, spd: entity.baseStats.spd },
      moves: entity.moves,
      abilityId: entity.baseAbilityId,
      flavor: 'Classic arena contender.',
    };
    return createCardElement(synthetic, { variant, entity, tilt: false });
  }

  global.CardRenderer = {
    createCardElement,
    createEntityCardElement,
    updateBattleCardHUD,
    triggerAbilityHighlight,
    attachTiltHandlers,
  };
})(typeof window !== 'undefined' ? window : globalThis);
