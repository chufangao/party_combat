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

  function defaultState() {
    const col = {};
    CD.STARTER_DECK_IDS.forEach(id => { col[id] = 1; });
    return {
      collection: col,
      flair: {},
      deck: CD.STARTER_DECK_IDS.slice(),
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
      this.binderScope = 'all';
      this.binderRarity = 'all';
      this.binderArchetype = 'all';
      this.binderPage = 0;
      this.inspectList = [];
      this.inspectIdx = 0;
      this._justAddedDeckIdx = -1;
      this._cascadeDeck = false;
      this._binderTurnDir = 0;
      this._inspectDir = 0;
      this._inspectCelebrate = false;
    }

    loadState() {
      try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (!raw) return defaultState();
        const st = { ...defaultState(), ...JSON.parse(raw) };
        st.collection = st.collection || {};
        // Seamlessly migrate legacy 3-card saves into a ready 10-card starter combo deck
        if (!Array.isArray(st.deck) || st.deck.length < 6) {
          CD.STARTER_DECK_IDS.forEach(id => {
            if (!st.collection[id]) st.collection[id] = 1;
          });
          st.deck = CD.STARTER_DECK_IDS.slice();
        }
        return st;
      } catch {
        return defaultState();
      }
    }

    saveState() {
      try {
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
          this.openStudioDrawer('rates');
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

      this.updateHeaderHUD();
      this.renderCurrentTab();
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
      if (this.activeTab === 'packs' && this.gacha.stage === 'carousel') this.renderCurrentTab();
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
    }

    // ---------- Unified Cards Screen: Party Strip + Swipeable 156-Card Binder ----------
    _filteredCards() {
      const s = this.state;
      return CD.CARD_CATALOG.filter(c => {
        if (this.binderScope === 'owned' && !(s.collection[c.id] > 0)) return false;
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

    renderCardsView(container) {
      const s = this.state;
      const ownedUnique = CD.CARD_CATALOG.filter(c => (s.collection[c.id] || 0) > 0).length;
      const deckCards = s.deck.map(id => CD.CARD_BY_ID[id]).filter(Boolean);
      const totalCP = deckCards.reduce((sum, c) => sum + CD.computeCardPower(c, s.flair[c.id] || 0), 0);

      // Compute archetype synergy breakdown (hot at 4+!)
      const archCounts = {};
      deckCards.forEach(c => { archCounts[c.archetype] = (archCounts[c.archetype] || 0) + 1; });
      const synergyHtml = Object.entries(archCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([k, n]) => {
          const a = CE.ARCHETYPES[k] || CE.ARCHETYPES.tempo;
          return `<span class="syn-chip ${n >= 4 ? 'is-hot' : ''}" style="background:${a.soft}; color:${a.color}" title="${a.label}: ${a.pitch}">${a.icon} ${a.shortLabel} ${n}</span>`;
        }).join('');

      const list = this._filteredCards();
      const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
      this.binderPage = Math.max(0, Math.min(totalPages - 1, this.binderPage));
      const slice = list.slice(this.binderPage * PAGE_SIZE, (this.binderPage + 1) * PAGE_SIZE);

      const rarChips = [
        { k: 'all', l: 'All' }, { k: '1', l: '◊' }, { k: '2', l: '◊◊' },
        { k: '3', l: '◊◊◊' }, { k: '4', l: 'EX' }, { k: '5', l: '★' }, { k: '6', l: '👑' },
      ].map(r => `<button class="chip-btn ${this.binderRarity === r.k ? 'is-active' : ''}" data-rar="${r.k}" type="button">${r.l}</button>`).join('');

      const archChips = [
        { k: 'all', l: 'All Decks' },
        ...CE.ARCHETYPE_LIST.map(a => ({ k: a.key, l: `${a.icon} ${a.shortLabel}` })),
      ].map(a => `<button class="chip-btn arch-chip ${this.binderArchetype === a.k ? 'is-active' : ''}" data-arch="${a.k}" type="button">${a.l}</button>`).join('');

      container.innerHTML = `
        <section class="cards-unified-view">
          <div class="deck-builder-strip">
            <div class="deck-strip-head">
              <div class="party-meta">
                <span class="pm-label">DECK ${s.deck.length}/10</span>
                <strong>${totalCP} CP</strong>
              </div>
              <div class="syn-row">${synergyHtml}</div>
              <div class="party-bar-right">
                <span class="binder-mini-count">${ownedUnique}/${CD.CARD_CATALOG.length}</span>
                <button class="btn btn-gold btn-sm" id="autoBestBtn" type="button">Auto-Build 10</button>
              </div>
            </div>
            <div class="deck-strip-thumbs" id="deckThumbs"></div>
          </div>

          <div class="binder-bar">
            <div class="segmented seg-sm">
              <button class="seg-btn ${this.binderScope === 'all' ? 'is-active' : ''}" data-scope="all" type="button">All ${CD.CARD_CATALOG.length}</button>
              <button class="seg-btn ${this.binderScope === 'owned' ? 'is-active' : ''}" data-scope="owned" type="button">Owned (${ownedUnique})</button>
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
          <p class="binder-swipe-tip">Tap owned card to add/remove (max 10, up to 2× dupes) · Build <strong>4+ same archetype</strong> for hype combos · Tap <strong>i</strong> for all 4 slots</p>
        </section>
      `;

      const justAdded = this._justAddedDeckIdx;
      const cascade = this._cascadeDeck;
      this._justAddedDeckIdx = -1;
      this._cascadeDeck = false;
      if (justAdded >= 0 || cascade) {
        const meta = container.querySelector('.party-meta');
        if (meta) meta.classList.add('anim-chip-pop');
      }

      const thumbs = container.querySelector('#deckThumbs');
      deckCards.forEach((card, i) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'deck-thumb-pill';
        if (cascade) {
          chip.classList.add('anim-pill-land');
          chip.style.animationDelay = `${i * 28}ms`;
        } else if (i === justAdded) {
          chip.classList.add('anim-pill-land');
        }
        const arch = CE.ARCHETYPES[card.archetype] || CE.ARCHETYPES.tempo;
        chip.style.borderColor = arch.color;
        chip.title = `Remove ${card.name} (${arch.label}) from deck`;
        chip.innerHTML = `<span class="dt-cost">⚡${CE.getBaseCost(card.rarityTier)}</span><span class="dt-arch">${arch.icon}</span><span class="dt-name">${card.name}</span><span class="dt-x">×</span>`;
        chip.addEventListener('click', () => {
          if (s.deck.length <= 6 || chip.dataset.removing) return;
          chip.dataset.removing = '1';
          SFX.playClick();
          chip.classList.add('anim-pill-remove');
          setTimeout(() => {
            s.deck.splice(i, 1);
            this.saveState();
            this.renderCardsView(container);
          }, 140);
        });
        thumbs.appendChild(chip);
      });

      const grid = container.querySelector('#unifiedCardGrid');
      const turnDir = this._binderTurnDir;
      this._binderTurnDir = 0;

      if (slice.length === 0) {
        grid.innerHTML = '<div class="empty-binder-msg">No cards match this filter yet — open packs!</div>';
      } else {
        slice.forEach((card, cardIdx) => {
          const count = s.collection[card.id] || 0;
          const owned = count > 0;
          const inDeckCount = s.deck.filter(id => id === card.id).length;
          const wrapEl = CR.createCardElement(card, {
            variant: 'grid',
            count: owned ? count : null,
            flair: s.flair[card.id] || 0,
            inDeck: inDeckCount > 0,
            locked: !owned,
            tilt: owned,
            onClick: () => {
              SFX.playClick();
              if (!owned) {
                this.openInspectModal(card, list);
                return;
              }
              const maxCopies = Math.min(2, count);
              if (inDeckCount < maxCopies && s.deck.length < 10) {
                const clone = wrapEl.cloneNode(true);
                clone.style.transform = '';
                this._flyUICard(wrapEl, thumbs, clone.outerHTML, { durationMs: 280, arcY: -34, endScale: 0.26 });
                s.deck.push(card.id);
                this._justAddedDeckIdx = s.deck.length - 1;
                this.saveState();
                setTimeout(() => this.renderCardsView(container), 130);
              } else if (inDeckCount > 0 && s.deck.length > 6) {
                const idx = s.deck.indexOf(card.id);
                if (idx >= 0) s.deck.splice(idx, 1);
                this.saveState();
                this.renderCardsView(container);
              }
            },
            onInspect: () => {
              SFX.playClick();
              this.openInspectModal(card, list);
            },
          });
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
      this.bindSwipe(grid, { onLeft: () => turnPage(1), onRight: () => turnPage(-1), ignoreSelector: '.card-inspect-btn' });

      container.querySelectorAll('[data-scope]').forEach(b => {
        b.addEventListener('click', () => { SFX.playClick(); this.binderScope = b.dataset.scope; this.binderPage = 0; this._binderTurnDir = 1; this.renderCardsView(container); });
      });
      container.querySelectorAll('[data-rar]').forEach(b => {
        b.addEventListener('click', () => { SFX.playClick(); this.binderRarity = b.dataset.rar; this.binderPage = 0; this._binderTurnDir = 1; this.renderCardsView(container); });
      });
      container.querySelectorAll('[data-arch]').forEach(b => {
        b.addEventListener('click', () => { SFX.playClick(); this.binderArchetype = b.dataset.arch; this.binderPage = 0; this._binderTurnDir = 1; this.renderCardsView(container); });
      });
      container.querySelector('#autoBestBtn').addEventListener('click', () => {
        SFX.playRarityChime(3);
        const owned = CD.CARD_CATALOG
          .filter(c => (s.collection[c.id] || 0) > 0)
          .sort((a, b) => CD.computeCardPower(b, s.flair[b.id] || 0) - CD.computeCardPower(a, s.flair[a.id] || 0));
        // Score each archetype by top 6 owned cards so Auto-Build builds a coherent combo engine!
        const archFocus = this.binderArchetype !== 'all' ? this.binderArchetype : (() => {
          let bestArch = 'tempo', bestScore = -1;
          CE.ARCHETYPE_LIST.forEach(a => {
            const top = owned.filter(c => c.archetype === a.key).slice(0, 6);
            const sc = top.reduce((sum, c) => sum + CD.computeCardPower(c, s.flair[c.id] || 0), 0);
            if (top.length >= 3 && sc > bestScore) { bestScore = sc; bestArch = a.key; }
          });
          return bestArch;
        })();
        const prioritized = [
          ...owned.filter(c => c.archetype === archFocus),
          ...owned.filter(c => c.archetype !== archFocus),
        ];
        const nextDeck = [];
        for (const c of prioritized) {
          if (nextDeck.length >= 10) break;
          nextDeck.push(c.id);
        }
        for (const c of prioritized) {
          if (nextDeck.length >= 10) break;
          if ((s.collection[c.id] || 0) >= 2) nextDeck.push(c.id);
        }
        if (nextDeck.length >= 6) {
          s.deck = nextDeck;
          this._cascadeDeck = true;
          this.saveState();
          this.renderCardsView(container);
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
      this.openInspectModal(this.inspectList[this.inspectIdx], this.inspectList);
    }

    openInspectModal(card, list = null) {
      const modal = document.getElementById('cardModal');
      const body = document.getElementById('cardModalBody');
      if (!modal || !body) return;

      this.inspectList = list && list.length ? list : CD.CARD_CATALOG;
      this.inspectIdx = Math.max(0, this.inspectList.findIndex(c => c.id === card.id));

      const s = this.state;
      const count = s.collection[card.id] || 0;
      const flair = s.flair[card.id] || 0;
      const owned = count > 0;
      const rar = CD.RARITIES[card.rarityTier];
      const aff = CD.AFFINITIES[card.affinity];
      const arch = CE.ARCHETYPES[card.archetype] || CE.ARCHETYPES.tempo;
      const stats = CD.getScaledStats(card, flair);
      const cp = CD.computeCardPower(card, flair);
      const kitIds = card.kit || ['atk_strike', 'play_war_cry'];
      const baseCost = CE.getBaseCost(card.rarityTier);
      const canFlair = owned && count >= 2 && flair < 3;

      const slotCardsHtml = [0, 1, 2, 3].map(slotIdx => {
        const slId = kitIds[slotIdx];
        const sl = slId ? CE.KIT_SLOTS[slId] : null;
        if (!sl) {
          const req = slotIdx === 2 ? 'Uncommon (◊◊)+' : 'Double Rare (EX)+';
          return `<div class="inspect-ability-card is-empty-kit-slot">
            <div class="ability-head">
              <span class="ability-trigger">SLOT ${slotIdx + 1}</span>
              <strong>Empty Slot</strong>
            </div>
            <p>Unlocked on ${req} cards.</p>
          </div>`;
        }
        return `<div class="inspect-ability-card tone-${sl.tone}">
          <div class="ability-head">
            <span class="ability-trigger">SLOT ${slotIdx + 1} · ${sl.kind}</span>
            <strong>${sl.icon} ${sl.name}</strong>
          </div>
          <p>${sl.full}</p>
        </div>`;
      }).join('');

      body.innerHTML = `
        <div class="inspect-layout" id="inspectSwipeRoot">
          <div class="inspect-card-stage" id="inspectCardStage"></div>
          <div class="inspect-details">
            <div class="inspect-badges">
              <span class="rarity-pill" style="color:${rar.color}">${rar.symbol} ${rar.label}</span>
              <span class="aff-pill" style="background:${arch.soft}; color:${arch.color}">${arch.icon} ${arch.label}</span>
              <span class="aff-pill" style="background:${aff.soft}; color:${aff.color}">${Art.renderAffinityIconSVG(card.affinity, 13)} ${aff.label}</span>
              <span class="cost-badge-inline" title="Base Energy Cost (Match Affinity: −1E)">⚡${baseCost}E</span>
              <span class="set-pill">${card.setNum}</span>
            </div>
            <h2 class="inspect-title">${card.name}</h2>
            <p class="inspect-flavor">“${card.flavor}”</p>

            <div class="inspect-stat-grid">
              <div><span>Power</span><strong>${cp} CP</strong></div>
              <div><span>Health</span><strong>${stats.hp} HP</strong></div>
              <div><span>Attack</span><strong>${stats.atk}</strong></div>
              <div><span>Defense</span><strong>${stats.def}</strong></div>
              <div><span>Speed</span><strong>${stats.spd}</strong></div>
            </div>

            <div class="inspect-section">
              <h4>4-Slot Kit (${kitIds.length}/4 Filled) · ${arch.pitch}</h4>
              <div class="inspect-kit-grid">${slotCardsHtml}</div>
            </div>

            <div class="inspect-actions">
              <span class="owned-note">${owned ? `Owned ×${count} · Flair ${'✦'.repeat(flair)}${'✧'.repeat(3 - flair)}` : `Uncollected · ${rar.craftCost} pts to craft`}</span>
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

      const inspCardEl = CR.createCardElement(card, { variant: 'inspect', flair, locked: !owned, tilt: true });
      const inspDir = this._inspectDir;
      const celebrate = this._inspectCelebrate;
      this._inspectDir = 0;
      this._inspectCelebrate = false;
      if (celebrate) {
        inspCardEl.classList.add('anim-card-ascend');
      } else if (inspDir !== 0) {
        inspCardEl.classList.add(inspDir > 0 ? 'anim-inspect-next' : 'anim-inspect-prev');
      }
      body.querySelector('#inspectCardStage').appendChild(inspCardEl);

      body.querySelector('#inspPrevBtn').addEventListener('click', () => this._stepInspect(-1));
      body.querySelector('#inspNextBtn').addEventListener('click', () => this._stepInspect(1));
      this.bindSwipe(body.querySelector('#inspectSwipeRoot'), {
        onLeft: () => this._stepInspect(1),
        onRight: () => this._stepInspect(-1),
      });

      const flairBtn = body.querySelector('#ascendFlairBtn');
      if (flairBtn) {
        flairBtn.addEventListener('click', () => {
          s.collection[card.id] -= 1;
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

    // ---------- Unified Studio Info Drawer (? Button: Rates, Craft, Reset) ----------
    openStudioDrawer(view = 'rates') {
      const modal = document.getElementById('studioModal');
      const body = document.getElementById('studioModalBody');
      if (!modal || !body) return;
      const s = this.state;

      const rangeMap = { 1: 'Slots 1–3', 2: '01–40 (40%)', 3: '41–68 (28%)', 4: '69–86 (18%)', 5: '87–96 (10%)', 6: '97–100 (4%)' };
      const ratesHtml = `
        <p class="odds-note">Every pack rolls <strong>d100</strong> for Slot 5 (<strong>99–100 = 2% God Pack</strong>). EX guarantee every 5 packs, ★/👑 every 10. Current pity: EX <strong>${s.pityEx}/5</strong>, ★/👑 <strong>${s.pityStar}/10</strong>.</p>
        <table class="odds-table">
          <thead><tr><th>Rarity</th><th>Scale</th><th>d100 Roll</th><th>Dust</th></tr></thead>
          <tbody>${[6,5,4,3,2,1].map(t => {
            const r = CD.RARITIES[t];
            return `<tr><td style="color:${r.color};font-weight:700">${r.symbol} ${r.label}</td><td>×${r.mult.toFixed(2)}</td><td>${rangeMap[t]}</td><td>${r.dustValue}</td></tr>`;
          }).join('')}</tbody>
        </table>
      `;

      const craftHtml = `
        <p class="odds-note">Balance: <strong>${s.packPoints} Pack Points</strong> (+15 per pack opened).</p>
        <div class="craft-list">${CD.CARD_CATALOG.slice().sort((a,b) => b.rarityTier - a.rarityTier).map(c => {
          const rar = CD.RARITIES[c.rarityTier];
          const owned = (s.collection[c.id] || 0) > 0;
          const canBuy = s.packPoints >= rar.craftCost;
          return `<div class="craft-row">
            <div class="craft-info">
              <span class="rarity-pill" style="color:${rar.color}">${rar.symbol}</span>
              <strong>${c.name}</strong>
              <span class="craft-sub">${c.setNum}${owned ? ' · Owned' : ''}</span>
            </div>
            <button class="btn btn-sm ${canBuy ? 'btn-gold' : 'btn-ghost'}" data-craft-id="${c.id}" ${!canBuy ? 'disabled' : ''}>${rar.craftCost} pts</button>
          </div>`;
        }).join('')}</div>
      `;

      body.innerHTML = `
        <div class="drawer-tabs">
          <button class="seg-btn ${view === 'rates' ? 'is-active' : ''}" data-dtab="rates" type="button">d100 Drop Rates</button>
          <button class="seg-btn ${view === 'craft' ? 'is-active' : ''}" data-dtab="craft" type="button">Craft (${s.packPoints} pts)</button>
        </div>
        <div class="drawer-body">${view === 'rates' ? ratesHtml : craftHtml}</div>
        <div class="drawer-foot">
          <span class="mono">Pocket Arena · 156 Cards · 35 Woodblock Prints</span>
          <button class="btn-link" id="resetSaveBtn" type="button">Reset Save</button>
        </div>
      `;

      body.querySelectorAll('[data-dtab]').forEach(b => {
        b.addEventListener('click', () => {
          SFX.playClick();
          this.openStudioDrawer(b.dataset.dtab);
        });
      });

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
