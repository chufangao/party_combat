/* =================================================================
   Pocket Arena — Main Application Controller
   Manages localStorage save state, header HUD, Deck Builder,
   Collector Binder, Card Inspector (with Flair Ascension),
   and Pack Points Crafting Exchange.
   ================================================================= */
(function (global) {
  'use strict';

  const CD = global.CardData;
  const CE = global.CombatEngine;
  const CR = global.CardRenderer;
  const Art = global.ArtStudio;
  const SFX = global.AudioFX;

  const SAVE_KEY = 'pocket_arena_save_v1';

  function defaultState() {
    const col = {};
    CD.STARTER_CARD_IDS.forEach(id => { col[id] = 1; });
    return {
      collection: col,
      flair: {},
      deck: CD.STARTER_CARD_IDS.slice(0, 3),
      packs: 3,
      stardust: 200,
      packPoints: 45,
      pityEx: 0,
      pityStar: 0,
      unlockedStage: 1,
      clearedStages: [],
      totalPacksOpened: 0,
      lastFreeClaim: 0,
      muted: false,
    };
  }

  class PocketArenaApp {
    constructor() {
      this.state = this.loadState();
      SFX.setMuted(this.state.muted);
      this.activeTab = 'packs';
      this.gacha = new global.GachaController(this);
      this.battle = new global.BattleController(this);
      this.binderFilterRarity = 'all';
      this.binderFilterAff = 'all';
      this.deckFilterAff = 'all';
    }

    loadState() {
      try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (!raw) return defaultState();
        const parsed = JSON.parse(raw);
        return { ...defaultState(), ...parsed };
      } catch {
        return defaultState();
      }
    }

    saveState() {
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(this.state));
      } catch { /* ignore quota issues */ }
    }

    init() {
      document.querySelectorAll('.nav-tab').forEach(btn => {
        btn.addEventListener('click', () => {
          SFX.playClick();
          this.switchTab(btn.dataset.tab);
        });
      });

      const muteBtn = document.getElementById('muteBtn');
      if (muteBtn) {
        muteBtn.addEventListener('click', () => {
          const muted = SFX.toggleMute();
          this.state.muted = muted;
          this.saveState();
          this.updateHeaderHUD();
        });
      }

      const claimBtn = document.getElementById('claimFreePackBtn');
      if (claimBtn) {
        claimBtn.addEventListener('click', () => this.claimFreePack());
      }

      const resetBtn = document.getElementById('resetSaveBtn');
      if (resetBtn) {
        resetBtn.addEventListener('click', () => {
          if (confirm('Reset your collection, deck, and progress back to the starter folio?')) {
            this.state = defaultState();
            this.saveState();
            this.gacha.stage = 'carousel';
            this.updateHeaderHUD();
            this.renderCurrentTab();
          }
        });
      }

      // Close modals on backdrop or Esc
      document.querySelectorAll('.modal-backdrop').forEach(mod => {
        mod.addEventListener('click', (e) => {
          if (e.target === mod || e.target.closest('[data-close-modal]')) {
            mod.hidden = true;
          }
        });
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          document.querySelectorAll('.modal-backdrop').forEach(m => (m.hidden = true));
        }
      });

      this.updateHeaderHUD();
      this.renderCurrentTab();
    }

    claimFreePack() {
      const cooldownMs = 60 * 1000 * 10; // 10 min studio gift timer
      const now = Date.now();
      if (now - (this.state.lastFreeClaim || 0) < cooldownMs && this.state.lastFreeClaim !== 0) {
        return;
      }
      SFX.playRarityChime(3);
      this.state.packs += 1;
      this.state.lastFreeClaim = now;
      this.saveState();
      this.updateHeaderHUD();
      if (this.activeTab === 'packs' && this.gacha.stage === 'carousel') {
        this.renderCurrentTab();
      }
    }

    updateHeaderHUD() {
      const s = this.state;
      const ownedCount = Object.keys(s.collection).filter(id => s.collection[id] > 0).length;
      const setText = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };

      setText('hudDust', String(s.stardust));
      setText('hudPacks', String(s.packs));
      setText('hudCollection', `${ownedCount}/${CD.CARD_CATALOG.length}`);
      setText('navPackBadge', String(s.packs));

      const muteBtn = document.getElementById('muteBtn');
      if (muteBtn) muteBtn.textContent = s.muted ? 'Sound Off' : 'Sound On';

      const claimBtn = document.getElementById('claimFreePackBtn');
      if (claimBtn) {
        const ready = !s.lastFreeClaim || (Date.now() - s.lastFreeClaim >= 10 * 60 * 1000);
        claimBtn.disabled = !ready;
        claimBtn.textContent = ready ? '+1 Gift Pack' : 'Gift Cooling';
      }
    }

    switchTab(tab) {
      if (this.activeTab === 'battle' && tab !== 'battle') {
        this.battle.abort();
      }
      this.activeTab = tab;
      document.querySelectorAll('.nav-tab').forEach(b => {
        b.classList.toggle('is-active', b.dataset.tab === tab);
      });
      document.querySelectorAll('.view-panel').forEach(p => {
        p.hidden = p.id !== `view-${tab}`;
      });
      this.renderCurrentTab();
    }

    renderCurrentTab() {
      const container = document.getElementById(`view-${this.activeTab}`);
      if (!container) return;
      if (this.activeTab === 'packs') this.gacha.render(container);
      else if (this.activeTab === 'battle') this.battle.render(container);
      else if (this.activeTab === 'deck') this.renderDeckView(container);
      else if (this.activeTab === 'binder') this.renderBinderView(container);
    }

    // ---------- Deck Builder ----------
    renderDeckView(container) {
      const s = this.state;
      const deckCards = s.deck.map(id => CD.CARD_BY_ID[id]).filter(Boolean);
      const totalCP = deckCards.reduce((sum, c) => sum + CD.computeCardPower(c, s.flair[c.id] || 0), 0);

      const ownedCards = CD.CARD_CATALOG
        .filter(c => (s.collection[c.id] || 0) > 0)
        .filter(c => this.deckFilterAff === 'all' || c.affinity === this.deckFilterAff)
        .sort((a, b) => CD.computeCardPower(b, s.flair[b.id] || 0) - CD.computeCardPower(a, s.flair[a.id] || 0));

      const affButtons = ['all', ...Object.keys(CD.AFFINITIES)].map(key => {
        const lbl = key === 'all' ? 'All Types' : CD.AFFINITIES[key].label;
        return `<button class="chip-btn ${this.deckFilterAff === key ? 'is-active' : ''}" data-aff="${key}" type="button">${lbl}</button>`;
      }).join('');

      container.innerHTML = `
        <section class="deck-view">
          <div class="section-intro">
            <div>
              <p class="eyebrow">Party Builder • 3-Card Folio</p>
              <h2 class="section-title">Assemble Your Active Deck</h2>
            </div>
            <div class="deck-stats-bar">
              <div class="pity-chip"><span>Total Party CP</span><strong>${totalCP}</strong></div>
              <button class="btn btn-gold" id="autoBuildBtn" type="button">Auto-Build Strongest</button>
              <button class="btn btn-primary" id="deckToBattleBtn" type="button">Enter Arena →</button>
            </div>
          </div>

          <div class="party-tray" id="partyTray"></div>

          <div class="filter-bar">
            <span class="filter-label">Owned Cards (${ownedCards.length})</span>
            <div class="chip-row">${affButtons}</div>
          </div>

          <div class="card-grid" id="deckOwnedGrid"></div>
        </section>
      `;

      const tray = container.querySelector('#partyTray');
      for (let i = 0; i < 3; i++) {
        const id = s.deck[i];
        const card = id ? CD.CARD_BY_ID[id] : null;
        const slot = document.createElement('div');
        slot.className = 'party-slot';
        slot.innerHTML = `<div class="party-slot-head">${i === 0 ? 'LEAD CONTENDER' : `BENCH SLOT ${i}`}</div>`;

        if (card) {
          const el = CR.createCardElement(card, {
            variant: 'grid',
            flair: s.flair[card.id] || 0,
            onClick: () => {
              if (s.deck.length > 1) {
                SFX.playClick();
                s.deck.splice(i, 1);
                this.saveState();
                this.renderDeckView(container);
              }
            },
          });
          slot.appendChild(el);
          const hint = document.createElement('button');
          hint.className = 'btn-link slot-action';
          hint.textContent = i === 0 ? 'Click card to remove' : 'Promote to Lead';
          hint.addEventListener('click', (e) => {
            e.stopPropagation();
            if (i > 0) {
              SFX.playClick();
              const tmp = s.deck[0];
              s.deck[0] = s.deck[i];
              s.deck[i] = tmp;
              this.saveState();
              this.renderDeckView(container);
            }
          });
          slot.appendChild(hint);
        } else {
          const empty = document.createElement('div');
          empty.className = 'empty-party-slot';
          empty.textContent = 'Select a card below';
          slot.appendChild(empty);
        }
        tray.appendChild(slot);
      }

      const grid = container.querySelector('#deckOwnedGrid');
      ownedCards.forEach(card => {
        const inDeck = s.deck.includes(card.id);
        const el = CR.createCardElement(card, {
          variant: 'grid',
          flair: s.flair[card.id] || 0,
          count: s.collection[card.id],
          inDeck,
          onClick: () => {
            SFX.playClick();
            const idx = s.deck.indexOf(card.id);
            if (idx !== -1) {
              if (s.deck.length > 1) s.deck.splice(idx, 1);
            } else if (s.deck.length < 3) {
              s.deck.push(card.id);
            } else {
              s.deck[2] = card.id;
            }
            this.saveState();
            this.renderDeckView(container);
          },
        });
        grid.appendChild(el);
      });

      container.querySelectorAll('.chip-btn').forEach(b => {
        b.addEventListener('click', () => {
          SFX.playClick();
          this.deckFilterAff = b.dataset.aff;
          this.renderDeckView(container);
        });
      });

      container.querySelector('#autoBuildBtn').addEventListener('click', () => {
        SFX.playRarityChime(3);
        const sorted = CD.CARD_CATALOG
          .filter(c => (s.collection[c.id] || 0) > 0)
          .sort((a, b) => CD.computeCardPower(b, s.flair[b.id] || 0) - CD.computeCardPower(a, s.flair[a.id] || 0));
        s.deck = sorted.slice(0, 3).map(c => c.id);
        this.saveState();
        this.renderDeckView(container);
      });

      container.querySelector('#deckToBattleBtn').addEventListener('click', () => {
        SFX.playClick();
        this.switchTab('battle');
      });
    }

    // ---------- Collector Binder ----------
    renderBinderView(container) {
      const s = this.state;
      const ownedUnique = CD.CARD_CATALOG.filter(c => (s.collection[c.id] || 0) > 0).length;
      const pct = Math.round((ownedUnique / CD.CARD_CATALOG.length) * 100);

      const filtered = CD.CARD_CATALOG.filter(c => {
        if (this.binderFilterRarity !== 'all' && String(c.rarityTier) !== this.binderFilterRarity) return false;
        if (this.binderFilterAff !== 'all' && c.affinity !== this.binderFilterAff) return false;
        return true;
      });

      const rarChips = [
        { k: 'all', l: 'All Rarities' },
        { k: '1', l: '◊ Common' },
        { k: '2', l: '◊◊ Uncommon' },
        { k: '3', l: '◊◊◊ Rare' },
        { k: '4', l: '◊◊◊◊ EX' },
        { k: '5', l: '★ Illustration' },
        { k: '6', l: '👑 Crown' },
      ].map(r => `<button class="chip-btn rar-chip ${this.binderFilterRarity === r.k ? 'is-active' : ''}" data-rar="${r.k}" type="button">${r.l}</button>`).join('');

      container.innerHTML = `
        <section class="binder-view">
          <div class="section-intro">
            <div>
              <p class="eyebrow">First Edition Catalog • 26 Plates</p>
              <h2 class="section-title">Collector Binder</h2>
            </div>
            <div class="binder-progress">
              <div class="prog-meta">
                <span>${ownedUnique} / ${CD.CARD_CATALOG.length} Collected (${pct}%)</span>
                <button class="btn btn-gold btn-sm" id="binderCraftBtn" type="button">Craft ({${s.packPoints}} pts)</button>
              </div>
              <div class="prog-track"><div class="prog-fill" style="width:${pct}%"></div></div>
            </div>
          </div>

          <div class="filter-bar">
            <div class="chip-row">${rarChips}</div>
          </div>

          <div class="card-grid binder-grid" id="binderGrid"></div>
        </section>
      `;

      // Clean curly braces in craft button text
      container.querySelector('#binderCraftBtn').textContent = `Craft Exchange (${s.packPoints} pts)`;
      container.querySelector('#binderCraftBtn').addEventListener('click', () => {
        SFX.playClick();
        this.openCraftModal();
      });

      container.querySelectorAll('.rar-chip').forEach(b => {
        b.addEventListener('click', () => {
          SFX.playClick();
          this.binderFilterRarity = b.dataset.rar;
          this.renderBinderView(container);
        });
      });

      const grid = container.querySelector('#binderGrid');
      filtered.forEach(card => {
        const count = s.collection[card.id] || 0;
        const owned = count > 0;
        const el = CR.createCardElement(card, {
          variant: 'grid',
          count: owned ? count : null,
          flair: s.flair[card.id] || 0,
          locked: !owned,
          tilt: owned,
          onClick: () => {
            SFX.playClick();
            this.openInspectModal(card);
          },
        });
        grid.appendChild(el);
      });
    }

    // ---------- Card Inspector Modal ----------
    openInspectModal(card) {
      const modal = document.getElementById('cardModal');
      const body = document.getElementById('cardModalBody');
      if (!modal || !body) return;

      const s = this.state;
      const count = s.collection[card.id] || 0;
      const flair = s.flair[card.id] || 0;
      const owned = count > 0;
      const rar = CD.RARITIES[card.rarityTier];
      const aff = CD.AFFINITIES[card.affinity];
      const stats = CD.getScaledStats(card, flair);
      const cp = CD.computeCardPower(card, flair);
      const canFlair = owned && count >= 2 && flair < 3;

      body.innerHTML = `
        <div class="inspect-layout">
          <div class="inspect-card-stage" id="inspectCardStage"></div>
          <div class="inspect-details">
            <div class="inspect-badges">
              <span class="rarity-pill" style="color:${rar.color}">${rar.symbol} ${rar.label}</span>
              <span class="aff-pill" style="background:${aff.soft}; color:${aff.color}">${Art.renderAffinityIconSVG(card.affinity, 13)} ${aff.label}</span>
              <span class="set-pill">${card.setNum}</span>
            </div>
            <h2 class="inspect-title">${card.name}</h2>
            <p class="inspect-flavor">“${card.flavor}”</p>

            <div class="inspect-stat-grid">
              <div><span>Power</span><strong>${cp} CP</strong></div>
              <div><span>Health</span><strong>${stats.hp} HP</strong></div>
              <div><span>Mana</span><strong>${stats.mp} MP</strong></div>
              <div><span>Speed</span><strong>${stats.spd}</strong></div>
              <div><span>Phys ATK</span><strong>${stats.pAtk}</strong></div>
              <div><span>Phys DEF</span><strong>${stats.pDef}</strong></div>
              <div><span>Mag ATK</span><strong>${stats.mAtk}</strong></div>
              <div><span>Mag DEF</span><strong>${stats.mDef}</strong></div>
            </div>

            <div class="inspect-section">
              <h4>Moves &amp; Dice Scaling</h4>
              <ul class="inspect-moves">
                ${card.attacks.map(a => {
                  const def = CE.attacks_dict[a] || {};
                  return `<li>
                    <strong>${a}</strong>
                    <span class="mono">${Math.round(def.mana_cost || 0)} MP • Acc ${Math.round((def.accuracy || 1) * 100)}% • 2d6 Crit 11+</span>
                  </li>`;
                }).join('')}
              </ul>
            </div>

            ${card.traits.length ? `
              <div class="inspect-section">
                <h4>Traits &amp; Relics</h4>
                <div class="inspect-traits">
                  ${card.traits.map(t => {
                    const td = CE.traits_dict[t];
                    return `<div class="inspect-trait-item"><strong>${t}</strong>${td && td.desc ? `<span>${td.desc}</span>` : ''}</div>`;
                  }).join('')}
                </div>
              </div>
            ` : ''}

            <div class="inspect-actions">
              <span class="owned-note">${owned ? `Owned: ×${count} • Flair ${'✦'.repeat(flair)}${'✧'.repeat(3 - flair)}` : `Not yet pulled • Craft for ${rar.craftCost} pts`}</span>
              <div class="inspect-btn-row">
                ${canFlair ? `<button class="btn btn-gold" id="ascendFlairBtn">Ascend Flair (+4% Power)</button>` : ''}
                ${!owned ? `<button class="btn btn-primary" id="craftThisBtn" ${s.packPoints < rar.craftCost ? 'disabled' : ''}>Craft (${rar.craftCost} pts)</button>` : ''}
              </div>
            </div>
          </div>
        </div>
      `;

      const stage = body.querySelector('#inspectCardStage');
      stage.appendChild(CR.createCardElement(card, { variant: 'inspect', flair, locked: !owned, tilt: true }));

      const flairBtn = body.querySelector('#ascendFlairBtn');
      if (flairBtn) {
        flairBtn.addEventListener('click', () => {
          s.collection[card.id] -= 1;
          s.flair[card.id] = (s.flair[card.id] || 0) + 1;
          this.saveState();
          SFX.playRarityChime(5);
          this.openInspectModal(card);
          this.renderCurrentTab();
        });
      }

      const craftBtn = body.querySelector('#craftThisBtn');
      if (craftBtn) {
        craftBtn.addEventListener('click', () => {
          if (s.packPoints < rar.craftCost) return;
          s.packPoints -= rar.craftCost;
          s.collection[card.id] = (s.collection[card.id] || 0) + 1;
          this.saveState();
          this.updateHeaderHUD();
          SFX.playRarityChime(card.rarityTier);
          this.openInspectModal(card);
          this.renderCurrentTab();
        });
      }

      modal.hidden = false;
    }

    // ---------- Pack Points Exchange Modal ----------
    openCraftModal() {
      const modal = document.getElementById('craftModal');
      const body = document.getElementById('craftModalBody');
      if (!modal || !body) return;
      const s = this.state;

      const rows = CD.CARD_CATALOG
        .slice()
        .sort((a, b) => a.rarityTier - b.rarityTier)
        .map(c => {
          const rar = CD.RARITIES[c.rarityTier];
          const owned = (s.collection[c.id] || 0) > 0;
          const canBuy = s.packPoints >= rar.craftCost;
          return `<div class="craft-row">
            <div class="craft-info">
              <span class="rarity-pill" style="color:${rar.color}">${rar.symbol}</span>
              <strong>${c.name}</strong>
              <span class="craft-sub">${CD.computeCardPower(c)} CP ${owned ? '• Owned' : ''}</span>
            </div>
            <button class="btn btn-sm ${canBuy ? 'btn-gold' : 'btn-ghost'}" data-craft-id="${c.id}" ${!canBuy ? 'disabled' : ''}>
              ${rar.craftCost} pts
            </button>
          </div>`;
        }).join('');

      body.innerHTML = `
        <div class="craft-header">
          <div>
            <p class="eyebrow">Pack Point Exchange</p>
            <h3>Commission a Missing Folio</h3>
          </div>
          <div class="pity-chip"><span>Balance</span><strong>${s.packPoints} pts</strong></div>
        </div>
        <div class="craft-list">${rows}</div>
      `;

      body.querySelectorAll('[data-craft-id]').forEach(btn => {
        btn.addEventListener('click', () => {
          const card = CD.CARD_BY_ID[btn.dataset.craftId];
          const cost = CD.RARITIES[card.rarityTier].craftCost;
          if (s.packPoints < cost) return;
          s.packPoints -= cost;
          s.collection[card.id] = (s.collection[card.id] || 0) + 1;
          this.saveState();
          this.updateHeaderHUD();
          SFX.playRarityChime(card.rarityTier);
          this.openCraftModal();
          this.renderCurrentTab();
        });
      });

      modal.hidden = false;
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const app = new PocketArenaApp();
    global.PocketApp = app;
    app.init();
  });
})(typeof window !== 'undefined' ? window : globalThis);
