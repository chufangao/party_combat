/* =================================================================
   Pocket Arena — Booster Pack Gacha & Opening Experience
   Features:
   - 3 themed booster packs with live featured foil art
   - Interactive swipe/drag-to-tear gold strip + click-to-open button
   - 5-card 3D reveal stack with rarity edge glow & chimes
   - God Pack celebration banner & Pack Points crafting drawer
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
      this.selectedPackId = CD.PACK_TYPES[0].id;
      this.stage = 'carousel'; // 'carousel' | 'tear' | 'reveal' | 'summary'
      this.currentPull = null;
      this.revealIndex = 0;
      this.isTearing = false;
      this.tearProgress = 0;
      this.oddsOpen = false;
    }

    render(container) {
      this.container = container;
      container.innerHTML = '';

      if (this.stage === 'carousel') {
        this._renderCarousel(container);
      } else if (this.stage === 'tear') {
        this._renderTearStage(container);
      } else if (this.stage === 'reveal') {
        this._renderRevealStage(container);
      } else if (this.stage === 'summary') {
        this._renderSummaryStage(container);
      }
    }

    _renderCarousel(container) {
      const state = this.app.state;
      const pack = CD.PACK_BY_ID[this.selectedPackId];
      const canOpenFree = state.packs >= 1;
      const dustCost = 100;
      const canOpenDust = state.stardust >= dustCost;

      const el = document.createElement('section');
      el.className = 'gacha-carousel-view';
      el.innerHTML = `
        <div class="section-intro">
          <div>
            <p class="eyebrow">Booster Studio • 5 Cards per Pack</p>
            <h2 class="section-title">Select a Sealed Folio</h2>
          </div>
          <div class="pity-strip">
            <div class="pity-chip"><span>EX Guarantee</span><strong>${state.pityEx}/5</strong></div>
            <div class="pity-chip"><span>★ / 👑 Guarantee</span><strong>${state.pityStar}/10</strong></div>
            <div class="pity-chip"><span>Pack Points</span><strong>${state.packPoints} pts</strong></div>
            <button class="btn btn-ghost btn-sm" id="toggleOddsBtn">${this.oddsOpen ? 'Hide Rates' : 'Drop Rates'}</button>
            <button class="btn btn-ghost btn-sm" id="openCraftBtn">Craft Exchange</button>
          </div>
        </div>

        ${this.oddsOpen ? this._oddsSheetHtml() : ''}

        <div class="pack-shelf" id="packShelf">
          ${CD.PACK_TYPES.map(p => `
            <button class="pack-tile ${p.id === this.selectedPackId ? 'is-selected' : ''}" data-pack-id="${p.id}" type="button">
              <div class="pack-tile-art">${Art.renderPackArtSVG(p)}</div>
              <div class="pack-tile-meta">
                <span class="pack-tile-name">${p.name}</span>
                <span class="pack-tile-sub">${p.subtitle}</span>
              </div>
            </button>
          `).join('')}
        </div>

        <div class="pack-action-bar">
          <p class="pack-desc">${pack.description}</p>
          <div class="pack-cta-group">
            <button class="btn btn-primary btn-lg" id="openPackFreeBtn" ${!canOpenFree ? 'disabled' : ''}>
              Open Pack <span class="btn-meta">(${state.packs} left)</span>
            </button>
            <button class="btn btn-gold btn-lg" id="openPackDustBtn" ${!canOpenDust ? 'disabled' : ''}>
              Buy &amp; Open <span class="btn-meta">${dustCost} Dust</span>
            </button>
          </div>
        </div>
      `;

      container.appendChild(el);

      el.querySelectorAll('.pack-tile').forEach(btn => {
        btn.addEventListener('click', () => {
          SFX.playClick();
          this.selectedPackId = btn.dataset.packId;
          this.render(container);
        });
      });

      el.querySelector('#toggleOddsBtn').addEventListener('click', () => {
        SFX.playClick();
        this.oddsOpen = !this.oddsOpen;
        this.render(container);
      });

      el.querySelector('#openCraftBtn').addEventListener('click', () => {
        SFX.playClick();
        this.app.openCraftModal();
      });

      el.querySelector('#openPackFreeBtn').addEventListener('click', () => {
        if (this.app.state.packs < 1) return;
        this._beginPackOpening('free');
      });

      el.querySelector('#openPackDustBtn').addEventListener('click', () => {
        if (this.app.state.stardust < 100) return;
        this._beginPackOpening('dust');
      });
    }

    _oddsSheetHtml() {
      const rows = [6, 5, 4, 3, 2, 1].map(t => {
        const r = CD.RARITIES[t];
        const slot5Pct = t === 1 ? '—' : ({ 2: '44.0%', 3: '28.0%', 4: '16.5%', 5: '8.5%', 6: '3.0%' }[t]);
        return `<tr>
          <td><span class="rarity-pill" style="color:${r.color}">${r.symbol} ${r.label}</span></td>
          <td>×${r.mult.toFixed(2)} Stats</td>
          <td>${slot5Pct}</td>
          <td>${r.dustValue} Dust</td>
        </tr>`;
      }).join('');
      return `
        <div class="odds-sheet">
          <div class="odds-note">
            <strong>Hit Slot (Card 5) Rates</strong> — Every 5th pack without an EX guarantees ◊◊◊◊+; every 10th guarantees ★ or 👑. <strong>2.0% God Pack</strong> fills all 5 slots with EX, ★, or 👑.
          </div>
          <table class="odds-table">
            <thead><tr><th>Rarity</th><th>Power Scale</th><th>Slot 5 Rate</th><th>Duplicate Dust</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;
    }

    _beginPackOpening(paymentMode) {
      SFX.playClick();
      const s = this.app.state;
      if (paymentMode === 'free') {
        s.packs -= 1;
      } else {
        s.stardust -= 100;
      }
      s.packPoints += 15;
      s.totalPacksOpened = (s.totalPacksOpened || 0) + 1;

      const result = CD.openBoosterPack(this.selectedPackId, s.pityEx, s.pityStar);
      s.pityEx = result.newPityEx;
      s.pityStar = result.newPityStar;

      // Record pulled cards & compute duplicate Stardust refunds
      let bonusDust = 0;
      const pullItems = result.cards.map(card => {
        const prev = s.collection[card.id] || 0;
        const isNew = prev === 0;
        s.collection[card.id] = prev + 1;
        let dustEarned = 0;
        if (!isNew) {
          dustEarned = CD.RARITIES[card.rarityTier].dustValue;
          bonusDust += dustEarned;
        }
        return { card, isNew, dustEarned, revealed: false };
      });

      s.stardust += bonusDust;
      this.currentPull = {
        packId: this.selectedPackId,
        items: pullItems,
        isGodPack: result.isGodPack,
        bonusDust,
        maxRarity: Math.max(...pullItems.map(i => i.card.rarityTier)),
      };
      this.revealIndex = 0;
      this.tearProgress = 0;
      this.stage = 'tear';
      this.app.saveState();
      this.app.updateHeaderHUD();
      this.render(this.container);
    }

    _renderTearStage(container) {
      const pack = CD.PACK_BY_ID[this.currentPull.packId];
      const maxR = CD.RARITIES[this.currentPull.maxRarity];
      const el = document.createElement('section');
      el.className = 'tear-stage';
      el.innerHTML = `
        <div class="tear-instructions">
          <p class="eyebrow">${pack.name}</p>
          <h2 class="section-title">Drag Across the Gold Seal to Open</h2>
        </div>

        <div class="pack-opener-rig" id="packOpenerRig" style="--pack-glow:${maxR.accent}">
          <div class="pack-light-burst" id="packLightBurst"></div>
          <div class="pack-foil-body" id="packFoilBody">
            <div class="pack-tear-strip" id="packTearStrip">
              <div class="tear-strip-track">
                <span class="tear-strip-fill" id="tearStripFill"></span>
                <span class="tear-strip-label">SWIPE → TO TEAR</span>
                <span class="tear-notch">✂</span>
              </div>
            </div>
            <div class="pack-body-art">${Art.renderPackArtSVG(pack)}</div>
          </div>
        </div>

        <div class="tear-controls">
          <button class="btn btn-primary btn-lg" id="instantTearBtn">Tear Pack Open</button>
          <button class="btn btn-ghost" id="cancelTearBtn">Skip to Summary</button>
        </div>
      `;

      container.appendChild(el);

      const strip = el.querySelector('#packTearStrip');
      const fill = el.querySelector('#tearStripFill');
      const rig = el.querySelector('#packOpenerRig');

      const completeTear = () => {
        if (this.isTearing) return;
        this.isTearing = true;
        fill.style.width = '100%';
        rig.classList.add('is-ripped');
        SFX.playTear();
        setTimeout(() => {
          this.isTearing = false;
          this.stage = 'reveal';
          this.render(this.container);
        }, 620);
      };

      let dragging = false;
      let startX = 0;
      const onDown = (e) => {
        dragging = true;
        startX = e.clientX;
        strip.setPointerCapture?.(e.pointerId);
      };
      const onMove = (e) => {
        if (!dragging || this.isTearing) return;
        const rect = strip.getBoundingClientRect();
        const progress = Math.max(0, Math.min(1, (e.clientX - startX) / Math.max(120, rect.width * 0.72)));
        this.tearProgress = progress;
        fill.style.width = `${Math.round(progress * 100)}%`;
        if (progress >= 0.85) {
          dragging = false;
          completeTear();
        }
      };
      const onUp = () => {
        dragging = false;
        if (!this.isTearing && this.tearProgress < 0.85) {
          this.tearProgress = 0;
          fill.style.width = '0%';
        }
      };
      strip.addEventListener('pointerdown', onDown);
      strip.addEventListener('pointermove', onMove);
      strip.addEventListener('pointerup', onUp);
      strip.addEventListener('pointercancel', onUp);

      el.querySelector('#instantTearBtn').addEventListener('click', completeTear);
      el.querySelector('#cancelTearBtn').addEventListener('click', () => {
        SFX.playClick();
        this.currentPull.items.forEach(i => (i.revealed = true));
        this.stage = 'summary';
        this.render(this.container);
      });
    }

    _renderRevealStage(container) {
      const pull = this.currentPull;
      const remaining = pull.items.length - this.revealIndex;
      const nextItem = pull.items[this.revealIndex];

      const el = document.createElement('section');
      el.className = 'reveal-stage';
      el.innerHTML = `
        ${pull.isGodPack ? '<div class="god-pack-banner">✦ GOD PACK PULL — ALL HIGH-RARITY FOLIO ✦</div>' : ''}
        <div class="reveal-header">
          <p class="eyebrow">Card ${Math.min(this.revealIndex + 1, pull.items.length)} of ${pull.items.length}</p>
          <h2 class="section-title">${nextItem ? 'Tap Card to Reveal' : 'Pack Complete'}</h2>
        </div>

        <div class="reveal-stack-area" id="revealStackArea"></div>

        <div class="reveal-actions">
          <button class="btn btn-primary btn-lg" id="revealNextBtn">${remaining > 0 ? 'Reveal Card' : 'View Summary'}</button>
          ${remaining > 1 ? '<button class="btn btn-ghost" id="revealAllBtn">Reveal All</button>' : ''}
        </div>
      `;

      container.appendChild(el);

      const stackArea = el.querySelector('#revealStackArea');
      if (nextItem) {
        const edgeGlow = CD.RARITIES[nextItem.card.rarityTier].accent;
        const cardEl = CR.createCardElement(nextItem.card, {
          variant: 'inspect',
          isNew: nextItem.isNew,
          faceDown: !nextItem.revealed,
          tilt: true,
        });
        cardEl.style.setProperty('--edge-glow', edgeGlow);
        cardEl.classList.add('reveal-hero-card');
        if (nextItem.card.rarityTier >= 4) cardEl.classList.add('has-rare-edge');

        const doFlipOrAdvance = () => {
          if (!nextItem.revealed) {
            nextItem.revealed = true;
            cardEl.classList.remove('is-face-down');
            cardEl.classList.add('is-revealed');
            SFX.playCardFlip();
            SFX.playRarityChime(nextItem.card.rarityTier);
            const btn = el.querySelector('#revealNextBtn');
            if (btn) btn.textContent = this.revealIndex < pull.items.length - 1 ? 'Next Card →' : 'View Summary →';
          } else {
            if (this.revealIndex < pull.items.length - 1) {
              this.revealIndex++;
              this.render(this.container);
            } else {
              this.stage = 'summary';
              this.render(this.container);
            }
          }
        };

        cardEl.addEventListener('click', doFlipOrAdvance);
        stackArea.appendChild(cardEl);

        // Mini stack indicator behind active card
        const dots = document.createElement('div');
        dots.className = 'reveal-progress-dots';
        pull.items.forEach((it, idx) => {
          const d = document.createElement('span');
          d.className = `rev-dot ${idx < this.revealIndex ? 'is-done' : ''} ${idx === this.revealIndex ? 'is-active' : ''}`;
          if (idx <= this.revealIndex && it.revealed) {
            d.style.background = CD.RARITIES[it.card.rarityTier].color;
          }
          dots.appendChild(d);
        });
        stackArea.appendChild(dots);

        el.querySelector('#revealNextBtn').addEventListener('click', doFlipOrAdvance);
        const allBtn = el.querySelector('#revealAllBtn');
        if (allBtn) {
          allBtn.addEventListener('click', () => {
            pull.items.forEach(i => (i.revealed = true));
            SFX.playRarityChime(pull.maxRarity);
            this.stage = 'summary';
            this.render(this.container);
          });
        }
      }
    }

    _renderSummaryStage(container) {
      const pull = this.currentPull;
      const s = this.app.state;
      const el = document.createElement('section');
      el.className = 'pull-summary-stage';
      el.innerHTML = `
        ${pull.isGodPack ? '<div class="god-pack-banner">✦ GOD PACK PULL — ALL HIGH-RARITY FOLIO ✦</div>' : ''}
        <div class="section-intro">
          <div>
            <p class="eyebrow">Pull Summary • +15 Pack Points</p>
            <h2 class="section-title">Added to Your Binder</h2>
          </div>
          <div class="summary-rewards">
            <span class="reward-pill">+${pull.bonusDust} Duplicate Dust</span>
            <span class="reward-pill">Total: ${s.stardust} Dust</span>
          </div>
        </div>

        <div class="summary-grid" id="summaryGrid"></div>

        <div class="summary-actions">
          <button class="btn btn-primary btn-lg" id="openAnotherBtn" ${s.packs < 1 ? 'disabled' : ''}>
            Open Another Pack (${s.packs})
          </button>
          <button class="btn btn-gold btn-lg" id="goToDeckBtn">Build Deck</button>
          <button class="btn btn-ghost btn-lg" id="backToShelfBtn">Back to Shelf</button>
        </div>
      `;

      container.appendChild(el);
      const grid = el.querySelector('#summaryGrid');
      pull.items.forEach((it, idx) => {
        const slot = document.createElement('div');
        slot.className = 'summary-card-slot';
        slot.style.animationDelay = `${idx * 65}ms`;
        const cEl = CR.createCardElement(it.card, {
          variant: 'grid',
          isNew: it.isNew,
          onClick: () => this.app.openInspectModal(it.card),
        });
        slot.appendChild(cEl);
        const cap = document.createElement('div');
        cap.className = 'summary-card-cap';
        cap.textContent = it.isNew ? 'New Discovery' : `Duplicate • +${it.dustEarned} Dust`;
        slot.appendChild(cap);
        grid.appendChild(slot);
      });

      el.querySelector('#openAnotherBtn').addEventListener('click', () => {
        if (this.app.state.packs < 1) return;
        this._beginPackOpening('free');
      });
      el.querySelector('#goToDeckBtn').addEventListener('click', () => {
        SFX.playClick();
        this.stage = 'carousel';
        this.app.switchTab('deck');
      });
      el.querySelector('#backToShelfBtn').addEventListener('click', () => {
        SFX.playClick();
        this.stage = 'carousel';
        this.render(this.container);
      });
    }
  }

  global.GachaController = GachaController;
})(typeof window !== 'undefined' ? window : globalThis);
