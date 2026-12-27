/* =================================================================
   Pocket Arena — Swipe-First Booster Pack Opener
   1-gesture rip: swipe left/right to switch packs, swipe across
   the gold seal right on the pack to tear open, swipe through cards.
   ================================================================= */
(function (global) {
  'use strict';

  const CD = global.CardData;
  const Art = global.ArtStudio;
  const CR = global.CardRenderer;
  const SFX = global.AudioFX;

  class GachaController {
    constructor(app) {
      this.app = app;
      this.packIdx = 0;
      this.stage = 'carousel'; // 'carousel' | 'reveal' | 'summary'
      this.currentPull = null;
      this.revealIndex = 0;
      this.isTearing = false;
      this._packCycleDir = 0;
      this._revealEntering = false;
    }

    get selectedPack() {
      return CD.PACK_TYPES[this.packIdx] || CD.PACK_TYPES[0];
    }

    render(container) {
      this.container = container;
      container.innerHTML = '';
      if (this.stage === 'carousel') this._renderCarousel(container);
      else if (this.stage === 'reveal') this._renderRevealStage(container);
      else this._renderSummaryStage(container);
    }

    _cyclePack(dir) {
      SFX.playClick();
      const n = CD.PACK_TYPES.length;
      this._packCycleDir = dir;
      this.packIdx = (this.packIdx + dir + n) % n;
      this.render(this.container);
    }

    _renderCarousel(container) {
      const s = this.app.state;
      const n = CD.PACK_TYPES.length;
      const cur = this.selectedPack;
      const prev = CD.PACK_TYPES[(this.packIdx - 1 + n) % n];
      const next = CD.PACK_TYPES[(this.packIdx + 1) % n];
      const canOpenFree = s.packs >= 1;
      const canBuyDust = s.stardust >= 100;
      const canOpenAny = canOpenFree || canBuyDust;
      const sealLabel = canOpenFree
        ? `TAP OR SWIPE → OPEN (${s.packs})`
        : canBuyDust
          ? 'TAP OR SWIPE → 100 DUST'
          : 'NEED 100 DUST OR GIFT';

      const showcaseCards = (cur.showcaseIds || [])
        .map(id => CD.CARD_BY_ID[id])
        .filter(Boolean);
      const showcaseHtml = showcaseCards.map(c => {
        const rar = CD.RARITIES[c.rarityTier] || CD.RARITIES[1];
        const isItem = c.cardType === 'item';
        const thumbUrl = Art.artUrlFor(c.artKey, false);
        const owned = (s.collection[c.id] || 0) > 0;
        return `
          <div class="pack-spot-card ${owned ? 'is-owned' : ''}" data-spot-id="${c.id}" role="button" tabindex="0" title="Inspect ${c.name}">
            <div class="psc-thumb">
              <img src="${thumbUrl}" data-art-src="${thumbUrl}" alt="${c.name}" loading="eager" onerror="window.__paArtErr && window.__paArtErr(this)" />
              <span class="psc-rar" style="color:${rar.color}">${rar.symbol}</span>
            </div>
            <div class="psc-meta">
              <strong>${isItem ? `${c.icon || '⚙'} ` : ''}${c.name}</strong>
              <span>${isItem ? (c.shortEffect || 'Gear Upgrade') : `${CD.computeCardPower(c, 0)} CP · ${rar.label}`}</span>
            </div>
          </div>
        `;
      }).join('');

      const el = document.createElement('section');
      el.className = 'swipe-pack-view';
      el.innerHTML = `
        <div class="pack-stage-row" id="packSwipeArea">
          <button class="pack-peek is-prev" type="button" aria-label="Previous pack: ${prev.name}">
            ${Art.renderPackArtSVG(prev)}
          </button>

          <div class="hero-pack-rig" id="heroPackRig">
            <div class="pack-light-burst"></div>
            <div class="hero-pack-foil ${!canOpenAny ? 'is-locked-pack' : ''}" id="heroPackFoil" role="button" tabindex="${canOpenAny ? '0' : '-1'}" aria-disabled="${!canOpenAny}" aria-label="${canOpenFree ? `Open ${cur.name} (${s.packs} free remaining)` : canBuyDust ? `Open ${cur.name} for 100 Dust` : `${cur.name} — need 100 Dust or +1 Gift`}">
              <div class="hero-tear-strip" id="heroTearStrip" title="${canOpenFree ? 'Tap or swipe right across seal to tear open' : canBuyDust ? 'Tap or swipe right to open (100 Dust)' : 'Claim +1 Gift or earn 100 Dust'}">
                <span class="tear-strip-fill" id="tearStripFill"></span>
                <span class="tear-strip-label">${sealLabel}</span>
                <span class="tear-notch">✂</span>
              </div>
              <div class="hero-pack-art">${Art.renderPackArtSVG(cur)}</div>
            </div>
          </div>

          <button class="pack-peek is-next" type="button" aria-label="Next pack: ${next.name}">
            ${Art.renderPackArtSVG(next)}
          </button>
        </div>

        <div class="pack-caption">
          <div class="pack-title-line">
            <h2>${cur.name}</h2>
            <div class="pack-dots" aria-hidden="true">
              ${CD.PACK_TYPES.map((_, idx) => `<span class="p-dot ${idx === this.packIdx ? 'is-active' : ''}"></span>`).join('')}
            </div>
          </div>
          <p>${cur.description}</p>
        </div>

        <div class="pack-spotlight-box">
          <div class="psb-head">
            <span class="psb-title">FEATURED DROPS · 5 CARDS / PACK</span>
            <span class="pity-inline">EX ${s.pityEx}/5 · ★/👑 ${s.pityStar}/10 · ${s.packPoints} pts</span>
          </div>
          <div class="psb-grid">${showcaseHtml}</div>
        </div>
      `;

      container.appendChild(el);

      el.querySelectorAll('[data-spot-id]').forEach(tile => {
        const openSpot = () => {
          const c = CD.CARD_BY_ID[tile.dataset.spotId];
          if (!c) return;
          SFX.playClick();
          this.app.openInspectModal(c, showcaseCards);
        };
        tile.addEventListener('click', openSpot);
        tile.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openSpot();
          }
        });
      });

      const packDir = this._packCycleDir;
      this._packCycleDir = 0;
      const rigInit = el.querySelector('#heroPackRig');
      if (rigInit && packDir !== 0) {
        rigInit.classList.add(packDir > 0 ? 'anim-pack-in-next' : 'anim-pack-in-prev');
      }

      el.querySelector('.pack-peek.is-prev').addEventListener('click', () => this._cyclePack(-1));
      el.querySelector('.pack-peek.is-next').addEventListener('click', () => this._cyclePack(1));

      const swipeArea = el.querySelector('#packSwipeArea');
      let packSwiped = false;
      this.app.bindSwipe(swipeArea, {
        onLeft: () => { packSwiped = true; this._cyclePack(1); },
        onRight: () => { packSwiped = true; this._cyclePack(-1); },
        ignoreSelector: '#heroTearStrip',
      });

      const rig = el.querySelector('#heroPackRig');
      const foil = el.querySelector('#heroPackFoil');
      const strip = el.querySelector('#heroTearStrip');
      const fill = el.querySelector('#tearStripFill');

      const ripAndOpen = (paymentMode) => {
        if (this.isTearing) return;
        if (!this._commitPackPull(paymentMode)) return;
        this.isTearing = true;
        if (fill) fill.style.width = '100%';
        rig.classList.add('is-ripped');
        SFX.playTear();
        this._revealEntering = true;
        setTimeout(() => {
          this.isTearing = false;
          this.stage = 'reveal';
          this.render(this.container);
        }, 480);
      };

      // Swipe OR tap directly across the gold seal (or tap the hero pack) to rip open in 1 gesture
      let dragging = false;
      let startX = 0;
      let startY = 0;
      let maxDelta = 0;
      let progress = 0;
      strip.addEventListener('pointerdown', (e) => {
        if (!canOpenAny) return;
        e.stopPropagation();
        dragging = true;
        startX = e.clientX;
        startY = e.clientY;
        maxDelta = 0;
        progress = 0;
        strip.setPointerCapture?.(e.pointerId);
      });
      strip.addEventListener('pointermove', (e) => {
        if (!dragging || this.isTearing) return;
        maxDelta = Math.max(maxDelta, Math.hypot(e.clientX - startX, e.clientY - startY));
        const rect = strip.getBoundingClientRect();
        progress = Math.max(0, Math.min(1, (e.clientX - startX) / Math.max(110, rect.width * 0.7)));
        fill.style.width = `${Math.round(progress * 100)}%`;
        if (progress >= 0.8) {
          dragging = false;
          ripAndOpen(canOpenFree ? 'free' : 'dust');
        }
      });
      const finishStripPointer = (isCancel = false) => {
        if (!dragging) return;
        dragging = false;
        if (!isCancel && !this.isTearing && maxDelta < 12 && canOpenAny) {
          ripAndOpen(canOpenFree ? 'free' : 'dust');
          return;
        }
        if (!this.isTearing && progress < 0.8) {
          progress = 0;
          fill.style.width = '0%';
        }
      };
      strip.addEventListener('pointerup', () => finishStripPointer(false));
      strip.addEventListener('pointercancel', () => finishStripPointer(true));

      if (foil) {
        foil.addEventListener('click', (e) => {
          if (!canOpenAny || this.isTearing) return;
          if (e.target.closest('#heroTearStrip')) return;
          if (packSwiped) { packSwiped = false; return; }
          ripAndOpen(canOpenFree ? 'free' : 'dust');
        });
        foil.addEventListener('keydown', (e) => {
          if (!canOpenAny || this.isTearing) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            ripAndOpen(canOpenFree ? 'free' : 'dust');
          }
        });
      }
    }

    _commitPackPull(paymentMode) {
      const s = this.app.state;
      if (paymentMode === 'free') {
        if ((s.packs || 0) < 1) return false;
        s.packs -= 1;
      } else {
        if ((s.stardust || 0) < 100) return false;
        s.stardust -= 100;
      }
      s.packPoints += 15;
      s.totalPacksOpened = (s.totalPacksOpened || 0) + 1;

      const result = CD.openBoosterPack(this.selectedPack.id, s.pityEx, s.pityStar);
      if (Art.preloadArtKeys) {
        Art.preloadArtKeys(result.cards.map(c => c && c.artKey));
      }
      s.pityEx = result.newPityEx;
      s.pityStar = result.newPityStar;

      let bonusDust = 0;
      const items = result.cards.map(card => {
        const prev = s.collection[card.id] || 0;
        const isNew = prev === 0;
        s.collection[card.id] = prev + 1;
        const dustEarned = isNew ? 0 : CD.RARITIES[card.rarityTier].dustValue;
        bonusDust += dustEarned;
        return { card, isNew, dustEarned, revealed: false };
      });
      s.stardust += bonusDust;

      this.currentPull = {
        packId: this.selectedPack.id,
        items,
        isGodPack: result.isGodPack,
        godRoll: result.godRoll,
        bonusDust,
        maxRarity: Math.max(...items.map(i => i.card.rarityTier)),
      };
      this.revealIndex = 0;
      this.app.saveState();
      this.app.updateHeaderHUD();
      return true;
    }

    _buildRevealInfoHtml(card) {
      const isItem = card.cardType === 'item';
      const rar = CD.RARITIES[card.rarityTier] || CD.RARITIES[1];
      const aff = CD.AFFINITIES[card.affinity] || CD.AFFINITIES.martial;
      const CE = global.CombatEngine;
      const arch = CE.ARCHETYPES[card.archetype] || CE.ARCHETYPES.tempo;
      const cost = CE.getBaseCost(card);
      const cp = CD.computeCardPower(card, 0);

      let statsHtml = '';
      let kitsHtml = '';
      if (isItem) {
        const up = card.upgrade || {};
        const chips = [];
        if (up.atk) chips.push(`<span class="ib-chip is-atk">+${up.atk} ATK</span>`);
        if (up.hp) chips.push(`<span class="ib-chip is-hp">+${up.hp} HP</span>`);
        if (up.def) chips.push(`<span class="ib-chip is-def">+${up.def} DEF</span>`);
        if (up.spd) chips.push(`<span class="ib-chip is-spd">+${up.spd} SPD</span>`);
        if (up.shield) chips.push(`<span class="ib-chip is-shield">+${up.shield} ⛨</span>`);
        if (up.heal) chips.push(`<span class="ib-chip is-heal">+${up.heal} HP</span>`);
        if (up.draw) chips.push(`<span class="ib-chip is-draw">+${up.draw} Draw</span>`);
        statsHtml = `<div class="bcp-item-chips">${chips.join('')}</div>`;
        const grantSlot = up.grantSlotId ? CE.KIT_SLOTS[up.grantSlotId] : null;
        if (grantSlot) {
          kitsHtml = `
            <div class="bcp-kit-list">
              <div class="bcp-sec-label">Grants Move (+8/+12 if full)</div>
              <div class="bcp-kit-card tone-${grantSlot.tone}">
                <div class="bcp-kit-head">
                  <span class="ability-trigger">+⚡${grantSlot.cost || 1} · ${grantSlot.targetType === 'ally' ? 'ALLY' : 'ENEMY'}</span>
                  <strong>${grantSlot.icon} ${grantSlot.name}</strong>
                </div>
                <p>${grantSlot.full}</p>
              </div>
            </div>
          `;
        }
      } else {
        const st = CD.getScaledStats(card, 0);
        statsHtml = `
          <div class="bcp-stat-grid">
            <div><span>HP</span><strong>${st.hp}</strong></div>
            <div><span>ATK</span><strong>${st.atk}</strong></div>
            <div><span>DEF</span><strong>${st.def}</strong></div>
            <div><span>SPD</span><strong>${st.spd}</strong></div>
          </div>
        `;
        const kitIds = (card.kit || ['atk_strike', 'play_war_cry']).slice();
        kitsHtml = `
          <div class="bcp-kit-list">
            <div class="bcp-sec-label">Moves (${kitIds.length}/4) · ${cp} CP</div>
            ${kitIds.map(slId => {
              const sl = CE.KIT_SLOTS[slId];
              if (!sl) return '';
              return `
                <div class="bcp-kit-card tone-${sl.tone}">
                  <div class="bcp-kit-head">
                    <span class="ability-trigger">⚡${sl.cost || 1} · ${sl.targetType === 'ally' ? 'ALLY' : 'ENEMY'}</span>
                    <strong>${sl.icon} ${sl.name}</strong>
                  </div>
                  <p>${sl.full}</p>
                </div>
              `;
            }).join('')}
          </div>
        `;
      }

      return `
        <div class="bcp-badges">
          <span class="rarity-pill" style="color:${rar.color}">${rar.symbol} ${rar.label}</span>
          <span class="aff-pill" style="background:${arch.soft}; color:${arch.color}">${isItem ? '⚙' : arch.icon} ${isItem ? 'Gear' : arch.shortLabel}</span>
          <span class="aff-pill" style="background:${aff.soft}; color:${aff.color}">${Art.renderAffinityIconSVG(card.affinity, 12)} ${aff.label}</span>
          <span class="cost-badge-inline">⚡${cost}</span>
        </div>
        <h3 class="bcp-title">${isItem ? `${card.icon || '⚙'} ` : ''}${card.name}</h3>
        <p class="bcp-flavor">“${card.flavor}”</p>
        ${statsHtml}
        ${kitsHtml}
      `;
    }

    _renderRevealStage(container) {
      const pull = this.currentPull;
      const item = pull.items[this.revealIndex];
      const remaining = pull.items.length - this.revealIndex;

      const el = document.createElement('section');
      el.className = 'reveal-stage';
      el.innerHTML = `
        ${pull.isGodPack ? `<div class="god-pack-banner">✦ GOD PACK (d100=${pull.godRoll}) ✦</div>` : ''}
        <div class="reveal-top-meta">
          <span class="rev-count">${this.revealIndex + 1} / ${pull.items.length}</span>
          <span class="swipe-hint">${item.revealed ? 'Tap for next →' : 'Tap to flip'}</span>
          <button class="btn btn-ghost btn-sm" id="skipAllBtn" type="button">Reveal All</button>
        </div>

        <div class="reveal-desktop-wrap">
          <div class="reveal-stack-area" id="revealStackArea"></div>
          <aside class="reveal-info-panel ${item.revealed ? 'is-visible' : ''}" id="revealInfoPanel">${this._buildRevealInfoHtml(item.card)}</aside>
        </div>

        <div class="reveal-progress-dots">
          ${pull.items.map((it, idx) => `<span class="rev-dot ${idx === this.revealIndex ? 'is-active' : ''}" style="${idx <= this.revealIndex && it.revealed ? `background:${CD.RARITIES[it.card.rarityTier].color}` : ''}"></span>`).join('')}
        </div>
      `;

      container.appendChild(el);
      const area = el.querySelector('#revealStackArea');
      const infoPanel = el.querySelector('#revealInfoPanel');
      const deck = document.createElement('div');
      deck.className = 'reveal-stack-deck';
      const underCount = Math.min(4, Math.max(0, remaining - 1));
      for (let u = underCount; u >= 1; u--) {
        const back = document.createElement('div');
        back.className = 'reveal-stack-under';
        back.style.transform = `translate3d(${u * 5}px, ${u * 4}px, 0) rotate(${u * 1.6}deg)`;
        back.style.zIndex = String(10 - u);
        back.innerHTML = `<div class="flying-card-back-inner">印</div>`;
        deck.appendChild(back);
      }

      const cardEl = CR.createCardElement(item.card, {
        variant: 'inspect',
        isNew: item.isNew,
        faceDown: !item.revealed,
        tilt: true,
      });
      cardEl.classList.add('reveal-hero-card');
      cardEl.style.position = 'relative';
      cardEl.style.zIndex = '12';
      if (this._revealEntering) {
        this._revealEntering = false;
        cardEl.classList.add('anim-stack-rise');
      }
      if (item.card.rarityTier >= 4) {
        cardEl.classList.add('has-rare-edge');
        cardEl.style.setProperty('--edge-glow', CD.RARITIES[item.card.rarityTier].accent);
      }

      let advancing = false;
      const advance = async (swipeDir = -1) => {
        if (advancing) return;
        advancing = true;
        const anim = cardEl.animate([
          { transform: cardEl.style.transform || 'translate3d(0,0,0) rotate(0deg)', opacity: 1 },
          { transform: `translate3d(${swipeDir * 125}%, -20px, 0) rotate(${swipeDir * 18}deg)`, opacity: 0 },
        ], { duration: 200, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
        await Promise.race([
          anim.finished.catch(() => {}),
          new Promise(r => setTimeout(r, 290)),
        ]);
        this._revealEntering = true;
        if (this.revealIndex < pull.items.length - 1) {
          this.revealIndex++;
          this.render(this.container);
        } else {
          this.stage = 'summary';
          this.render(this.container);
        }
      };

      const flipOrNext = () => {
        if (advancing) return;
        if (!item.revealed) {
          item.revealed = true;
          cardEl.classList.remove('is-face-down');
          cardEl.classList.add('is-revealed');
          if (infoPanel) infoPanel.classList.add('is-visible');
          SFX.playCardFlip();
          SFX.playRarityChime(item.card.rarityTier);
          if (item.card.rarityTier >= 3) {
            const burst = document.createElement('div');
            burst.className = 'reveal-flip-burst';
            burst.style.setProperty('--burst-color', CD.RARITIES[item.card.rarityTier].accent || '#D9AE42');
            deck.appendChild(burst);
            setTimeout(() => burst.remove(), 560);
          }
          const hint = el.querySelector('.swipe-hint');
          if (hint) hint.textContent = remaining > 1 ? 'Tap for next →' : 'Summary →';
        } else {
          advance(-1);
        }
      };

      cardEl.addEventListener('click', flipOrNext);
      this.app.bindSwipe(area, {
        onLeft: () => {
          if (advancing) return;
          if (!item.revealed) {
            flipOrNext();
            return;
          }
          advance(-1);
        },
        onRight: () => {
          if (advancing) return;
          if (!item.revealed) {
            flipOrNext();
            return;
          }
          if (this.revealIndex > 0) {
            this._revealEntering = true;
            this.revealIndex--;
            this.render(this.container);
          }
        },
        onUp: () => {
          if (advancing) return;
          if (!item.revealed) {
            flipOrNext();
            return;
          }
          advance(1);
        },
        onDrag: (dx) => {
          if (advancing || !item.revealed) return;
          cardEl.style.transform = `translate3d(${dx * 0.45}px, 0, 0) rotate(${dx * 0.04}deg)`;
        },
        onRelease: () => {
          if (!advancing && item.revealed) cardEl.style.transform = '';
        },
      });

      deck.appendChild(cardEl);
      area.appendChild(deck);

      el.querySelector('#skipAllBtn').addEventListener('click', () => {
        if (advancing) return;
        pull.items.forEach(i => (i.revealed = true));
        SFX.playRarityChime(pull.maxRarity);
        this.stage = 'summary';
        this.render(this.container);
      });
    }

    _renderSummaryStage(container) {
      const pull = this.currentPull;
      const s = this.app.state;

      const el = document.createElement('section');
      el.className = 'pull-summary-stage';
      el.innerHTML = `
        ${pull.isGodPack ? `<div class="god-pack-banner">✦ GOD PACK (d100=${pull.godRoll}) ✦</div>` : ''}
        <div class="summary-top">
          <h2>Added to Binder</h2>
          <span class="reward-pill">+${pull.bonusDust} Dust · +15 pts</span>
        </div>

        <div class="summary-grid" id="summaryGrid"></div>

        <div class="summary-actions">
          ${s.packs >= 1
            ? `<button class="btn btn-primary btn-lg" id="openNextBtn" type="button">Open Another (${s.packs})</button>`
            : `<button class="btn btn-gold btn-lg" id="openNextBtn" type="button" ${s.stardust < 100 ? 'disabled' : ''}>Open Another (100 Dust)</button>`
          }
        </div>
      `;

      container.appendChild(el);
      const grid = el.querySelector('#summaryGrid');
      const pulledList = pull.items.map(i => i.card);
      pull.items.forEach((it, idx) => {
        const slot = document.createElement('div');
        slot.className = 'summary-card-slot';
        slot.style.animationDelay = `${idx * 55}ms`;
        slot.appendChild(CR.createCardElement(it.card, {
          variant: 'grid',
          isNew: it.isNew,
          onClick: () => this.app.openInspectModal(it.card, pulledList),
        }));
        const cap = document.createElement('span');
        cap.className = 'summary-card-cap';
        cap.textContent = it.isNew ? 'In Binder' : `+${it.dustEarned} Dust`;
        slot.appendChild(cap);
        grid.appendChild(slot);
      });

      el.querySelector('#openNextBtn').addEventListener('click', () => {
        const mode = s.packs >= 1 ? 'free' : 'dust';
        if (!this._commitPackPull(mode)) return;
        SFX.playTear();
        this.stage = 'reveal';
        this.render(this.container);
      });
    }
  }

  global.GachaController = GachaController;
})(typeof window !== 'undefined' ? window : globalThis);
