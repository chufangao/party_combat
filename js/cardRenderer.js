/* =================================================================
   Pocket Arena — Card DOM Renderer (4-Slot Kit Edition)
   Variants: 'grid' | 'slot' | 'hand' | 'inspect' | 'mini'
   Supports 3D tilt, foil shaders, Energy Cost Gems, Resonance
   discount glow, Retain Pin button, numeric status chips (⛨/☠/🔥/VULN),
   delayed HP damage trail, and 4-slot Kit Rack highlights.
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

  function renderKitPips(kitLen) {
    let html = '<span class="kit-pips" title="' + kitLen + ' / 4 Kit Slots Filled">';
    for (let i = 0; i < 4; i++) {
      html += `<span class="kit-pip ${i < kitLen ? 'is-filled' : ''}"></span>`;
    }
    html += '</span>';
    return html;
  }

  function _kindTag(kind) {
    if (kind === 'ATK') return 'ATK';
    if (kind === 'PLAY') return 'PLAY';
    if (kind === 'TRIGGER') return 'TRG';
    return 'ULT';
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
      onPinToggle = null,
      pinned = false,
      entity = null,
      effectiveCost = null,
      baseCost = null,
      discounted = false,
      playable = true,
      selected = false,
      equippedItem = null,
      boardFull = false,
      blockedReason = '',
    } = options;

    const isItem = card.cardType === 'item';
    const rarity = CD.RARITIES[card.rarityTier];
    const affinity = CD.AFFINITIES[card.affinity];
    const arch = CE.ARCHETYPES[entity ? entity.archetype : card.archetype] || CE.ARCHETYPES.tempo;
    const eqItem = !isItem && !entity ? equippedItem : null;
    const stats = entity
      ? {
          hp: Math.max(0, Math.round(entity.hp)),
          maxHp: Math.round(entity.maxHp),
          atk: Math.round(entity.effectiveAtk),
          def: Math.round(entity.def),
          spd: Math.round(entity.spd),
          shield: Math.round(entity.shield || 0),
          maxShield: Math.round(entity.maxShield || 0),
          poison: Math.round(entity.poison || 0),
          burn: Math.round(entity.burn || 0),
          vulnerable: Math.round(entity.vulnerable || 0),
        }
      : (() => {
          const s = CD.getScaledStats(card, flair, eqItem);
          return { ...s, maxHp: s.hp, shield: 0, maxShield: 0, poison: 0, burn: 0, vulnerable: 0 };
        })();

    const cp = CD.computeCardPower(card, flair, eqItem);
    const kitIds = entity
      ? entity.kit
      : (() => {
          const baseKit = (card.kit || ['atk_strike', 'play_war_cry']).slice();
          if (eqItem && eqItem.upgrade && eqItem.upgrade.grantSlotId && baseKit.length < 4 && !baseKit.includes(eqItem.upgrade.grantSlotId)) {
            baseKit.push(eqItem.upgrade.grantSlotId);
          }
          return baseKit;
        })();
    const kitObjs = kitIds.map(id => CE.KIT_SLOTS[id]).filter(Boolean);
    const playSlot = kitObjs.find(s => s.kind === 'PLAY') || CE.KIT_SLOTS.play_war_cry;
    const bCost = baseCost !== null ? baseCost : CE.getBaseCost(card);
    const eCost = effectiveCost !== null ? effectiveCost : bCost;

    const wrap = document.createElement('div');
    wrap.className = [
      'tcg-card-wrap',
      `variant-${variant}`,
      `rarity-${rarity.key}`,
      `foil-${isItem ? (rarity.tier >= 4 ? rarity.foil : 'satin') : rarity.foil}`,
      (!isItem && rarity.fullArt) ? 'is-full-art' : 'is-framed',
      isItem ? 'is-item-card' : '',
      locked ? 'is-locked' : '',
      inDeck ? 'is-in-deck' : '',
      faceDown ? 'is-face-down' : '',
      variant === 'hand' && !playable ? 'is-unplayable' : '',
      variant === 'hand' && pinned ? 'is-pinned' : '',
      selected ? 'is-selected-hand' : '',
      eqItem ? 'has-equipped-item' : '',
    ].filter(Boolean).join(' ');
    wrap.dataset.cardId = card.id;
    wrap.dataset.cardType = isItem ? 'item' : 'fighter';
    wrap.dataset.rarity = String(card.rarityTier);
    wrap.dataset.archetype = arch.key;
    if (entity && entity.uid) wrap.dataset.entityUid = entity.uid;
    wrap.style.setProperty('--aff-color', affinity.color);
    wrap.style.setProperty('--aff-soft', affinity.soft);
    wrap.style.setProperty('--arch-color', arch.color);
    wrap.style.setProperty('--arch-soft', arch.soft);
    wrap.style.setProperty('--rar-color', rarity.color);
    wrap.style.setProperty('--rar-accent', rarity.accent);

    const uid = Art.nextUid('card');
    const artSvg = Art.renderCardArtwork(card.artKey, {
      fullArt: !isItem && rarity.fullArt,
      rarityTier: card.rarityTier,
      plate: card.plate || 'std',
      uid,
    });

    const flairHtml = flair > 0 && !isItem
      ? `<span class="card-flair-pips" title="Flair Rank ${flair}">${'✦'.repeat(Math.min(3, flair))}</span>`
      : '';

    const equippedPillHtml = eqItem
      ? `<span class="card-equipped-pill" title="Pre-Battle Equipped: ${eqItem.name} (${eqItem.shortEffect})">⚙ ${eqItem.icon} ${eqItem.name.split(' ')[0]}</span>`
      : '';

    let innerBody = '';
    if (isItem) {
      const up = card.upgrade || {};
      const boostChips = [];
      if (up.atk) boostChips.push(`<span class="ib-chip is-atk">+${up.atk} ATK</span>`);
      if (up.hp) boostChips.push(`<span class="ib-chip is-hp">+${up.hp} HP</span>`);
      if (up.def) boostChips.push(`<span class="ib-chip is-def">+${up.def} DEF</span>`);
      if (up.spd) boostChips.push(`<span class="ib-chip is-spd">+${up.spd} SPD</span>`);
      if (up.shield) boostChips.push(`<span class="ib-chip is-shield">+${up.shield} ⛨</span>`);
      if (up.heal) boostChips.push(`<span class="ib-chip is-heal">Heal ${up.heal}</span>`);
      if (up.draw) boostChips.push(`<span class="ib-chip is-draw">Draw +${up.draw}</span>`);
      const grantSlot = up.grantSlotId ? CE.KIT_SLOTS[up.grantSlotId] : null;

      if (variant === 'mini') {
        innerBody = `
          <div class="card-header">
            <span class="hp-val">${card.icon || '⚙'}</span>
            <span class="item-mini-tag">GEAR</span>
          </div>
          <div class="card-art-window">${artSvg}</div>
          <div class="mini-cp-row"><span class="card-rarity-sigil">${rarity.symbol}</span></div>
        `;
      } else if (variant === 'hand') {
        innerBody = `
          <div class="card-header">
            <span class="hand-cost-gem ${discounted ? 'is-discounted' : ''} ${!playable && blockedReason === 'energy' ? 'is-short-energy' : ''}" title="${discounted ? `Match Icon −1⚡ (base ⚡${bCost})` : 'Gear Energy Cost'}">⚡${eCost}${discounted ? '<small class="cost-save">−1</small>' : ''}</span>
            <span class="item-banner-tag is-sm">GEAR</span>
            <span class="card-aff-stamp" style="color:${affinity.color}">${Art.renderAffinityIconSVG(card.affinity, 11)}</span>
          </div>
          <div class="card-art-window">${artSvg}</div>
          <div class="hand-card-name">${card.icon || '⚙'} ${card.name}</div>
          <div class="hand-item-effect">${card.shortEffect || 'Upgrade Ally'}</div>
          ${blockedReason === 'no-ally'
            ? `<div class="hand-onplay is-blocked-tip" title="Deploy a Fighter to S1–S3 first to equip Gear."><span>⚙</span> <strong>NEED ALLY</strong></div>`
            : `<div class="hand-onplay tone-gold" title="Tap or drag onto any ally to equip."><span>⚙</span> <strong>EQUIP ALLY</strong></div>`
          }
        `;
      } else {
        innerBody = `
          <div class="card-header">
            <div class="card-title-group">
              <span class="cost-badge-inline is-item-cost" title="Gear Energy Cost">⚡${bCost}</span>
              <span class="card-name">${card.icon || '⚙'} ${card.name}</span>
            </div>
            <span class="item-banner-tag">GEAR</span>
          </div>
          <div class="card-art-window">${artSvg}<div class="art-win-foil"></div></div>
          <div class="item-boost-chips">${boostChips.join('')}</div>
          <div class="kit-rack item-kit-rack">
            ${grantSlot ? `
              <div class="kit-slot-row kind-${grantSlot.kind.toLowerCase()} tone-${grantSlot.tone}" title="${grantSlot.full}">
                <span class="ks-kind">+${_kindTag(grantSlot.kind)}</span>
                <strong class="ks-name">${grantSlot.icon} ${grantSlot.name}</strong>
                <span class="ks-short">${grantSlot.short}</span>
              </div>
            ` : `
              <div class="kit-slot-row kind-play tone-gold">
                <span class="ks-kind">BUFF</span>
                <strong class="ks-name">${card.icon || '⚙'} Permanent Boost</strong>
                <span class="ks-short">${card.shortEffect}</span>
              </div>
            `}
          </div>
          <div class="card-footer">
            <span class="card-arch-tag" style="color:${arch.color}">⚙ GEAR</span>
            <span class="card-rarity-sigil" title="${rarity.label}">${rarity.symbol}</span>
            <span class="item-cp-tag">+${cp} CP</span>
          </div>
        `;
      }
    } else if (variant === 'mini') {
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
          <span class="hand-cost-gem ${discounted ? 'is-discounted' : ''} ${!playable && blockedReason === 'energy' ? 'is-short-energy' : ''}" title="${discounted ? `Match Icon −1⚡ (base ⚡${bCost})` : 'Energy Cost'}">⚡${eCost}${discounted ? '<small class="cost-save">−1</small>' : ''}</span>
          ${renderKitPips(kitObjs.length)}
          <span class="card-aff-stamp" style="color:${affinity.color}">${Art.renderAffinityIconSVG(card.affinity, 12)}</span>
        </div>
        <div class="card-art-window">${artSvg}${equippedPillHtml}</div>
        <div class="hand-card-name">${card.name}</div>
        <div class="hand-stat-line">
          <span><b>${stats.atk}</b> ATK</span>
          <span><b>${stats.hp}</b> HP</span>
        </div>
        ${boardFull && playable
          ? `<div class="hand-onplay is-combo-cast tone-${playSlot.tone}" title="Combo Cast (${playSlot.name}): ${playSlot.full}"><span>✦</span> <strong>CAST: ${playSlot.short}</strong></div>`
          : `<div class="hand-onplay tone-${playSlot.tone}" title="On Play (${playSlot.name}): ${playSlot.full}"><span>${playSlot.icon}</span> <strong>${playSlot.short}</strong></div>`
        }
      `;
    } else if (variant === 'slot') {
      const pct = Math.max(0, Math.min(100, (stats.hp / Math.max(1, stats.maxHp)) * 100));
      const kitStripHtml = kitObjs.map(sl => `
        <span class="slot-kit-chip kind-${sl.kind.toLowerCase()} tone-${sl.tone}" data-slot-id="${sl.id}" title="${sl.kind}: ${sl.name} — ${sl.full}">
          <span class="sk-ico">${sl.icon}</span>
          <span class="sk-lbl">${sl.chip || sl.name.split(' ')[0]}</span>
        </span>
      `).join('');
      const gearHtml = (entity && Array.isArray(entity.attachedItems) && entity.attachedItems.length)
        ? entity.attachedItems.map(it => `<span class="slot-gear-chip" style="border-color:${it.color || '#C79A24'}" title="${it.name}: ${it.shortEffect || 'Upgrade'}">${it.icon || '⚙'}</span>`).join('')
        : '';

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
          <div class="slot-gear-bar" data-role="gear-bar" ${gearHtml ? '' : 'hidden'}>${gearHtml}</div>
          <div class="art-status-stack">
            <span class="shield-chip" data-role="shield-chip" title="Shield: blocks incoming damage (decays 30% at round end unless Barricade)" ${stats.shield > 0 ? '' : 'hidden'}>⛨${stats.shield}</span>
            <span class="poison-chip" data-role="poison-chip" title="Poison: deals ${stats.poison * 3} HP at turn start (pierces Shield)" ${stats.poison > 0 ? '' : 'hidden'}>☠${stats.poison}</span>
            <span class="burn-chip" data-role="burn-chip" title="Burn: deals ${stats.burn * 3} DMG at round end, then −2 Burn" ${stats.burn > 0 ? '' : 'hidden'}>🔥${stats.burn}</span>
            <span class="vuln-chip" data-role="vuln-chip" title="Vulnerable: takes +40% DMG (${stats.vulnerable}t left)" ${stats.vulnerable > 0 ? '' : 'hidden'}>VULN ${stats.vulnerable}</span>
          </div>
        </div>
        <div class="card-live-bars">
          <div class="live-bar hp-bar">
            <div class="live-bar-trail" style="width:${pct}%"></div>
            <div class="live-bar-fill" style="width:${pct}%"></div>
          </div>
          <div class="live-bar shield-bar" ${stats.shield > 0 ? '' : 'hidden'}>
            <div class="live-bar-fill" style="width:${Math.max(0, Math.min(100, (stats.shield / Math.max(1, stats.maxShield || stats.maxHp * 0.35)) * 100))}%"></div>
          </div>
        </div>
        <div class="card-stat-ribbon slot-stats">
          <span>ATK <b data-role="atk-val">${stats.atk}</b></span>
          <span>DEF <b data-role="def-val">${stats.def}</b></span>
          <span>SPD <b data-role="spd-val">${stats.spd}</b></span>
        </div>
        <div class="slot-kit-strip" data-role="kit-strip">${kitStripHtml}</div>
      `;
    } else {
      // 'grid' or 'inspect' — crisp 4-Slot Kit Rack!
      const rackRows = kitObjs.map(sl => `
        <div class="kit-slot-row kind-${sl.kind.toLowerCase()} tone-${sl.tone}" data-slot-id="${sl.id}" title="${sl.full}">
          <span class="ks-kind">${_kindTag(sl.kind)}</span>
          <strong class="ks-name">${sl.icon} ${sl.name}</strong>
          <span class="ks-short">${sl.short}</span>
        </div>
      `).join('');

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
          ? `<div class="card-art-window">${artSvg}<div class="art-win-foil"></div>${flairHtml}${equippedPillHtml}</div>`
          : `<div class="card-full-art-spacer">${flairHtml}${equippedPillHtml}</div>`
        }
        <div class="card-stat-ribbon">
          <span>CP <b>${cp}</b></span>
          <span>ATK <b>${stats.atk}</b></span>
          <span>DEF <b>${stats.def}</b></span>
          <span>SPD <b>${stats.spd}</b></span>
        </div>
        <div class="kit-rack">${rackRows}</div>
        <div class="card-footer">
          <span class="card-arch-tag" style="color:${arch.color}">${arch.icon} ${arch.shortLabel}</span>
          ${renderKitPips(kitObjs.length)}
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

    const pinBtnHtml = (variant === 'hand' && typeof onPinToggle === 'function')
      ? `<button class="hand-pin-btn ${pinned ? 'is-active' : ''}" type="button" title="${pinned ? 'Unpin (will flush at end of turn)' : 'Pin 1 card to keep for next turn'}" aria-label="Pin card">📌</button>`
      : '';
    const keptTagHtml = (variant === 'hand' && pinned)
      ? '<span class="hand-kept-tag" title="Kept for next turn">KEPT</span>'
      : '';

    wrap.innerHTML = `
      <div class="tcg-card-inner">${faceFront}${faceBack}</div>
      ${isNew ? '<span class="card-badge badge-new">NEW</span>' : ''}
      ${inDeck ? '<span class="card-badge badge-deck">DECK</span>' : ''}
      ${(count !== null && count > 1 && variant === 'grid') ? `<span class="card-badge badge-count">×${count}</span>` : ''}
      ${pinBtnHtml}
      ${keptTagHtml}
      ${onInspect ? '<button class="card-inspect-btn" type="button" aria-label="Inspect card">i</button>' : ''}
    `;

    if (onInspect) {
      const btn = wrap.querySelector('.card-inspect-btn');
      if (btn) btn.addEventListener('click', (e) => {
        e.stopPropagation();
        onInspect(card, wrap, e);
      });
    }
    if (onPinToggle) {
      const pbtn = wrap.querySelector('.hand-pin-btn');
      if (pbtn) {
        const stop = (e) => { e.stopPropagation(); };
        pbtn.addEventListener('pointerdown', stop);
        pbtn.addEventListener('mousedown', stop);
        pbtn.addEventListener('pointerup', stop);
        pbtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          onPinToggle(card, wrap, e);
        });
      }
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

    setStatText(cardEl.querySelector('[data-role="hp-val"]'), String(hp));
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
      if (f) f.style.width = `${Math.max(0, Math.min(100, (sh / Math.max(1, entity.maxShield || maxHp * 0.35)) * 100))}%`;
    }
    const shieldChip = cardEl.querySelector('[data-role="shield-chip"]');
    if (shieldChip) {
      shieldChip.hidden = sh <= 0;
      if (sh > 0) setStatText(shieldChip, `⛨${sh}`);
    }

    const psn = Math.round(entity.poison || 0);
    const poisonChip = cardEl.querySelector('[data-role="poison-chip"]');
    if (poisonChip) {
      poisonChip.hidden = psn <= 0;
      if (psn > 0) {
        setStatText(poisonChip, `☠${psn}`);
        poisonChip.title = `Poison: deals ${psn * 3} HP at turn start (pierces Shield)`;
      }
    }

    const brn = Math.round(entity.burn || 0);
    const burnChip = cardEl.querySelector('[data-role="burn-chip"]');
    if (burnChip) {
      burnChip.hidden = brn <= 0;
      if (brn > 0) {
        setStatText(burnChip, `🔥${brn}`);
        burnChip.title = `Burn: deals ${brn * 3} DMG at round end, then −2 Burn`;
      }
    }

    const vuln = Math.round(entity.vulnerable || 0);
    const vulnChip = cardEl.querySelector('[data-role="vuln-chip"]');
    if (vulnChip) {
      vulnChip.hidden = !(vuln > 0);
      if (vuln > 0) {
        vulnChip.textContent = `VULN ${vuln}`;
        vulnChip.title = `Vulnerable: takes +40% DMG (${vuln}t left)`;
      }
    }

    setStatText(cardEl.querySelector('[data-role="atk-val"]'), String(Math.round(entity.effectiveAtk)));
    const defEl = cardEl.querySelector('[data-role="def-val"]');
    if (defEl) defEl.textContent = String(Math.round(entity.def));
    const spdEl = cardEl.querySelector('[data-role="spd-val"]');
    if (spdEl) spdEl.textContent = String(Math.round(entity.spd));

    const gearBar = cardEl.querySelector('[data-role="gear-bar"]');
    if (gearBar) {
      const items = Array.isArray(entity.attachedItems) ? entity.attachedItems : [];
      gearBar.hidden = items.length === 0;
      const nextSig = items.map(it => `${it.id}:${it.icon}`).join('|');
      if (gearBar.dataset.sig !== nextSig) {
        gearBar.dataset.sig = nextSig;
        gearBar.innerHTML = items.map(it => `<span class="slot-gear-chip" style="border-color:${it.color || '#C79A24'}" title="${it.name}: ${it.shortEffect || 'Upgrade'}">${it.icon || '⚙'}</span>`).join('');
      }
    }

    const kitStrip = cardEl.querySelector('[data-role="kit-strip"]');
    if (kitStrip && Array.isArray(entity.kit)) {
      const nextKitSig = entity.kit.join('|');
      if (kitStrip.dataset.sig !== nextKitSig) {
        kitStrip.dataset.sig = nextKitSig;
        kitStrip.innerHTML = entity.kit
          .map(id => CE.KIT_SLOTS[id])
          .filter(Boolean)
          .map(sl => `
            <span class="slot-kit-chip kind-${sl.kind.toLowerCase()} tone-${sl.tone}" data-slot-id="${sl.id}" title="${sl.kind}: ${sl.name} — ${sl.full}">
              <span class="sk-ico">${sl.icon}</span>
              <span class="sk-lbl">${sl.chip || sl.name.split(' ')[0]}</span>
            </span>
          `).join('');
      }
    }

    cardEl.classList.toggle('is-fainted', hp <= 0);
    cardEl.classList.toggle('is-poisoned', psn > 0);
    cardEl.classList.toggle('is-burning', brn > 0);
    cardEl.classList.toggle('is-shielded', sh > 0);
    cardEl.classList.toggle('is-vuln', entity.vulnerable > 0);
  }

  function triggerSlotHighlight(cardEl, { slotId = null, name = '', toast = '', tone = 'gold', succeeded = true } = {}) {
    if (!cardEl) return;
    const chip = slotId ? cardEl.querySelector(`[data-slot-id="${slotId}"]`) : cardEl.querySelector('.slot-kit-chip');
    if (chip) {
      chip.classList.remove('is-ability-firing', 'is-ability-missed');
      void chip.offsetWidth;
      chip.classList.add(succeeded ? 'is-ability-firing' : 'is-ability-missed');
      setTimeout(() => chip.classList.remove('is-ability-firing', 'is-ability-missed'), 900);
    }
    const banner = document.createElement('div');
    banner.className = `ability-toast tone-${tone} ${succeeded ? '' : 'is-missed'}`;
    banner.innerHTML = `<strong>${succeeded ? '✦ ' : ''}${name}</strong>${toast ? `<span>${toast}</span>` : ''}`;
    cardEl.appendChild(banner);
    setTimeout(() => banner.remove(), 1000);
  }

  // Backwards-compatible alias
  function triggerAbilityHighlight(cardEl, opts = {}) {
    return triggerSlotHighlight(cardEl, opts);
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
      archetype: entity.archetype || 'tempo',
      stats: { hp: entity.maxHp, atk: entity.baseStats.atk, def: entity.baseStats.def, spd: entity.baseStats.spd },
      kit: (entity.kit || ['atk_strike', 'play_war_cry']).slice(),
      flavor: 'Arena contender.',
    };
    return createCardElement(synthetic, { variant, entity, tilt: false });
  }

  global.CardRenderer = {
    createCardElement,
    createEntityCardElement,
    updateBattleCardHUD,
    triggerSlotHighlight,
    triggerAbilityHighlight,
    attachTiltHandlers,
  };
})(typeof window !== 'undefined' ? window : globalThis);
