/* =================================================================
   Pocket Arena — Minimal Swipe-First App Shell
   3 tabs (Packs · Battle · Cards), pointer swipe helper, unified
   Active Party + 12-card swipeable 156-card Binder, swipeable
   Card Inspector, and single `?` Studio Drawer (Odds/Craft/Reset).
   ================================================================= */
(function (global) {
  'use strict';

  const CD = global.CardData;
  const CE = global.CombatEngine;
  const CR = global.CardRenderer;
  const Art = global.ArtStudio;
  const SFX = global.AudioFX;

  const SAVE_KEY = 'pocket_arena_save_v1';
  const PAGE_SIZE = 12;

  function _sanitizeDeckIds(ids) {
    const validIds = Array.isArray(ids) ? ids.filter(id => Boolean(CD.CARD_BY_ID[id])) : [];
    const fighters = validIds.filter(id => CD.CARD_BY_ID[id].cardType !== 'item');
    const items = validIds.filter(id => CD.CARD_BY_ID[id].cardType === 'item').slice(0, 4);
    if (fighters.length < 6) return CD.STARTER_DECK_IDS.slice();
    return [...fighters, ...items].slice(0, 10);
  }

  function defaultState() {
    const col = {};
    CD.STARTER_CARD_IDS.forEach(id => { col[id] = 1; });
    const starter = CD.STARTER_DECK_IDS.slice();
    return {
      collection: col,
      flair: {},
      equippedItems: {},
      deck: starter.slice(),
      savedDecks: [starter.slice(), starter.slice(), starter.slice()],
      activeDeckSlot: 0,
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
      tutorialSeen: false,
    };
  }

  class PocketArenaApp {
    constructor() {
      this.state = this.loadState();
      SFX.setMuted(this.state.muted);
      this.activeTab = 'packs';
      this.gacha = new global.GachaController(this);
      this.battle = new global.BattleController(this);
      // Binder state (Select & View Cards First!)
      this.binderScope = 'all';
      this.binderRarity = 'all';
      this.binderArchetype = 'all';
      this.binderPage = 0;
      this.selectedBinderCardId = null;
      // Dedicated Decks Builder state
      this.deckScope = 'all';
      this.deckArchetype = 'all';
      this.deckPage = 0;
      this.swapDeckSlotIdx = null;
      this.inspectList = [];
      this.inspectIdx = 0;
      this._justAddedDeckIdx = -1;
      this._cascadeDeck = false;
      this._binderTurnDir = 0;
      this._deckTurnDir = 0;
      this._inspectDir = 0;
      this._inspectCelebrate = false;
    }

    loadState() {
      try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (!raw) return defaultState();
        const st = { ...defaultState(), ...JSON.parse(raw) };
        st.collection = st.collection || {};
        st.flair = st.flair || {};
        st.equippedItems = st.equippedItems || {};
        st.clearedStages = Array.isArray(st.clearedStages) ? st.clearedStages : [];
        st.tutorialSeen = Boolean(st.tutorialSeen);
        (CD.STARTER_ITEM_IDS || []).forEach(id => {
          if (!st.collection[id]) st.collection[id] = 1;
        });
        CD.STARTER_DECK_IDS.forEach(id => {
          if (!st.collection[id]) st.collection[id] = 1;
        });
        st.deck = _sanitizeDeckIds(st.deck);
        const slotIdx = Math.max(0, Math.min(2, Number(st.activeDeckSlot) || 0));
        st.activeDeckSlot = slotIdx;
        if (!Array.isArray(st.savedDecks) || st.savedDecks.length < 3) {
          st.savedDecks = [st.deck.slice(), st.deck.slice(), st.deck.slice()];
        } else {
          st.savedDecks = [0, 1, 2].map(i => _sanitizeDeckIds(st.savedDecks[i]));
        }
        st.savedDecks[slotIdx] = st.deck.slice();
        return st;
      } catch {
        return defaultState();
      }
    }

    saveState() {
      try {
        if (Array.isArray(this.state.savedDecks)) {
          const idx = Math.max(0, Math.min(2, Number(this.state.activeDeckSlot) || 0));
          this.state.savedDecks[idx] = this.state.deck.slice();
        }
        localStorage.setItem(SAVE_KEY, JSON.stringify(this.state));
      } catch { /* ignore */ }
    }

    /**
     * Unified touch + mouse swipe gesture helper.
     */
    bindSwipe(el, { onLeft, onRight, onUp, onDrag, onRelease, threshold = 48, ignoreSelector = null } = {}) {
      if (!el) return;
      let active = false;
      let startX = 0;
      let startY = 0;
      let moved = false;

      el.addEventListener('pointerdown', (e) => {
        if (ignoreSelector && e.target.closest(ignoreSelector)) return;
        active = true;
        moved = false;
        startX = e.clientX;
        startY = e.clientY;
      });
      el.addEventListener('pointermove', (e) => {
        if (!active) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (Math.abs(dx) > 10 || Math.abs(dy) > 10) moved = true;
        if (onDrag && Math.abs(dx) > Math.abs(dy)) onDrag(dx, dy);
      });
      const finish = (e) => {
        if (!active) return;
        active = false;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (onRelease) onRelease(dx, dy);
        if (!moved) return;
        if (Math.abs(dx) >= threshold && Math.abs(dx) > Math.abs(dy)) {
          if (dx < 0 && onLeft) onLeft();
          else if (dx > 0 && onRight) onRight();
        } else if (dy <= -threshold && onUp) {
          onUp();
        }
      };
      el.addEventListener('pointerup', finish);
      el.addEventListener('pointercancel', finish);
    }

    init() {
      document.querySelectorAll('.dock-tab').forEach(btn => {
        btn.addEventListener('click', () => {
          SFX.playClick();
          this.switchTab(btn.dataset.tab);
        });
      });

      const muteBtn = document.getElementById('muteBtn');
      if (muteBtn) {
        muteBtn.addEventListener('click', () => {
          this.state.muted = SFX.toggleMute();
          this.saveState();
          this.updateHeaderHUD();
        });
      }

      const claimBtn = document.getElementById('claimFreePackBtn');
      if (claimBtn) {
        claimBtn.addEventListener('click', () => this.claimFreePack());
      }

      const infoBtn = document.getElementById('studioInfoBtn');
      if (infoBtn) {
        infoBtn.addEventListener('click', () => {
          SFX.playClick();
          this.openStudioDrawer('howto');
        });
      }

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
        } else if (!document.getElementById('cardModal').hidden) {
          if (e.key === 'ArrowRight') this._stepInspect(1);
          if (e.key === 'ArrowLeft') this._stepInspect(-1);
        }
      });

      this._initPWA();
      this.updateHeaderHUD();
      this.renderCurrentTab();
    }

    _initPWA() {
      this._deferredInstallPrompt = null;
      const installBtn = document.getElementById('installPwaBtn');

      if ('serviceWorker' in navigator) {
        const upgradeSW = async () => {
          try {
            const regs = await navigator.serviceWorker.getRegistrations();
            await Promise.all(regs.map((r) => r.update().catch(() => {})));
            const reg = await navigator.serviceWorker.register('./sw.js?v=31');
            await reg.update().catch(() => {});
          } catch { /* ignore local file:// */ }
        };
        upgradeSW();
      }

      window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        this._deferredInstallPrompt = e;
        if (installBtn) installBtn.hidden = false;
      });

      window.addEventListener('appinstalled', () => {
        this._deferredInstallPrompt = null;
        if (installBtn) installBtn.hidden = true;
      });

      if (installBtn) {
        installBtn.addEventListener('click', () => this.promptInstallPWA());
      }
    }

    async promptInstallPWA() {
      if (!this._deferredInstallPrompt) return;
      SFX.playClick();
      const promptEvent = this._deferredInstallPrompt;
      this._deferredInstallPrompt = null;
      try {
        promptEvent.prompt();
        await promptEvent.userChoice;
      } catch { /* ignore */ }
      const installBtn = document.getElementById('installPwaBtn');
      if (installBtn) installBtn.hidden = true;
    }

    claimFreePack() {
      const cooldownMs = 10 * 60 * 1000;
      const now = Date.now();
      if (this.state.lastFreeClaim && now - this.state.lastFreeClaim < cooldownMs) return;
      SFX.playRarityChime(3);
      this.state.packs += 1;
      this.state.lastFreeClaim = now;
      this.saveState();
      this.updateHeaderHUD();
      if (this.activeTab === 'packs' && this.gacha.stage !== 'reveal') {
        this.renderCurrentTab();
      }
    }

    updateHeaderHUD() {
      const s = this.state;
      const setText = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
      setText('hudPacks', String(s.packs));
      setText('hudDust', String(s.stardust));
      setText('dockPackBadge', String(s.packs));

      const dockBadge = document.getElementById('dockPackBadge');
      if (dockBadge) dockBadge.hidden = s.packs <= 0;

      const muteBtn = document.getElementById('muteBtn');
      if (muteBtn) muteBtn.textContent = s.muted ? '🔇' : '🔊';

      const claimBtn = document.getElementById('claimFreePackBtn');
      if (claimBtn) {
        const ready = !s.lastFreeClaim || (Date.now() - s.lastFreeClaim >= 10 * 60 * 1000);
        claimBtn.hidden = !ready;
      }
    }

    switchTab(tab) {
      if (this.activeTab === 'battle' && tab !== 'battle') this.battle.abort();
      if (tab === 'packs' && !this.gacha.isTearing && (this.gacha.stage === 'summary' || (this.activeTab === 'packs' && this.gacha.stage === 'wheel'))) {
        this.gacha.stage = 'carousel';
      }
      if (tab !== 'decks') {
        this.swapDeckSlotIdx = null;
      }
      this.activeTab = tab;
      document.querySelectorAll('.dock-tab').forEach(b => {
        b.classList.toggle('is-active', b.dataset.tab === tab);
      });
      document.querySelectorAll('.view-panel').forEach(p => {
        p.hidden = p.id !== `view-${tab}`;
      });
      this.renderCurrentTab();
      window.scrollTo(0, 0);
    }

    renderCurrentTab() {
      const container = document.getElementById(`view-${this.activeTab}`);
      if (!container) return;
      if (this.activeTab === 'packs') this.gacha.render(container);
      else if (this.activeTab === 'battle') this.battle.render(container);
      else if (this.activeTab === 'cards') this.renderCardsView(container);
      else if (this.activeTab === 'decks') this.renderDecksView(container);
    }

    _getEquippedItem(cardId) {
      const eqId = this.state.equippedItems && this.state.equippedItems[cardId];
      if (!eqId) return null;
      const item = CD.CARD_BY_ID[eqId];
      return (item && item.cardType === 'item' && (this.state.collection[eqId] || 0) > 0) ? item : null;
    }

    _filteredCards() {
      const s = this.state;
      return CD.ALL_CARDS.filter(c => {
        if (this.binderScope === 'owned' && !(s.collection[c.id] > 0)) return false;
        if (this.binderScope === 'fighters' && c.cardType === 'item') return false;
        if (this.binderScope === 'items' && c.cardType !== 'item') return false;
        if (this.binderRarity !== 'all' && String(c.rarityTier) !== this.binderRarity) return false;
        if (this.binderArchetype !== 'all' && c.archetype !== this.binderArchetype) return false;
        return true;
      });
    }

    async _flyUICard(fromEl, toEl, contentHtml, { durationMs = 280, arcY = -36, endScale = 0.28 } = {}) {
      if (!fromEl || !toEl) return;
      const fR = fromEl.getBoundingClientRect();
      const tR = toEl.getBoundingClientRect();
      const w = fromEl.offsetWidth || fR.width || 110;
      const h = fromEl.offsetHeight || fR.height || 148;
      const ghost = document.createElement('div');
      ghost.className = 'ui-flying-card';
      ghost.style.width = `${w}px`;
      ghost.style.height = `${h}px`;
      ghost.style.left = `${fR.left + (fR.width - w) / 2}px`;
      ghost.style.top = `${fR.top + (fR.height - h) / 2}px`;
      ghost.innerHTML = contentHtml;
      document.body.appendChild(ghost);
      const dx = (tR.left + tR.width / 2) - (fR.left + fR.width / 2);
      const dy = (tR.top + tR.height / 2) - (fR.top + fR.height / 2);
      const midScale = (1 + endScale) / 2 + 0.06;
      const anim = ghost.animate([
        { transform: 'perspective(800px) translate3d(0px, 0px, 0px) rotate(0deg) scale(1)', opacity: 0.98 },
        { transform: `perspective(800px) translate3d(${(dx * 0.5).toFixed(1)}px, ${(dy * 0.5 + arcY).toFixed(1)}px, 0px) rotate(-6deg) scale(${midScale.toFixed(2)})`, opacity: 1, offset: 0.52 },
        { transform: `perspective(800px) translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0px) rotate(4deg) scale(${endScale})`, opacity: 0.25 },
      ], { duration: durationMs, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' });
      await Promise.race([
        anim.finished.catch(() => {}),
        new Promise(r => setTimeout(r, durationMs + 120)),
      ]);
      ghost.remove();
    }

    // ---------- BINDER TAB: Pure Card Collection & Viewing First and Foremost! ----------
    renderCardsView(container) {
      const s = this.state;
      const ownedUnique = CD.ALL_CARDS.filter(c => (s.collection[c.id] || 0) > 0).length;
      const pctOwned = Math.round((ownedUnique / Math.max(1, CD.ALL_CARDS.length)) * 100);

      const list = this._filteredCards();
      const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
      this.binderPage = Math.max(0, Math.min(totalPages - 1, this.binderPage));
      const slice = list.slice(this.binderPage * PAGE_SIZE, (this.binderPage + 1) * PAGE_SIZE);

      const rarChips = [
        { k: 'all', l: 'Any ★' }, { k: '1', l: '◊' }, { k: '2', l: '◊◊' },
        { k: '3', l: '◊◊◊' }, { k: '4', l: 'EX' }, { k: '5', l: '★' }, { k: '6', l: '👑' },
      ].map(r => `<button class="chip-btn ${this.binderRarity === r.k ? 'is-active' : ''}" data-rar="${r.k}" type="button">${r.l}</button>`).join('');

      const archChips = [
        { k: 'all', l: 'All Styles' },
        ...CE.ARCHETYPE_LIST.map(a => ({ k: a.key, l: `${a.icon} ${a.shortLabel}` })),
      ].map(a => `<button class="chip-btn arch-chip ${this.binderArchetype === a.k ? 'is-active' : ''}" data-arch="${a.k}" type="button">${a.l}</button>`).join('');

      container.innerHTML = `
        <section class="cards-unified-view binder-pure-view">
          <div class="binder-collection-header">
            <div class="bch-progress-group">
              <div class="bch-title-row">
                <h2>Card Binder</h2>
                <span class="bch-count-pill"><strong>${ownedUnique}</strong> / ${CD.ALL_CARDS.length} (${pctOwned}%)</span>
              </div>
              <div class="bch-meter"><div class="bch-meter-fill" style="width:${pctOwned}%"></div></div>
            </div>
            <span class="bch-hint">Tap any card to select &amp; view full art, moves &amp; lore</span>
          </div>

          <div class="binder-bar">
            <div class="segmented seg-sm">
              <button class="seg-btn ${this.binderScope === 'all' ? 'is-active' : ''}" data-scope="all" type="button">All ${CD.ALL_CARDS.length}</button>
              <button class="seg-btn ${this.binderScope === 'owned' ? 'is-active' : ''}" data-scope="owned" type="button">Owned (${ownedUnique})</button>
              <button class="seg-btn ${this.binderScope === 'fighters' ? 'is-active' : ''}" data-scope="fighters" type="button">Fighters</button>
              <button class="seg-btn ${this.binderScope === 'items' ? 'is-active' : ''}" data-scope="items" type="button">⚙ Gear</button>
            </div>
            <div class="chip-row">${rarChips}</div>
            <div class="pager-controls">
              <button class="pager-btn" id="pagePrevBtn" type="button" ${this.binderPage <= 0 ? 'disabled' : ''}>‹</button>
              <span class="pager-label">${this.binderPage + 1} / ${totalPages}</span>
              <button class="pager-btn" id="pageNextBtn" type="button" ${this.binderPage >= totalPages - 1 ? 'disabled' : ''}>›</button>
            </div>
          </div>
          <div class="chip-row arch-filter-row">${archChips}</div>

          <div class="card-grid swipe-binder-grid" id="unifiedCardGrid"></div>
        </section>
      `;

      const grid = container.querySelector('#unifiedCardGrid');
      const turnDir = this._binderTurnDir;
      this._binderTurnDir = 0;

      if (slice.length === 0) {
        grid.innerHTML = '<div class="empty-binder-msg">No cards match this filter.</div>';
      } else {
        slice.forEach((card, cardIdx) => {
          const isItem = card.cardType === 'item';
          const count = s.collection[card.id] || 0;
          const owned = count > 0;
          const inDeckCount = s.deck.filter(id => id === card.id).length;
          const eqItem = !isItem ? this._getEquippedItem(card.id) : null;
          const wrapEl = CR.createCardElement(card, {
            variant: 'grid',
            count: owned ? count : null,
            flair: s.flair[card.id] || 0,
            inDeck: inDeckCount > 0,
            locked: !owned,
            tilt: true,
            equippedItem: eqItem,
            selected: this.selectedBinderCardId === card.id,
            onClick: () => {
              SFX.playClick();
              this.selectedBinderCardId = card.id;
              grid.querySelectorAll('.tcg-card-wrap.is-binder-selected').forEach(el => el.classList.remove('is-binder-selected'));
              wrapEl.classList.add('is-binder-selected');
              this.openInspectModal(card, list);
            },
          });
          if (this.selectedBinderCardId === card.id) {
            wrapEl.classList.add('is-binder-selected');
          }
          if (turnDir !== 0) {
            wrapEl.classList.add(turnDir > 0 ? 'anim-binder-next' : 'anim-binder-prev');
            wrapEl.style.animationDelay = `${cardIdx * 16}ms`;
          }
          grid.appendChild(wrapEl);
        });
      }

      const turnPage = (dir) => {
        const next = this.binderPage + dir;
        if (next < 0 || next >= totalPages) return;
        SFX.playClick();
        this._binderTurnDir = dir;
        this.binderPage = next;
        this.renderCardsView(container);
      };
      container.querySelector('#pagePrevBtn').addEventListener('click', () => turnPage(-1));
      container.querySelector('#pageNextBtn').addEventListener('click', () => turnPage(1));
      this.bindSwipe(grid, { onLeft: () => turnPage(1), onRight: () => turnPage(-1) });

      container.querySelectorAll('[data-scope]').forEach(b => {
        b.addEventListener('click', () => { SFX.playClick(); this.binderScope = b.dataset.scope; this.binderPage = 0; this._binderTurnDir = 1; this.renderCardsView(container); });
      });
      container.querySelectorAll('[data-rar]').forEach(b => {
        b.addEventListener('click', () => { SFX.playClick(); this.binderRarity = b.dataset.rar; this.binderPage = 0; this._binderTurnDir = 1; this.renderCardsView(container); });
      });
      container.querySelectorAll('[data-arch]').forEach(b => {
        b.addEventListener('click', () => { SFX.playClick(); this.binderArchetype = b.dataset.arch; this.binderPage = 0; this._binderTurnDir = 1; this.renderCardsView(container); });
      });
    }

    // ---------- DEDICATED DECKS TAB: 3 Saved Deck Slots + Visual 10-Card Mat + Owned Pool ----------
    _filteredDeckPoolCards() {
      const s = this.state;
      return CD.ALL_CARDS
        .filter(c => {
          if (!((s.collection[c.id] || 0) > 0)) return false;
          if (this.deckScope === 'fighters' && c.cardType === 'item') return false;
          if (this.deckScope === 'items' && c.cardType !== 'item') return false;
          if (this.deckArchetype !== 'all' && c.archetype !== this.deckArchetype) return false;
          return true;
        })
        .sort((a, b) => {
          const aItem = a.cardType === 'item' ? 1 : 0;
          const bItem = b.cardType === 'item' ? 1 : 0;
          if (aItem !== bItem) return aItem - bItem;
          return b.rarityTier - a.rarityTier || CD.computeCardPower(b, s.flair[b.id] || 0) - CD.computeCardPower(a, s.flair[a.id] || 0);
        });
    }

    renderDecksView(container) {
      const s = this.state;
      const activeSlot = Math.max(0, Math.min(2, Number(s.activeDeckSlot) || 0));
      const deckCards = s.deck.map(id => CD.CARD_BY_ID[id]).filter(Boolean);
      const fighterCount = deckCards.filter(c => c.cardType !== 'item').length;
      const itemCount = deckCards.filter(c => c.cardType === 'item').length;
      const totalCP = deckCards.reduce((sum, c) => sum + CD.computeCardPower(c, s.flair[c.id] || 0, this._getEquippedItem(c.id)), 0);

      const archCounts = {};
      deckCards.forEach(c => { archCounts[c.archetype] = (archCounts[c.archetype] || 0) + 1; });
      const synergyHtml = Object.entries(archCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([k, n]) => {
          const a = CE.ARCHETYPES[k] || CE.ARCHETYPES.tempo;
          return `<span class="syn-chip ${n >= 4 ? 'is-hot' : ''}" style="background:${a.soft}; color:${a.color}" title="${a.label}: ${a.pitch}">${a.icon} ${a.shortLabel} ${n}</span>`;
        }).join('');

      const deckPageSize = 8;
      const poolList = this._filteredDeckPoolCards();
      const totalPages = Math.max(1, Math.ceil(poolList.length / deckPageSize));
      this.deckPage = Math.max(0, Math.min(totalPages - 1, this.deckPage));
      const poolSlice = poolList.slice(this.deckPage * deckPageSize, (this.deckPage + 1) * deckPageSize);

      const archChips = [
        { k: 'all', l: 'All Styles' },
        ...CE.ARCHETYPE_LIST.map(a => ({ k: a.key, l: `${a.icon} ${a.shortLabel}` })),
      ].map(a => `<button class="chip-btn arch-chip ${this.deckArchetype === a.k ? 'is-active' : ''}" data-deck-arch="${a.k}" type="button">${a.l}</button>`).join('');

      const swapCard = (this.swapDeckSlotIdx !== null && s.deck[this.swapDeckSlotIdx])
        ? CD.CARD_BY_ID[s.deck[this.swapDeckSlotIdx]]
        : null;

      const slotsHtml = Array.from({ length: 10 }, (_, idx) => {
        const cardId = s.deck[idx];
        const card = cardId ? CD.CARD_BY_ID[cardId] : null;
        if (!card) {
          return `
            <div class="deck-visual-slot is-empty-slot" data-dslot="${idx}">
              <span class="dvs-plus">+</span>
              <small>Slot ${idx + 1}</small>
            </div>
          `;
        }
        const isItem = card.cardType === 'item';
        const eqItem = !isItem ? this._getEquippedItem(card.id) : null;
        const rar = CD.RARITIES[card.rarityTier] || CD.RARITIES[1];
        const arch = CE.ARCHETYPES[card.archetype] || CE.ARCHETYPES.tempo;
        const artUrl = Art.artUrlFor(card.artKey, false);
        const cost = CE.getBaseCost(card);
        const st = !isItem ? CD.getScaledStats(card, s.flair[card.id] || 0, eqItem) : null;
        const isSwapping = this.swapDeckSlotIdx === idx;
        return `
          <div class="deck-visual-slot ${isItem ? 'is-gear-slot' : ''} ${isSwapping ? 'is-swap-target' : ''}" data-dslot="${idx}" style="--slot-accent:${isItem ? '#C79A24' : arch.color}">
            <div class="dvs-art-wrap" data-dslot-view="${idx}" title="View ${card.name}${!isItem ? ' & equip Gear' : ''}">
              <img src="${artUrl}" data-art-src="${artUrl}" alt="${card.name}" loading="eager" onerror="window.__paArtErr && window.__paArtErr(this)" />
              <span class="dvs-cost">⚡${cost}</span>
              ${eqItem ? `<span class="dvs-gear-badge" title="Equipped: ${eqItem.name}">${eqItem.icon || '⚙'}</span>` : ''}
              ${isSwapping ? '<span class="dvs-swap-banner">TAP CARD BELOW</span>' : ''}
            </div>
            <div class="dvs-meta" data-dslot-view="${idx}">
              <strong>${isItem ? `${card.icon || '⚙'} ` : ''}${card.name}</strong>
              <span>${isItem ? (card.shortEffect || 'Gear').split(' · ')[0] : `${st.atk} ATK · ${st.hp} HP`} <b style="color:${rar.color}">${rar.symbol}</b></span>
            </div>
            <button class="dvs-remove-btn" data-dslot-remove="${idx}" type="button" aria-label="${isSwapping ? 'Cancel swap' : `Remove or replace ${card.name}`}" title="${isSwapping ? 'Cancel replace' : `Remove or replace ${card.name}`}">${isSwapping ? '↺' : '×'}</button>
          </div>
        `;
      }).join('');

      container.innerHTML = `
        <section class="decks-builder-view">
          <div class="deck-mat-box">
            <div class="deck-mat-head">
              <div class="segmented seg-sm">
                ${[0, 1, 2].map(i => `<button class="seg-btn ${activeSlot === i ? 'is-active' : ''}" data-deck-slot="${i}" type="button">Deck ${i + 1}</button>`).join('')}
              </div>
              <div class="party-meta">
                <span class="pm-label">${s.deck.length}/10 CARDS · ${fighterCount} ⚔ / ${itemCount} ⚙ (Min 6 ⚔)</span>
                <strong>${totalCP} CP</strong>
              </div>
              <div class="syn-row">${synergyHtml}</div>
              <button class="btn btn-gold btn-sm" id="autoBestBtn" type="button">Auto-Build 10</button>
            </div>

            <div class="deck-visual-grid" id="deckVisualSlots">${slotsHtml}</div>

            <div class="deck-mat-status ${swapCard ? 'is-swap-active' : ''}" id="deckStatusHint">
              ${swapCard
                ? `<span>⇄ Replacing <strong>${swapCard.name}</strong> — tap an owned card below to swap in, or tap ↺ to cancel.</span>`
                : '<span>Tap a deck card to view &amp; equip ⚙ Gear · Tap <strong>×</strong> to remove/replace · Tap cards below to add</span>'
              }
            </div>
          </div>

          <div class="deck-pool-section">
            <div class="binder-bar deck-pool-bar">
              <div class="segmented seg-sm">
                <button class="seg-btn ${this.deckScope === 'all' ? 'is-active' : ''}" data-deck-scope="all" type="button">All Owned (${poolList.length})</button>
                <button class="seg-btn ${this.deckScope === 'fighters' ? 'is-active' : ''}" data-deck-scope="fighters" type="button">Fighters</button>
                <button class="seg-btn ${this.deckScope === 'items' ? 'is-active' : ''}" data-deck-scope="items" type="button">⚙ Gear</button>
              </div>
              <div class="chip-row">${archChips}</div>
              <div class="pager-controls">
                <button class="pager-btn" id="deckPoolPrevBtn" type="button" ${this.deckPage <= 0 ? 'disabled' : ''}>‹</button>
                <span class="pager-label">${this.deckPage + 1} / ${totalPages}</span>
                <button class="pager-btn" id="deckPoolNextBtn" type="button" ${this.deckPage >= totalPages - 1 ? 'disabled' : ''}>›</button>
              </div>
            </div>

            <div class="card-grid deck-pool-grid" id="deckPoolGrid"></div>
          </div>
        </section>
      `;

      const justAdded = this._justAddedDeckIdx;
      const cascade = this._cascadeDeck;
      this._justAddedDeckIdx = -1;
      this._cascadeDeck = false;
      const slotEls = container.querySelectorAll('.deck-visual-slot');
      slotEls.forEach((el, i) => {
        if (cascade) {
          el.classList.add('anim-pill-land');
          el.style.animationDelay = `${i * 25}ms`;
        } else if (i === justAdded) {
          el.classList.add('anim-pill-land');
        }
      });

      const showHintWarn = (msg) => {
        const hintEl = container.querySelector('#deckStatusHint');
        if (!hintEl) return;
        hintEl.innerHTML = `<span><strong>${msg}</strong></span>`;
        hintEl.classList.add('is-warn');
        clearTimeout(hintEl._t);
        hintEl._t = setTimeout(() => this.renderDecksView(container), 1800);
      };

      // Switch between Deck 1 / Deck 2 / Deck 3
      container.querySelectorAll('[data-deck-slot]').forEach(btn => {
        btn.addEventListener('click', () => {
          const nextSlot = Number(btn.dataset.deckSlot);
          if (nextSlot === activeSlot) return;
          SFX.playClick();
          s.savedDecks[activeSlot] = s.deck.slice();
          s.activeDeckSlot = nextSlot;
          s.deck = _sanitizeDeckIds(s.savedDecks[nextSlot]);
          this.swapDeckSlotIdx = null;
          this._cascadeDeck = true;
          this.saveState();
          this.renderDecksView(container);
        });
      });

      // Tap deck slot body -> inspect card & equip gear!
      container.querySelectorAll('[data-dslot-view]').forEach(el => {
        el.addEventListener('click', () => {
          const idx = Number(el.dataset.dslotView);
          const c = CD.CARD_BY_ID[s.deck[idx]];
          if (!c) return;
          SFX.playClick();
          this.openInspectModal(c, deckCards);
        });
      });

      // Tap × on deck slot -> remove directly if >= 7 fighters (or Gear), else enter 1-tap Swap Mode!
      container.querySelectorAll('[data-dslot-remove]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = Number(btn.dataset.dslotRemove);
          if (this.swapDeckSlotIdx === idx) {
            SFX.playClick();
            this.swapDeckSlotIdx = null;
            this.renderDecksView(container);
            return;
          }
          const c = CD.CARD_BY_ID[s.deck[idx]];
          if (!c) return;
          const isItem = c.cardType === 'item';
          if (s.deck.length > 6 && (isItem || fighterCount > 6)) {
            SFX.playClick();
            this.swapDeckSlotIdx = null;
            s.deck.splice(idx, 1);
            this.saveState();
            this.renderDecksView(container);
          } else {
            // At 6-fighter minimum: enter effortless 1-tap Swap Mode instead of blocking!
            SFX.playClick();
            this.swapDeckSlotIdx = idx;
            this.renderDecksView(container);
          }
        });
      });

      // Populate Owned Card Pool
      const poolGrid = container.querySelector('#deckPoolGrid');
      const deckMatEl = container.querySelector('#deckVisualSlots');
      const turnDir = this._deckTurnDir;
      this._deckTurnDir = 0;

      if (poolSlice.length === 0) {
        poolGrid.innerHTML = '<div class="empty-binder-msg">No owned cards match this filter.</div>';
      } else {
        poolSlice.forEach((card, cardIdx) => {
          const isItem = card.cardType === 'item';
          const count = s.collection[card.id] || 0;
          const inDeckCount = s.deck.filter(id => id === card.id).length;
          const maxCopies = Math.min(2, count);
          const eqItem = !isItem ? this._getEquippedItem(card.id) : null;

          const wrapEl = CR.createCardElement(card, {
            variant: 'grid',
            count,
            flair: s.flair[card.id] || 0,
            inDeck: inDeckCount > 0,
            locked: false,
            tilt: true,
            equippedItem: eqItem,
            onInspect: () => {
              SFX.playClick();
              this.openInspectModal(card, poolList);
            },
            onClick: () => {
              const curItems = s.deck.filter(id => CD.CARD_BY_ID[id] && CD.CARD_BY_ID[id].cardType === 'item').length;
              const curFighters = s.deck.length - curItems;

              // Case 1: Active Swap Mode into a highlighted deck slot
              if (this.swapDeckSlotIdx !== null && s.deck[this.swapDeckSlotIdx]) {
                const targetIdx = this.swapDeckSlotIdx;
                const oldCard = CD.CARD_BY_ID[s.deck[targetIdx]];
                const oldIsItem = oldCard && oldCard.cardType === 'item';
                const copiesExcludingTarget = s.deck.filter((id, i) => i !== targetIdx && id === card.id).length;
                if (copiesExcludingTarget >= maxCopies) {
                  SFX.playClick();
                  showHintWarn(`Already using ${inDeckCount}/${maxCopies} owned copies of ${card.name}.`);
                  return;
                }
                if (!oldIsItem && isItem && curFighters <= 6) {
                  SFX.playClick();
                  showHintWarn('Pick a Fighter card to keep at least 6 Fighters in your deck.');
                  return;
                }
                if (isItem && oldIsItem === false && curItems >= 4) {
                  SFX.playClick();
                  showHintWarn('Max 4 Gear cards allowed per 10-card deck.');
                  return;
                }
                SFX.playClick();
                const slotTargetEl = slotEls[targetIdx] || deckMatEl;
                const clone = wrapEl.cloneNode(true);
                clone.style.transform = '';
                this._flyUICard(wrapEl, slotTargetEl, clone.outerHTML, { durationMs: 260, arcY: -32, endScale: 0.32 });
                s.deck[targetIdx] = card.id;
                this.swapDeckSlotIdx = null;
                this._justAddedDeckIdx = targetIdx;
                this.saveState();
                setTimeout(() => this.renderDecksView(container), 130);
                return;
              }

              // Case 2: Normal Add to open slot (or prompt Swap if 10/10 full)
              if (inDeckCount >= maxCopies) {
                if (inDeckCount > 0 && s.deck.length > 6 && (isItem || curFighters > 6)) {
                  SFX.playClick();
                  const remIdx = s.deck.lastIndexOf(card.id);
                  if (remIdx >= 0) s.deck.splice(remIdx, 1);
                  this.saveState();
                  this.renderDecksView(container);
                  return;
                }
                SFX.playClick();
                showHintWarn(`Max ${maxCopies}/${maxCopies} owned copies of ${card.name} in deck.`);
                return;
              }
              if (s.deck.length >= 10) {
                SFX.playClick();
                // Auto-highlight last compatible slot in Swap Mode so 1 more tap swaps!
                let autoSwapIdx = isItem
                  ? s.deck.findIndex(id => CD.CARD_BY_ID[id] && CD.CARD_BY_ID[id].cardType === 'item')
                  : ( s.deck.length - 1 );
                if (autoSwapIdx < 0) autoSwapIdx = curFighters > 6 ? s.deck.length - 1 : 0;
                this.swapDeckSlotIdx = autoSwapIdx;
                this.renderDecksView(container);
                return;
              }
              if (isItem && curItems >= 4) {
                SFX.playClick();
                showHintWarn('Max 4 Gear cards per deck — add Fighters for remaining slots.');
                return;
              }

              SFX.playClick();
              const targetSlotEl = slotEls[s.deck.length] || deckMatEl;
              const clone = wrapEl.cloneNode(true);
              clone.style.transform = '';
              this._flyUICard(wrapEl, targetSlotEl, clone.outerHTML, { durationMs: 260, arcY: -32, endScale: 0.32 });
              s.deck.push(card.id);
              this._justAddedDeckIdx = s.deck.length - 1;
              this.saveState();
              setTimeout(() => this.renderDecksView(container), 130);
            },
          });

          const actionBadge = document.createElement('span');
          actionBadge.className = `deck-pool-action-tag ${inDeckCount >= maxCopies ? 'is-maxed' : inDeckCount > 0 ? 'is-in' : 'is-add'}`;
          actionBadge.textContent = this.swapDeckSlotIdx !== null
            ? '⇄ Swap In'
            : inDeckCount >= maxCopies
              ? `In Deck (${inDeckCount}/${maxCopies})`
              : inDeckCount > 0
                ? `+ Copy (${inDeckCount}/${maxCopies})`
                : '+ Add to Deck';
          wrapEl.appendChild(actionBadge);

          if (turnDir !== 0) {
            wrapEl.classList.add(turnDir > 0 ? 'anim-binder-next' : 'anim-binder-prev');
            wrapEl.style.animationDelay = `${cardIdx * 16}ms`;
          }
          poolGrid.appendChild(wrapEl);
        });
      }

      const turnPoolPage = (dir) => {
        const next = this.deckPage + dir;
        if (next < 0 || next >= totalPages) return;
        SFX.playClick();
        this._deckTurnDir = dir;
        this.deckPage = next;
        this.renderDecksView(container);
      };
      container.querySelector('#deckPoolPrevBtn').addEventListener('click', () => turnPoolPage(-1));
      container.querySelector('#deckPoolNextBtn').addEventListener('click', () => turnPoolPage(1));
      this.bindSwipe(poolGrid, { onLeft: () => turnPoolPage(1), onRight: () => turnPoolPage(-1), ignoreSelector: '.card-inspect-btn' });

      container.querySelectorAll('[data-deck-scope]').forEach(b => {
        b.addEventListener('click', () => { SFX.playClick(); this.deckScope = b.dataset.deckScope; this.deckPage = 0; this._deckTurnDir = 1; this.renderDecksView(container); });
      });
      container.querySelectorAll('[data-deck-arch]').forEach(b => {
        b.addEventListener('click', () => { SFX.playClick(); this.deckArchetype = b.dataset.deckArch; this.deckPage = 0; this._deckTurnDir = 1; this.renderDecksView(container); });
      });

      container.querySelector('#autoBestBtn').addEventListener('click', () => {
        SFX.playRarityChime(3);
        const ownedFighters = CD.CARD_CATALOG
          .filter(c => (s.collection[c.id] || 0) > 0)
          .sort((a, b) => CD.computeCardPower(b, s.flair[b.id] || 0, this._getEquippedItem(b.id)) - CD.computeCardPower(a, s.flair[a.id] || 0, this._getEquippedItem(a.id)));
        const archFocus = this.deckArchetype !== 'all' ? this.deckArchetype : (() => {
          let bestArch = 'tempo', bestScore = -1;
          CE.ARCHETYPE_LIST.forEach(a => {
            const top = ownedFighters.filter(c => c.archetype === a.key).slice(0, 6);
            const sc = top.reduce((sum, c) => sum + CD.computeCardPower(c, s.flair[c.id] || 0, this._getEquippedItem(c.id)), 0);
            if (top.length >= 3 && sc > bestScore) { bestScore = sc; bestArch = a.key; }
          });
          return bestArch;
        })();
        const prioritized = [
          ...ownedFighters.filter(c => c.archetype === archFocus),
          ...ownedFighters.filter(c => c.archetype !== archFocus),
        ];
        const ownedItems = CD.ITEM_CATALOG
          .filter(it => (s.collection[it.id] || 0) > 0)
          .sort((a, b) => {
            const sa = (a.archetype === archFocus ? 30 : 0) + CD.computeCardPower(a);
            const sb = (b.archetype === archFocus ? 30 : 0) + CD.computeCardPower(b);
            return sb - sa;
          })
          .slice(0, 2);

        const nextDeck = [];
        const targetFighters = Math.max(6, 10 - ownedItems.length);
        for (const c of prioritized) {
          if (nextDeck.length >= targetFighters) break;
          nextDeck.push(c.id);
        }
        for (const c of prioritized) {
          if (nextDeck.length >= targetFighters) break;
          if ((s.collection[c.id] || 0) >= 2) nextDeck.push(c.id);
        }
        ownedItems.forEach(it => { if (nextDeck.length < 10) nextDeck.push(it.id); });
        if (nextDeck.length >= 6) {
          s.deck = nextDeck;
          this.swapDeckSlotIdx = null;
          this._cascadeDeck = true;
          this.saveState();
          this.renderDecksView(container);
        }
      });
    }

    // ---------- Swipeable Card Inspector Modal ----------
    _stepInspect(dir) {
      if (!this.inspectList.length) return;
      SFX.playClick();
      const n = this.inspectList.length;
      this.inspectIdx = (this.inspectIdx + dir + n) % n;
      this._inspectDir = dir;
      this._inspectFullArtMode = false;
      this.openInspectModal(this.inspectList[this.inspectIdx], this.inspectList);
    }

    openInspectModal(card, list = null) {
      const modal = document.getElementById('cardModal');
      const body = document.getElementById('cardModalBody');
      if (!modal || !body) return;

      if (this._inspectCardId !== card.id) {
        this._inspectFullArtMode = false;
        this._inspectCardId = card.id;
      }

      this.inspectList = list && list.length ? list : CD.ALL_CARDS;
      this.inspectIdx = Math.max(0, this.inspectList.findIndex(c => c.id === card.id));

      const s = this.state;
      s.equippedItems = s.equippedItems || {};
      const isItem = card.cardType === 'item';
      const count = s.collection[card.id] || 0;
      const flair = s.flair[card.id] || 0;
      const owned = count > 0;
      const rar = CD.RARITIES[card.rarityTier];
      const aff = CD.AFFINITIES[card.affinity];
      const arch = CE.ARCHETYPES[card.archetype] || CE.ARCHETYPES.tempo;
      const eqItem = !isItem ? this._getEquippedItem(card.id) : null;
      const stats = CD.getScaledStats(card, flair, eqItem);
      const cp = CD.computeCardPower(card, flair, eqItem);
      const baseCost = CE.getBaseCost(card);
      const canFlair = !isItem && owned && count >= 2 && flair < 3;
      const isFullArt = !isItem && Boolean(rar.fullArt);
      const fullArtUrl = Art.artUrlFor(card.artKey, isFullArt);

      let middleHtml = '';
      if (isItem) {
        const up = card.upgrade || {};
        const grantSlot = up.grantSlotId ? CE.KIT_SLOTS[up.grantSlotId] : null;
        const deckFighters = [...new Set(s.deck.filter(id => CD.CARD_BY_ID[id] && CD.CARD_BY_ID[id].cardType !== 'item'))]
          .map(id => CD.CARD_BY_ID[id])
          .filter(Boolean);
        const equippedOnFighters = Object.entries(s.equippedItems)
          .filter(([, itId]) => itId === card.id)
          .map(([fId]) => fId);

        const effectsRows = [];
        if (up.atk) effectsRows.push(`<div><span>Attack Boost</span><strong>+${up.atk} ATK</strong></div>`);
        if (up.hp) effectsRows.push(`<div><span>Max HP Boost</span><strong>+${up.hp} HP</strong></div>`);
        if (up.def) effectsRows.push(`<div><span>Defense Boost</span><strong>+${up.def} DEF</strong></div>`);
        if (up.spd) effectsRows.push(`<div><span>Speed Boost</span><strong>+${up.spd} SPD</strong></div>`);
        if (up.shield) effectsRows.push(`<div><span>Instant Shield</span><strong>+${up.shield} ⛨</strong></div>`);
        if (up.heal) effectsRows.push(`<div><span>Instant Heal</span><strong>+${up.heal} HP</strong></div>`);
        if (up.draw) effectsRows.push(`<div><span>Card Draw</span><strong>+${up.draw} Card</strong></div>`);

        const quickEquipHtml = owned && deckFighters.length ? `
          <div class="inspect-equip-section">
            <h4>Equip to Fighter</h4>
            <div class="equip-picker-row">
              ${deckFighters.map(f => {
                const isHere = s.equippedItems[f.id] === card.id;
                const fArch = CE.ARCHETYPES[f.archetype] || CE.ARCHETYPES.tempo;
                return `<button class="equip-chip-btn ${isHere ? 'is-equipped' : ''}" data-quick-fighter="${f.id}" type="button" title="${isHere ? 'Click to unequip' : `Attach ${card.name} to ${f.name}`}">
                  <span>${fArch.icon}</span>
                  <strong>${f.name}</strong>
                  <small>${isHere ? '✓ ON' : 'EQUIP'}</small>
                </button>`;
              }).join('')}
            </div>
          </div>
        ` : '';

        middleHtml = `
          <div class="inspect-stat-grid">${effectsRows.join('')}<div><span>Upgrade Value</span><strong>+${cp} CP</strong></div></div>
          ${grantSlot ? `
            <div class="inspect-section">
              <h4>Grants Move (+8 ATK / +12 HP if full)</h4>
              <div class="inspect-ability-card tone-${grantSlot.tone}">
                <div class="ability-head">
                  <span class="ability-trigger">+⚡${grantSlot.cost || 1} · ${grantSlot.targetType === 'ally' ? 'ALLY' : 'ENEMY'}</span>
                  <strong>${grantSlot.icon} ${grantSlot.name}</strong>
                </div>
                <p>${grantSlot.full}</p>
              </div>
            </div>
          ` : ''}
          ${quickEquipHtml}
        `;
      } else {
        const kitIds = (card.kit || ['atk_strike', 'play_war_cry']).slice();
        if (eqItem && eqItem.upgrade && eqItem.upgrade.grantSlotId && kitIds.length < 4 && !kitIds.includes(eqItem.upgrade.grantSlotId)) {
          kitIds.push(eqItem.upgrade.grantSlotId);
        }
        const slotCardsHtml = [0, 1, 2, 3].map(slotIdx => {
          const slId = kitIds[slotIdx];
          const sl = slId ? CE.KIT_SLOTS[slId] : null;
          if (!sl) {
            return `<div class="inspect-ability-card is-empty-kit-slot">
              <div class="ability-head">
                <span class="ability-trigger">MOVE ${slotIdx + 1}</span>
                <strong>Empty Move Slot</strong>
              </div>
              <p>Unlocks via rarity or gear.</p>
            </div>`;
          }
          const fromGear = eqItem && eqItem.upgrade && eqItem.upgrade.grantSlotId === slId && !(card.kit || []).includes(slId);
          const tgt = sl.targetType === 'ally' ? 'ALLY' : 'ENEMY';
          return `<div class="inspect-ability-card tone-${sl.tone} ${fromGear ? 'is-gear-slot' : ''}">
            <div class="ability-head">
              <span class="ability-trigger">${fromGear ? `⚙ GEAR · ⚡${sl.cost || 1}` : `⚡${sl.cost || 1} · ${tgt}`}</span>
              <strong>${sl.icon} ${sl.name}</strong>
            </div>
            <p>${sl.full}</p>
          </div>`;
        }).join('');

        const ownedItems = CD.ITEM_CATALOG.filter(it => (s.collection[it.id] || 0) > 0);
        const equipWorkshopHtml = owned ? `
          <div class="inspect-equip-section">
            <div class="equip-sec-head">
              <h4>⚙ Gear</h4>
              <span class="equip-hint">${eqItem ? `${eqItem.icon} Equipped · tap active gear to remove` : 'Tap an item to equip'}</span>
            </div>
            <div class="equip-picker-row">
              ${ownedItems.map(it => {
                const isThis = eqItem && eqItem.id === it.id;
                const holderEntry = Object.entries(s.equippedItems).find(([fId, itId]) => itId === it.id && fId !== card.id);
                const holderCard = holderEntry && (s.collection[it.id] || 0) < 2 ? CD.CARD_BY_ID[holderEntry[0]] : null;
                return `<button class="equip-chip-btn ${isThis ? 'is-equipped' : ''}" data-equip-item="${it.id}" type="button" title="${it.name}: ${it.shortEffect}${holderCard ? ` (moves from ${holderCard.name})` : ''}">
                  <span>${it.icon}</span>
                  <strong>${it.name.replace(' EX', '').replace(' ★', '')}</strong>
                  <small>${isThis ? '✓ ON' : it.shortEffect.split(' · ')[0]}</small>
                </button>`;
              }).join('')}
            </div>
          </div>
        ` : '';

        middleHtml = `
          <div class="inspect-stat-grid">
            <div><span>Power</span><strong>${cp} CP</strong></div>
            <div><span>Health</span><strong>${stats.hp} HP</strong></div>
            <div><span>Attack</span><strong>${stats.atk}</strong></div>
            <div><span>Defense</span><strong>${stats.def}</strong></div>
            <div><span>Speed</span><strong>${stats.spd}</strong></div>
          </div>
          <div class="inspect-section">
            <h4>Moves (${kitIds.length}/4 · Drag onto Target)</h4>
            <div class="inspect-kit-grid">${slotCardsHtml}</div>
          </div>
          ${equipWorkshopHtml}
        `;
      }

      body.innerHTML = `
        <div class="inspect-layout" id="inspectSwipeRoot">
          <div class="inspect-card-stage" id="inspectCardStage">
            <div class="inspect-visual-host" id="inspectVisualHost"></div>
            <div class="inspect-art-toggle-row">
              <span class="inspect-art-hint" id="inspectArtHint">${this._inspectFullArtMode ? 'Tap art to show card' : 'Tap art to zoom'}</span>
            </div>
          </div>
          <div class="inspect-details">
            <div class="inspect-badges">
              <span class="rarity-pill" style="color:${rar.color}">${rar.symbol} ${rar.label}</span>
              <span class="aff-pill" style="background:${arch.soft}; color:${arch.color}">${isItem ? '⚙' : arch.icon} ${isItem ? 'Gear Upgrade' : arch.label}</span>
              <span class="aff-pill" style="background:${aff.soft}; color:${aff.color}">${Art.renderAffinityIconSVG(card.affinity, 13)} ${aff.label}</span>
              <span class="cost-badge-inline" title="Play Energy Cost">⚡${baseCost}</span>
              <span class="set-pill">${card.setNum}</span>
            </div>
            <h2 class="inspect-title">${isItem ? `${card.icon || '⚙'} ` : ''}${card.name}</h2>
            <p class="inspect-flavor">“${card.flavor}”</p>
            ${middleHtml}
            <div class="inspect-actions">
              <span class="owned-note">${owned ? `Owned ×${count}${isItem ? '' : ` · ${'✦'.repeat(flair)}${'✧'.repeat(3 - flair)}`}` : `${rar.craftCost} pts to craft`}</span>
              <div class="inspect-btn-row">
                <button class="pager-btn" id="inspPrevBtn" type="button" aria-label="Previous card">‹</button>
                ${canFlair ? `<button class="btn btn-gold btn-sm" id="ascendFlairBtn">Flair +4%</button>` : ''}
                ${!owned ? `<button class="btn btn-primary btn-sm" id="craftThisBtn" ${s.packPoints < rar.craftCost ? 'disabled' : ''}>Craft (${rar.craftCost} pts)</button>` : ''}
                <button class="pager-btn" id="inspNextBtn" type="button" aria-label="Next card">›</button>
              </div>
            </div>
          </div>
        </div>
      `;

      const visualHost = body.querySelector('#inspectVisualHost');
      const artHintEl = body.querySelector('#inspectArtHint');
      const fallbackArtUrl = Art.artUrlFor('c_002', false);
      const inspDir = this._inspectDir;
      const celebrate = this._inspectCelebrate;
      this._inspectDir = 0;
      this._inspectCelebrate = false;

      const renderVisual = (animateEnter = false) => {
        if (!visualHost) return;
        visualHost.innerHTML = '';
        if (artHintEl) {
          artHintEl.textContent = this._inspectFullArtMode ? 'Tap art to show card' : 'Tap art to zoom';
        }
        if (this._inspectFullArtMode) {
          const frame = document.createElement('div');
          frame.className = `raw-full-art-frame ${isFullArt ? 'is-portrait' : 'is-landscape'}`;
          frame.title = 'Click to return to card frame';
          frame.innerHTML = `
            <img class="raw-full-art-img" src="${fullArtUrl}" data-art-src="${fullArtUrl}" alt="${card.name}" loading="eager" onerror="window.__paArtErr && window.__paArtErr(this)" />
            <div class="raw-art-caption">
              <strong>${card.name}</strong>
              <span>${rar.symbol} ${rar.label}</span>
            </div>
          `;
          frame.addEventListener('click', (e) => {
            e.stopPropagation();
            SFX.playClick();
            this._inspectFullArtMode = false;
            renderVisual(false);
          });
          visualHost.appendChild(frame);
        } else {
          const inspCardEl = CR.createCardElement(card, { variant: 'inspect', flair, locked: !owned, tilt: true, equippedItem: eqItem });
          if (animateEnter && celebrate) {
            inspCardEl.classList.add('anim-card-ascend');
          } else if (animateEnter && inspDir !== 0) {
            inspCardEl.classList.add(inspDir > 0 ? 'anim-inspect-next' : 'anim-inspect-prev');
          }
          const artTapTarget = inspCardEl.querySelector('.card-art-window, .card-full-art-spacer');
          if (artTapTarget) {
            artTapTarget.title = 'View full art';
            artTapTarget.addEventListener('click', (e) => {
              e.stopPropagation();
              SFX.playClick();
              this._inspectFullArtMode = true;
              renderVisual(false);
            });
          }
          visualHost.appendChild(inspCardEl);
        }
      };

      renderVisual(true);

      body.querySelector('#inspPrevBtn').addEventListener('click', () => this._stepInspect(-1));
      body.querySelector('#inspNextBtn').addEventListener('click', () => this._stepInspect(1));
      this.bindSwipe(body.querySelector('#inspectSwipeRoot'), {
        onLeft: () => this._stepInspect(1),
        onRight: () => this._stepInspect(-1),
        ignoreSelector: '.equip-picker-row, .raw-full-art-frame, button',
      });

      body.querySelectorAll('[data-equip-item]').forEach(btn => {
        btn.addEventListener('click', () => {
          const itemId = btn.dataset.equipItem;
          if (s.equippedItems[card.id] === itemId) {
            delete s.equippedItems[card.id];
            SFX.playClick();
          } else {
            // If player only owns 1 copy, move it off previous wearer cleanly
            if ((s.collection[itemId] || 0) < 2) {
              Object.keys(s.equippedItems).forEach(fId => {
                if (s.equippedItems[fId] === itemId) delete s.equippedItems[fId];
              });
            }
            s.equippedItems[card.id] = itemId;
            SFX.playRarityChime(4);
            this._inspectCelebrate = true;
          }
          this.saveState();
          this.openInspectModal(card, this.inspectList);
          this.renderCurrentTab();
        });
      });

      body.querySelectorAll('[data-quick-fighter]').forEach(btn => {
        btn.addEventListener('click', () => {
          const fId = btn.dataset.quickFighter;
          if (s.equippedItems[fId] === card.id) {
            delete s.equippedItems[fId];
            SFX.playClick();
          } else {
            if ((s.collection[card.id] || 0) < 2) {
              Object.keys(s.equippedItems).forEach(k => {
                if (s.equippedItems[k] === card.id) delete s.equippedItems[k];
              });
            }
            s.equippedItems[fId] = card.id;
            SFX.playRarityChime(4);
            this._inspectCelebrate = true;
          }
          this.saveState();
          this.openInspectModal(card, this.inspectList);
          this.renderCurrentTab();
        });
      });

      const flairBtn = body.querySelector('#ascendFlairBtn');
      if (flairBtn) {
        flairBtn.addEventListener('click', () => {
          if ((s.collection[card.id] || 0) < 2) return;
          const isFighter = card.cardType !== 'item';
          const copiesInDeck = s.deck.filter(id => id === card.id).length;
          const curFighterCount = s.deck.filter(id => CD.CARD_BY_ID[id] && CD.CARD_BY_ID[id].cardType !== 'item').length;
          if (copiesInDeck >= 2 && isFighter && curFighterCount <= 6) {
            const replacement = CD.CARD_CATALOG.find(c =>
              c.id !== card.id && (s.collection[c.id] || 0) > s.deck.filter(id => id === c.id).length
            );
            if (!replacement) return;
            const rIdx = s.deck.lastIndexOf(card.id);
            if (rIdx >= 0) s.deck[rIdx] = replacement.id;
          }
          s.collection[card.id] -= 1;
          while (s.deck.filter(id => id === card.id).length > s.collection[card.id]) {
            const exIdx = s.deck.lastIndexOf(card.id);
            if (exIdx < 0) break;
            s.deck.splice(exIdx, 1);
          }
          s.flair[card.id] = (s.flair[card.id] || 0) + 1;
          this.saveState();
          SFX.playRarityChime(5);
          this._inspectCelebrate = true;
          this.openInspectModal(card, this.inspectList);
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
          this._inspectCelebrate = true;
          this.openInspectModal(card, this.inspectList);
          this.renderCurrentTab();
        });
      }

      modal.hidden = false;
    }

    // ---------- Unified Studio Info Drawer (? Button: How to Play, Rates, Craft, Reset) ----------
    openStudioDrawer(view = 'howto') {
      const modal = document.getElementById('studioModal');
      const body = document.getElementById('studioModalBody');
      if (!modal || !body) return;
      const s = this.state;

      const howtoHtml = `
        <div class="howto-list">
          <div class="howto-item">
            <span class="howto-num">1</span>
            <div><strong>Drag Cards onto Lanes (⚡)</strong><p>Each turn rolls a Fate d6 for <b>4⚡</b> (5⚡ on 5–6). Click &amp; drag Fighters onto empty S1–S3 slots (⚡1–⚡2), or drag ⚙ Gear onto living Allies (⚡1–⚡2).</p></div>
          </div>
          <div class="howto-item">
            <span class="howto-num">2</span>
            <div><strong>Open Card → Drag Ability onto Target (⚡)</strong><p>Click any Ally on board to open its Moves. Every Move costs <b>⚡1–⚡2</b>: click &amp; drag a Move onto its Enemy or Ally target!</p></div>
          </div>
          <div class="howto-item">
            <span class="howto-num">3</span>
            <div><strong>End Turn → First to 3★ Wins</strong><p>When out of ⚡, hit <b>End Turn →</b> (or toggle <b>🤖 Auto</b> after battle start to let AI play). First side to 3 KO Stars wins!</p></div>
          </div>
        </div>
        <div class="howto-quick-key">
          <div><strong>2d6 Attacks</strong><span>2: ×0.5 · 3–5: ×0.8 · 6–8: ×1.0 · 9–10: ×1.25 · 11–12: ×1.5 CRIT</span></div>
          <div><strong>Statuses</strong><span>⛨ Shield blocks hits · ☠ Poison 3×/turn (pierces ⛨) · 🔥 Burn 3×/end · 🔻 Vuln +40% DMG</span></div>
        </div>
        <div class="howto-actions">
          <button class="btn btn-primary" id="replayTutorialBtn" type="button">▶ Replay Battle Tutorial</button>
        </div>
      `;

      const rangeMap = { 1: 'Slots 1–3', 2: '01–40 (40%)', 3: '41–68 (28%)', 4: '69–86 (18%)', 5: '87–96 (10%)', 6: '97–100 (4%)' };
      const ratesHtml = `
        <p class="odds-note">Slot 5: <strong>d100</strong> (99–100 God Pack) · Slot 4: <strong>d6</strong> (5–6 Gear). Pity: EX <strong>${s.pityEx}/5</strong> · ★/👑 <strong>${s.pityStar}/10</strong>.</p>
        <table class="odds-table">
          <thead><tr><th>Rarity</th><th>Scale</th><th>d100 Roll</th><th>Dust</th></tr></thead>
          <tbody>${[6,5,4,3,2,1].map(t => {
            const r = CD.RARITIES[t];
            return `<tr><td style="color:${r.color};font-weight:700">${r.symbol} ${r.label}</td><td>×${r.mult.toFixed(2)}</td><td>${rangeMap[t]}</td><td>${r.dustValue}</td></tr>`;
          }).join('')}</tbody>
        </table>
      `;

      const craftHtml = `
        <p class="odds-note"><strong>${s.packPoints} Pack Points</strong> (+15/pack)</p>
        <div class="craft-list">${CD.ALL_CARDS.slice().sort((a,b) => (b.cardType === 'item' ? 1 : 0) - (a.cardType === 'item' ? 1 : 0) || b.rarityTier - a.rarityTier).map(c => {
          const rar = CD.RARITIES[c.rarityTier];
          const owned = (s.collection[c.id] || 0) > 0;
          const canBuy = s.packPoints >= rar.craftCost;
          return `<div class="craft-row">
            <div class="craft-info">
              <span class="rarity-pill" style="color:${rar.color}">${rar.symbol}</span>
              <strong>${c.cardType === 'item' ? `${c.icon || '⚙'} ` : ''}${c.name}</strong>
              <span class="craft-sub">${c.setNum}${owned ? ' · Owned' : ''}</span>
            </div>
            <button class="btn btn-sm ${canBuy ? 'btn-gold' : 'btn-ghost'}" data-craft-id="${c.id}" ${!canBuy ? 'disabled' : ''}>${rar.craftCost} pts</button>
          </div>`;
        }).join('')}</div>
      `;

      const paneHtml = view === 'rates' ? ratesHtml : view === 'craft' ? craftHtml : howtoHtml;

      body.innerHTML = `
        <div class="drawer-tabs">
          <button class="seg-btn ${view === 'howto' ? 'is-active' : ''}" data-dtab="howto" type="button">How to Play</button>
          <button class="seg-btn ${view === 'rates' ? 'is-active' : ''}" data-dtab="rates" type="button">Odds</button>
          <button class="seg-btn ${view === 'craft' ? 'is-active' : ''}" data-dtab="craft" type="button">Craft (${s.packPoints})</button>
        </div>
        <div class="drawer-body">${paneHtml}</div>
        <div class="drawer-foot">
          <span class="mono">Pocket Arena · 168 Cards · PWA</span>
          <button class="btn-link" id="resetSaveBtn" type="button">Reset Save</button>
        </div>
      `;

      body.querySelectorAll('[data-dtab]').forEach(b => {
        b.addEventListener('click', () => {
          SFX.playClick();
          this.openStudioDrawer(b.dataset.dtab);
        });
      });

      const replayBtn = body.querySelector('#replayTutorialBtn');
      if (replayBtn) {
        replayBtn.addEventListener('click', () => {
          SFX.playClick();
          modal.hidden = true;
          s.tutorialSeen = false;
          this.saveState();
          this.battle.mode = 'campaign';
          this.battle.selectedStageId = CD.CAMPAIGN_STAGES[0].id;
          this.switchTab('battle');
          this.battle.startBattle();
        });
      }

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
          this.openStudioDrawer('craft');
          this.renderCurrentTab();
        });
      });

      body.querySelector('#resetSaveBtn').addEventListener('click', () => {
        if (confirm('Reset your collection, deck, and progress?')) {
          this.state = defaultState();
          this.saveState();
          this.gacha.stage = 'carousel';
          modal.hidden = true;
          this.updateHeaderHUD();
          this.renderCurrentTab();
        }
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
