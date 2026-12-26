/* =================================================================
   Pocket Arena — Simplified Drag-Only 10v10 Duel Controller (v22)
   ONE Unified Mechanic:
   1. Spend Energy (⚡) by CLICK-AND-DRAGGING cards from Hand onto S1–S3
      (Fighters onto empty lanes, Gear onto living Allies).
   2. Click any Ally on board to open its Move Tray, choose an Ability
      (⚡1–⚡2), and CLICK-AND-DRAG that ability onto its target!
   3. Hit End Turn → Opponent spends its ⚡ on plays & moves.
      First to 3★ KOs wins.
   Zero Auto Mode, zero tap-to-auto-play, zero free on-play blasts,
   zero Pitch, zero Combo Cast, zero Pin, zero Resonance discounts.
   ================================================================= */
(function (global) {
  'use strict';

  const CE = global.CombatEngine;
  const CD = global.CardData;
  const CR = global.CardRenderer;
  const Art = global.ArtStudio;
  const SFX = global.AudioFX;

  const SPEEDS = [
    { label: '1×', mult: 1 },
    { label: '2×', mult: 2 },
    { label: '4×', mult: 4 },
  ];

  class BattleController {
    constructor(app) {
      this.app = app;
      this.mode = 'campaign';
      this.selectedStageId = CD.CAMPAIGN_STAGES[0].id;
      this.selectedClassicId = CD.CLASSIC_MATCHUPS[0].id;
      this.speedIdx = 0;
      this.battleStarted = false;
      this.logOpen = false;
      this.sideTab = 'preview'; // 'preview' | 'log'
      this._previewTarget = null;
      this._previewSig = '';
      this.sessionId = 0;
      this.phase = 'idle'; // 'ready' | 'player' | 'enemy' | 'ended'

      // Symmetric 10-card duel state
      this.enemySlots = [null, null, null];
      this.playerSlots = [null, null, null];
      this.drawPile = [];
      this.hand = [];
      this.handKeys = [];
      this.discardPile = [];
      this.selectedHandKey = null;

      // Active Move Tray & Drag-Targeting State
      this.openMoveAllySlot = null;
      this.activeMoveSlotId = null;
      this._dragMoveState = null; // { actorSlotIdx, slotId, targetType }
      this._activeDragCleanup = null;

      this._emptyClashWarnedTurn = -1;
      this._unusedEnergyWarnedTurn = -1;
      this._tutorialStep = null;

      this.energy = 4;
      this.maxEnergy = 4;
      this.stormCount = 0;
      this.fateDie = 6;
      this.playerPrizes = 0;

      this.enemyDrawPile = [];
      this.enemyHand = [];
      this.enemyDiscardPile = [];
      this.enemyEnergy = 4;
      this.enemyStormCount = 0;
      this.enemyPrizes = 0;

      this.roundNum = 1;
      this.telemetry = this._freshTelemetry();

      this.vfxParticles = [];
      this.activeArrow = null;
      this.hoverArrow = null;
      this.vfxSlashes = [];
      this.vfxProjectiles = [];
      this.vfxRings = [];
      this.vfxRaf = null;
      this.actionBusy = false;
      this.turnOrderMap = {};
      this.activeTurnKey = null;
      this.meta = null;
    }

    _freshTelemetry() {
      return { peakPoison: 0, peakShield: 0, peakBurn: 0, peakStorm: 0, upgradesApplied: 0 };
    }

    _recordTelemetry() {
      const t = this.telemetry;
      if (this.stormCount > t.peakStorm) t.peakStorm = this.stormCount;
      this.enemySlots.forEach(f => {
        if (!f || f.hp <= 0) return;
        if (f.poison > t.peakPoison) t.peakPoison = f.poison;
        if (f.burn > t.peakBurn) t.peakBurn = f.burn;
      });
      this.playerSlots.forEach(u => {
        if (!u || u.hp <= 0) return;
        if (u.shield > t.peakShield) t.peakShield = u.shield;
      });
    }

    _cleanupActiveDrag() {
      if (typeof this._activeDragCleanup === 'function') {
        const fn = this._activeDragCleanup;
        this._activeDragCleanup = null;
        try { fn(); } catch { /* ignore */ }
      }
    }

    get speedMult() { return SPEEDS[this.speedIdx].mult; }

    abort() {
      this._cleanupActiveDrag();
      this.sessionId++;
      this.phase = 'idle';
      this.battleStarted = false;
      this.actionBusy = false;
      this.selectedHandKey = null;
      this.openMoveAllySlot = null;
      this.activeMoveSlotId = null;
      this._dragMoveState = null;
      this._tutorialStep = null;
      this._emptyClashWarnedTurn = -1;
      this._unusedEnergyWarnedTurn = -1;
      this.activeArrow = null;
      this.hoverArrow = null;
      this.vfxSlashes = [];
      const pendingProj = this.vfxProjectiles;
      this.vfxProjectiles = [];
      pendingProj.forEach(p => { if (p.onDone) p.onDone(); });
      this.vfxRings = [];
      this.vfxParticles = [];
      this.turnOrderMap = {};
      this.activeTurnKey = null;
      if (this.vfxRaf) { cancelAnimationFrame(this.vfxRaf); this.vfxRaf = null; }
      if (this.container) {
        const mat = this.container.querySelector('#playmat');
        if (mat) delete mat.dataset.phase;
        const tray = this.container.querySelector('#allyMoveTray');
        if (tray) { tray.hidden = true; tray.innerHTML = ''; }
        const tut = this.container.querySelector('#tutCoachBar');
        if (tut) tut.hidden = true;
        this.container.querySelectorAll('.battle-ready-overlay, .flying-card-ghost, .flying-card-back, .flying-flip-card, .dragging-card-ghost, .dragging-move-ghost, .combo-drop-halo, .playmat-phase-banner, .move-windup-chip, .orb-float-callout, .ally-ready-badge, .target-dmg-badge').forEach(el => el.remove());
        this.container.querySelectorAll('.is-drag-over, .is-drop-preview, .has-active-turn, .is-turn-active, .is-slot-landed, .is-equip-target, .is-equip-over, .is-hover-target, .is-ready-attacker, .is-selected-attacker, .is-acted-ally, .is-attack-target, .is-ally-move-target, .is-drag-target-hot, .tut-spotlight, .is-ready-pulse, .anim-nudge-card').forEach(el => {
          el.classList.remove('is-drag-over', 'is-drop-preview', 'has-active-turn', 'is-turn-active', 'is-slot-landed', 'is-equip-target', 'is-equip-over', 'is-hover-target', 'is-ready-attacker', 'is-selected-attacker', 'is-acted-ally', 'is-attack-target', 'is-ally-move-target', 'is-drag-target-hot', 'tut-spotlight', 'is-ready-pulse', 'anim-nudge-card');
        });
      }
    }

    async _sleep(ms, sid) {
      const scaled = Math.max(25, ms / this.speedMult);
      await new Promise(r => setTimeout(r, scaled));
      return sid === this.sessionId;
    }

    _allMatchups() {
      const s = this.app.state;
      const campaign = CD.CAMPAIGN_STAGES.map(st => {
        const arch = CE.ARCHETYPES[st.archetype] || CE.ARCHETYPES.tempo;
        return {
          kind: 'campaign', id: st.id,
          label: `Stage ${st.num}: ${st.title}`,
          sub: (s.clearedStages || []).includes(st.id)
            ? `Cleared ✓ · ${arch.icon} ${st.deckLabel}`
            : (st.num <= (s.unlockedStage || 1) ? `${arch.icon} ${st.deckLabel} · +${st.rewardDust} Dust` : 'Locked'),
          locked: st.num > (s.unlockedStage || 1),
          data: st,
        };
      });
      const classic = CD.CLASSIC_MATCHUPS.map(m => {
        const arch = CE.ARCHETYPES[m.archetype] || CE.ARCHETYPES.tempo;
        return {
          kind: 'classic', id: m.id,
          label: m.title, sub: `${arch.icon} ${m.subtitle}`, locked: false, data: m,
        };
      });
      return [...campaign, ...classic];
    }

    _currentMatchIdx() {
      const all = this._allMatchups();
      const targetId = this.mode === 'campaign' ? this.selectedStageId : this.selectedClassicId;
      const idx = all.findIndex(m => m.id === targetId);
      return idx >= 0 ? idx : 0;
    }

    _cycleMatch(dir) {
      const all = this._allMatchups();
      let idx = this._currentMatchIdx();
      for (let step = 0; step < all.length; step++) {
        idx = (idx + dir + all.length) % all.length;
        if (!all[idx].locked) break;
      }
      const next = all[idx];
      SFX.playClick();
      this.mode = next.kind;
      if (next.kind === 'campaign') this.selectedStageId = next.id;
      else this.selectedClassicId = next.id;
      this.render(this.container);
    }

    render(container) {
      this.container = container;
      this.abort();
      const all = this._allMatchups();
      const cur = all[this._currentMatchIdx()];

      container.innerHTML = `
        <section class="battle-view sts-battle-view">
          <div class="battle-toolbar-min">
            <div class="stage-swipe-pill" id="stageSwipePill">
              <button class="pager-btn" id="stagePrevBtn" type="button" aria-label="Previous stage">‹</button>
              <div class="stage-swipe-text">
                <strong>${cur.label}</strong>
                <span id="stageWaveSub">${cur.sub}</span>
              </div>
              <button class="pager-btn" id="stageNextBtn" type="button" aria-label="Next stage">›</button>
            </div>

            <div class="battle-controls">
              <span class="battle-mode-pill" id="battleModePill" data-state="ready">READY</span>
              <button class="btn btn-ghost btn-sm" id="battleSpeedBtn">${SPEEDS[this.speedIdx].label}</button>
              <button class="btn btn-ghost btn-sm" id="battleLogToggle">${this.logOpen ? 'Hide Log' : 'Log'}</button>
              <button class="btn btn-ghost btn-sm" id="battleRestartBtn" type="button" title="Reset duel">↻</button>
            </div>
          </div>

          <div class="battle-layout ${this.logOpen ? 'has-log' : ''}">
            <div class="playmat sts-playmat" id="playmat">
              <canvas class="playmat-vfx" id="vfxCanvas"></canvas>
              <div class="tut-coach-bar" id="tutCoachBar" hidden></div>
              <span class="mat-corner tl"></span><span class="mat-corner tr"></span>
              <span class="mat-corner bl"></span><span class="mat-corner br"></span>

              <!-- Opponent Deck Strip + Prize Score -->
              <div class="enemy-dock" id="enemyDock">
                <div class="pile-badge is-enemy-pile" id="enemyDrawBadge" title="Opponent Draw Pile"><span>FOE</span><strong id="enemyDrawCount">10</strong></div>
                <div class="enemy-hand-fan" id="enemyHandFan"></div>
                <div class="prize-score-pill" id="prizeScorePill" title="First to 3 KO Prize Stars wins!">
                  <span class="ps-side">YOU <b class="prize-stars" id="playerStars">☆☆☆</b></span>
                  <span class="ps-div">·</span>
                  <span class="ps-side is-foe">FOE <b class="prize-stars" id="enemyStars">☆☆☆</b></span>
                </div>
                <div class="pile-badge is-enemy-pile is-discard" id="enemyDiscardBadge" title="Opponent Discard Pile"><span>DISC</span><strong id="enemyDiscardCount">0</strong></div>
              </div>

              <!-- Enemy 3-Slot Row -->
              <div class="board-row enemy-row" id="enemyRow">
                ${[0, 1, 2].map(i => `<div class="board-slot enemy-slot" id="enemySlot${i}" data-slot="${i}"></div>`).join('')}
              </div>

              <!-- Center Energy / Callout / Dice / End Turn Bar -->
              <div class="clash-wrap">
                <div class="sts-center-bar">
                  <div class="sts-energy-group">
                    <div class="energy-orb" id="energyOrb" title="Turn Energy: Spend ⚡ to drag cards onto lanes and drag abilities onto targets!">
                      <span class="e-bolt">⚡</span><strong id="energyVal">4/4</strong>
                    </div>
                  </div>

                  <div class="callout-pill sts-callout" id="calloutPill">
                    <div class="callout-top-row">
                      <span class="roll-type-tag" id="rollTypeTag">TURN 1</span>
                      <span class="callout-main" id="calloutMain">10v10 Duel</span>
                    </div>
                    <span class="callout-sub" id="calloutSub">Drag cards to lanes, then open allies to drag abilities!</span>
                  </div>

                  <div class="sts-right-actions">
                    <div class="dice-tray compact-dice" id="diceTray" title="2d6 Attack: 2=×0.5 · 3–5=×0.8 · 6–8=×1.0 · 9–10=×1.25 · 11–12=×1.5 CRIT | Fate d6: 1–4=4⚡ · 5–6=5⚡">
                      <div class="die-slot" id="diceVisualSlot">${Art.renderDieFaceSVG(6, 26)}${Art.renderDieFaceSVG(5, 26)}</div>
                      <div class="dice-readout"><span class="dice-formula" id="diceFormula">2d6</span><strong class="dice-total" id="diceTotal">—</strong></div>
                    </div>
                    <button class="btn btn-primary clash-btn" id="clashBtn" type="button">End Turn →</button>
                  </div>
                </div>
                <div class="turn-hint-strip" id="turnHintStrip">Drag a card to S1–S3 (⚡) · Click an ally to drag an Ability (⚡) onto a target</div>
              </div>

              <!-- Player 3-Slot Row -->
              <div class="board-row player-row" id="playerRow">
                ${[0, 1, 2].map(i => `<div class="board-slot player-slot" id="playerSlot${i}" data-slot="${i}"></div>`).join('')}
              </div>

              <!-- Fanned Player Hand Tray / In-Dock Ally Move Tray -->
              <div class="hand-dock" id="handDock">
                <div class="pile-badge" id="drawPileBadge" title="Draw Pile (click to show Hand)"><span>DRAW</span><strong id="drawCount">10</strong></div>
                <div class="ally-move-tray" id="allyMoveTray" hidden></div>
                <div class="hand-fan" id="handFan"></div>
                <div class="pile-badge is-discard" id="discardPileBadge" title="Discard Pile (click to show Hand)"><span>DISC</span><strong id="discardCount">0</strong></div>
              </div>
            </div>

            <aside class="battle-side-panel" id="battleSidePanel">
              <div class="bsp-tabs">
                <button class="bsp-tab ${this.sideTab !== 'log' ? 'is-active' : ''}" data-bsp-tab="preview" type="button">🃏 Card Details</button>
                <button class="bsp-tab ${this.sideTab === 'log' ? 'is-active' : ''}" data-bsp-tab="log" type="button">📜 Battle Log</button>
                <button class="btn-link bsp-clear-btn" id="clearLogBtn" type="button" ${this.sideTab === 'log' ? '' : 'hidden'}>Clear</button>
              </div>
              <div class="bsp-pane bsp-preview-pane ${this.sideTab !== 'log' ? 'is-active' : ''}" id="battleCardPreview"></div>
              <div class="bsp-pane bsp-log-pane ${this.sideTab === 'log' ? 'is-active' : ''}" id="battleLogPane">
                <div class="log-head bsp-mobile-log-head">
                  <span>Battle Log</span>
                  <button class="btn-link" id="clearLogBtnMobile" type="button">Clear</button>
                </div>
                <div class="log-body" id="battleLogBody"></div>
              </div>
            </aside>
          </div>

          <div class="battle-result-banner" id="battleResultBanner" hidden></div>
        </section>
      `;

      container.querySelector('#stagePrevBtn').addEventListener('click', () => this._cycleMatch(-1));
      container.querySelector('#stageNextBtn').addEventListener('click', () => this._cycleMatch(1));
      this.app.bindSwipe(container.querySelector('#stageSwipePill'), {
        onLeft: () => this._cycleMatch(1),
        onRight: () => this._cycleMatch(-1),
      });

      container.querySelector('#battleSpeedBtn').addEventListener('click', () => {
        SFX.playClick();
        this.speedIdx = (this.speedIdx + 1) % SPEEDS.length;
        container.querySelector('#battleSpeedBtn').textContent = SPEEDS[this.speedIdx].label;
      });

      container.querySelectorAll('[data-bsp-tab]').forEach(btn => {
        btn.addEventListener('click', () => {
          SFX.playClick();
          this.sideTab = btn.dataset.bspTab === 'log' ? 'log' : 'preview';
          if (window.innerWidth < 1024 && this.sideTab === 'log') this.logOpen = true;
          this._syncSidePanelTab();
        });
      });

      container.querySelector('#battleLogToggle').addEventListener('click', () => {
        SFX.playClick();
        if (window.innerWidth >= 1024) {
          this.sideTab = this.sideTab === 'log' ? 'preview' : 'log';
          this.logOpen = (this.sideTab === 'log');
        } else {
          this.logOpen = !this.logOpen;
          if (this.logOpen) this.sideTab = 'log';
        }
        this._syncSidePanelTab();
      });

      const clearLog = () => {
        const log = container.querySelector('#battleLogBody');
        if (log) log.innerHTML = '';
      };
      container.querySelector('#clearLogBtn').addEventListener('click', clearLog);
      const clearLogMob = container.querySelector('#clearLogBtnMobile');
      if (clearLogMob) clearLogMob.addEventListener('click', clearLog);

      container.querySelector('#battleRestartBtn').addEventListener('click', () => {
        SFX.playClick();
        this.prepareEncounter();
      });

      // Clicking DRAW / DISC pile badges or an empty lane while Move Tray is open returns immediately to Hand
      ['#drawPileBadge', '#discardPileBadge'].forEach(sel => {
        const el = container.querySelector(sel);
        if (!el) return;
        el.addEventListener('click', () => {
          if (this.openMoveAllySlot !== null) {
            SFX.playClick();
            this._closeMoveTray(true);
          }
        });
      });
      [0, 1, 2].forEach(slotIdx => {
        const slotEl = container.querySelector(`#playerSlot${slotIdx}`);
        if (!slotEl) return;
        slotEl.addEventListener('click', (e) => {
          if (this.openMoveAllySlot !== null && (!this.playerSlots[slotIdx] || this.playerSlots[slotIdx].hp <= 0)) {
            e.stopPropagation();
            SFX.playClick();
            this._closeMoveTray(true);
          }
        });
      });

      container.querySelector('#clashBtn').addEventListener('click', () => {
        if (this.phase !== 'player' || this.actionBusy) return;
        const hasBoardFighter = this.playerSlots.some(u => u && u.hp > 0);
        const hasPlayableFighter = this.hand.some(c => c && c.cardType !== 'item' && CE.getBaseCost(c) <= this.energy);
        if (!hasBoardFighter && hasPlayableFighter && this._emptyClashWarnedTurn !== this.roundNum) {
          this._emptyClashWarnedTurn = this.roundNum;
          SFX.playClick();
          const fan = container.querySelector('#handFan');
          if (fan) {
            fan.querySelectorAll('.variant-hand').forEach((el, i) => {
              const c = this.hand[i];
              if (c && c.cardType !== 'item' && CE.getBaseCost(c) <= this.energy) {
                this._pulseEl(el, 'anim-nudge-card', 500);
              }
            });
          }
          const s0 = container.querySelector('#playerSlot0 .empty-board-slot');
          if (s0) this._pulseEl(s0, 'is-drop-preview', 900);
          this._setCallout('DRAG A FIGHTER!', 'Drag a fighter from hand onto S1–S3 first!', 'Or tap End Turn again to pass.', 'fumble');
          return;
        }

        // Gentle 1-tap reminder if allies still have affordable moves left
        const readyAllies = [0, 1, 2].filter(i => this._allyHasAffordableMove(this.playerSlots[i]));
        if (readyAllies.length > 0 && this._unusedEnergyWarnedTurn !== this.roundNum) {
          this._unusedEnergyWarnedTurn = this.roundNum;
          SFX.playClick();
          readyAllies.forEach(i => {
            const cEl = this._getSlotCardEl('player', i);
            if (cEl) this._pulseEl(cEl, 'anim-nudge-card', 500);
          });
          this._setCallout(
            `⚡${this.energy} ENERGY LEFT`,
            'Click an ally to choose & drag an Ability!',
            'Or click End Turn → again to finish your turn.',
            'init'
          );
          return;
        }

        SFX.playClick();
        if (this._tutorialStep !== null) this._endTutorial(true);
        this._closeMoveTray(false);
        this.endPlayerTurn();
      });

      this._syncSidePanelTab();
      this._renderCardPreview(null);
      this._resizeCanvas();
      this.prepareEncounter();
    }

    _moveHasValidTarget(sl) {
      if (!sl) return false;
      return sl.targetType === 'ally'
        ? this.playerSlots.some(u => u && u.hp > 0)
        : this.enemySlots.some(f => f && f.hp > 0);
    }

    _allyHasAffordableMove(ent) {
      if (!ent || ent.hp <= 0) return false;
      const used = ent.usedMoveIds || [];
      return (ent.kit || []).some(id => {
        if (used.includes(id)) return false;
        const sl = CE.KIT_SLOTS[id];
        if (!sl) return false;
        if ((sl.cost || 1) > this.energy) return false;
        return this._moveHasValidTarget(sl);
      });
    }

    _allyHasAnyUnusedMove(ent) {
      if (!ent || ent.hp <= 0) return false;
      const used = ent.usedMoveIds || [];
      return (ent.kit || []).some(id => CE.KIT_SLOTS[id] && !used.includes(id));
    }

    _syncSidePanelTab() {
      if (!this.container) return;
      const layout = this.container.querySelector('.battle-layout');
      const logBtn = this.container.querySelector('#battleLogToggle');
      const clearBtn = this.container.querySelector('#clearLogBtn');
      const isDesktop = window.innerWidth >= 1024;
      const showLogTab = this.sideTab === 'log';

      if (layout) layout.classList.toggle('has-log', isDesktop ? showLogTab : this.logOpen);
      this.container.querySelectorAll('[data-bsp-tab]').forEach(btn => {
        btn.classList.toggle('is-active', btn.dataset.bspTab === this.sideTab);
      });
      const prevPane = this.container.querySelector('#battleCardPreview');
      const logPane = this.container.querySelector('#battleLogPane');
      if (prevPane) prevPane.classList.toggle('is-active', !showLogTab);
      if (logPane) logPane.classList.toggle('is-active', showLogTab);
      if (clearBtn) clearBtn.hidden = !showLogTab;
      if (logBtn) {
        logBtn.textContent = isDesktop
          ? (showLogTab ? 'Card Details' : 'Log')
          : (this.logOpen ? 'Hide Log' : 'Log');
      }
    }

    _resolveCardForEntity(ent) {
      if (!ent) return null;
      if (ent.card) return ent.card;
      if (ent.cardId && CD.CARD_BY_ID[ent.cardId]) return CD.CARD_BY_ID[ent.cardId];
      return {
        id: `syn_${ent.name || 'unit'}`,
        setNum: 'CL/00',
        name: ent.name || 'Fighter',
        artKey: ent.artKey || 'human',
        plate: ent.plate || 'std',
        rarityTier: ent.rarityTier || 2,
        affinity: ent.affinity || 'martial',
        archetype: ent.archetype || 'tempo',
        stats: {
          hp: ent.maxHp || 100,
          atk: (ent.baseStats && ent.baseStats.atk) || ent.atk || 30,
          def: (ent.baseStats && ent.baseStats.def) || ent.def || 8,
          spd: (ent.baseStats && ent.baseStats.spd) || ent.spd || 8,
        },
        kit: (ent.kit || ['atk_strike', 'play_war_cry']).slice(),
        flavor: 'Arena contender.',
      };
    }

    _renderCardPreview(card, entity = null, side = 'player') {
      this._previewTarget = card ? { card, entity, side } : null;
      const host = this.container && this.container.querySelector('#battleCardPreview');
      if (!host) return;

      if (!card) {
        this._previewSig = '';
        host.innerHTML = `
          <div class="bcp-empty">
            <div class="bcp-empty-icon">🃏</div>
            <h4>Card Details</h4>
            <p>Hover or click a card to inspect its moves &amp; costs.</p>
          </div>
        `;
        return;
      }

      const isItem = card.cardType === 'item';
      const rar = CD.RARITIES[card.rarityTier] || CD.RARITIES[1];
      const aff = CD.AFFINITIES[card.affinity] || CD.AFFINITIES.martial;
      const weakAff = aff.weakTo ? CD.AFFINITIES[aff.weakTo] : null;
      const arch = CE.ARCHETYPES[card.archetype] || CE.ARCHETYPES.tempo;
      const isFullArt = !isItem && Boolean(rar.fullArt);
      const artUrl = Art.artUrlFor(card.artKey, isFullArt);
      const state = this.app.state || {};
      const flair = (state.flair && state.flair[card.id]) || 0;
      const preEqId = !isItem && state.equippedItems && state.equippedItems[card.id];
      const preEqItem = preEqId ? CD.CARD_BY_ID[preEqId] : null;
      const attachedList = entity && Array.isArray(entity.attachedItems) && entity.attachedItems.length
        ? entity.attachedItems
        : (preEqItem ? [preEqItem] : []);
      const cost = CE.getBaseCost(card);

      let statsHtml = '';
      let bodyHtml = '';
      let sig = '';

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
        const grantSlot = up.grantSlotId ? CE.KIT_SLOTS[up.grantSlotId] : null;
        sig = `item:${card.id}:${side}:${cost}`;
        statsHtml = `<div class="bcp-item-chips">${chips.join('')}</div>`;
        bodyHtml = `
          <div class="bcp-item-tip">⚙ Drag onto an Ally on board (⚡${cost}).</div>
          ${grantSlot ? `
            <div class="bcp-kit-list">
              <div class="bcp-sec-label">Grants Move (+8/+12 if full)</div>
              <div class="bcp-kit-card tone-${grantSlot.tone}">
                <div class="bcp-kit-head">
                  <span class="ability-trigger">⚡${grantSlot.cost || 1} · ${grantSlot.targetType === 'ally' ? 'ALLY' : 'ENEMY'}</span>
                  <strong>${grantSlot.icon} ${grantSlot.name}</strong>
                </div>
                <p>${grantSlot.full}</p>
              </div>
            </div>
          ` : ''}
        `;
      } else {
        const baseStats = CD.getScaledStats(card, flair, preEqItem);
        const curHp = entity ? Math.max(0, Math.round(entity.hp)) : baseStats.hp;
        const maxHp = entity ? Math.max(1, Math.round(entity.maxHp)) : baseStats.hp;
        const atk = entity ? Math.round(entity.effectiveAtk) : baseStats.atk;
        const def = entity ? Math.round(entity.def) : baseStats.def;
        const spd = entity ? Math.round(entity.spd) : baseStats.spd;
        const shield = entity ? Math.round(entity.shield || 0) : 0;
        const poison = entity ? Math.round(entity.poison || 0) : 0;
        const burn = entity ? Math.round(entity.burn || 0) : 0;
        const vuln = entity ? Math.round(entity.vulnerable || 0) : 0;
        const kitIds = (entity && Array.isArray(entity.kit) && entity.kit.length)
          ? entity.kit.slice()
          : (card.kit || ['atk_strike', 'play_war_cry']).slice();
        if (!entity && preEqItem && preEqItem.upgrade && preEqItem.upgrade.grantSlotId && kitIds.length < 4 && !kitIds.includes(preEqItem.upgrade.grantSlotId)) {
          kitIds.push(preEqItem.upgrade.grantSlotId);
        }
        const usedIds = (entity && Array.isArray(entity.usedMoveIds)) ? entity.usedMoveIds : [];
        const allySlotIdx = (side === 'player' && entity) ? this.playerSlots.indexOf(entity) : -1;

        sig = `${entity ? entity.uid : card.id}:${side}:${this.phase}:${this.energy}:${this.activeMoveSlotId || ''}:${curHp}/${maxHp}:${atk}:${def}:${spd}:${shield}:${poison}:${burn}:${vuln}:${kitIds.join(',')}:${usedIds.join(',')}:${attachedList.map(i => i.id).join(',')}`;
        const statusChips = [];
        if (shield > 0) statusChips.push(`<span class="bcp-status is-shield">⛨ ${shield} Shield</span>`);
        if (poison > 0) statusChips.push(`<span class="bcp-status is-poison">☠ ${poison} Poison (${poison * 3}/turn)</span>`);
        if (burn > 0) statusChips.push(`<span class="bcp-status is-burn">🔥 ${burn} Burn (${burn * 3} end)</span>`);
        if (vuln > 0) statusChips.push(`<span class="bcp-status is-vuln">🔻 Vuln ${vuln}t (+40% DMG)</span>`);

        statsHtml = `
          <div class="bcp-stat-grid">
            <div><span>HP</span><strong>${entity ? `${curHp}/${maxHp}` : maxHp}</strong></div>
            <div><span>ATK</span><strong>${atk}</strong></div>
            <div><span>DEF</span><strong>${def}</strong></div>
            <div><span>SPD</span><strong>${spd}</strong></div>
          </div>
          ${statusChips.length ? `<div class="bcp-status-row">${statusChips.join('')}</div>` : ''}
        `;

        const canUseFromSide = side === 'player' && allySlotIdx >= 0 && this.phase === 'player' && !this.actionBusy;
        const kitHtml = kitIds.map((slId) => {
          const sl = CE.KIT_SLOTS[slId];
          if (!sl) return '';
          const mCost = sl.cost || 1;
          const isUsed = usedIds.includes(slId);
          const canAfford = this.energy >= mCost;
          const targetLabel = sl.targetType === 'ally' ? 'Target: Ally' : 'Target: Enemy';
          const isCurrent = allySlotIdx === this.openMoveAllySlot && this.activeMoveSlotId === slId;
          const draggable = canUseFromSide && !isUsed && canAfford;
          return `
            <div class="bcp-kit-card tone-${sl.tone} ${draggable ? 'is-draggable-bcp-move' : ''} ${isCurrent ? 'is-selected-move' : ''} ${isUsed ? 'is-used-move' : ''}" data-bcp-move="${slId}" data-ally-slot="${allySlotIdx}">
              <div class="bcp-kit-head">
                <span class="ability-trigger">⚡${mCost} · ${sl.targetType === 'ally' ? 'ALLY' : 'ENEMY'}</span>
                <strong>${sl.icon} ${sl.name}</strong>
                ${canUseFromSide ? `<span class="bcp-move-state">${isUsed ? '✓ USED' : !canAfford ? `Need ⚡${mCost}` : `DRAG →`}</span>` : ''}
              </div>
              <p>${sl.full} <em>(${targetLabel})</em></p>
            </div>
          `;
        }).join('');

        const gearHtml = attachedList.length ? `
          <div class="bcp-gear-list">
            <div class="bcp-sec-label">⚙ Attached Gear (${attachedList.length})</div>
            ${attachedList.map(it => `<div class="bcp-gear-item"><span>${it.icon || '⚙'}</span><strong>${it.name}</strong><small>${it.shortEffect || ''}</small></div>`).join('')}
          </div>
        ` : '';

        bodyHtml = `
          <div class="bcp-kit-list">
            <div class="bcp-sec-label">Moves (${kitIds.length}/4)${weakAff ? ` · Weak to ${weakAff.label}` : ''}${canUseFromSide ? ' · Drag onto Target' : ''}</div>
            ${kitHtml}
          </div>
          ${gearHtml}
        `;
      }

      if (sig === this._previewSig && host.querySelector('.bcp-wrap')) return;
      this._previewSig = sig;

      const sideLabel = side === 'enemy' ? 'FOE' : side === 'hand' ? 'IN HAND' : side === 'item' ? 'GEAR' : 'ALLY';

      host.innerHTML = `
        <div class="bcp-wrap">
          <div class="bcp-art-stage ${isFullArt ? 'is-full-art' : ''}" id="bcpArtStage" title="Click to open Full Card Inspector">
            <img class="bcp-art-img" src="${artUrl}" alt="${card.name}" />
            <span class="bcp-side-badge is-${side}">${sideLabel}</span>
            <span class="bcp-cost-badge" title="Play Cost">⚡${cost}</span>
            <button class="bcp-zoom-btn" id="bcpOpenInspectBtn" type="button">Inspect</button>
          </div>
          <div class="bcp-content">
            <div class="bcp-badges">
              <span class="rarity-pill" style="color:${rar.color}">${rar.symbol} ${rar.label}</span>
              <span class="aff-pill" style="background:${arch.soft}; color:${arch.color}">${isItem ? '⚙' : arch.icon} ${isItem ? 'Gear' : arch.shortLabel}</span>
              <span class="aff-pill" style="background:${aff.soft}; color:${aff.color}">${Art.renderAffinityIconSVG(card.affinity, 12)} ${aff.label}</span>
            </div>
            <h3 class="bcp-title">${isItem ? `${card.icon || '⚙'} ` : ''}${card.name}</h3>
            <p class="bcp-flavor">“${card.flavor}”</p>
            ${statsHtml}
            ${bodyHtml}
          </div>
        </div>
      `;

      const openFull = (e) => {
        if (e) e.stopPropagation();
        SFX.playClick();
        this.app.openInspectModal(card);
      };
      const artStage = host.querySelector('#bcpArtStage');
      const openBtn = host.querySelector('#bcpOpenInspectBtn');
      if (artStage) artStage.addEventListener('click', openFull);
      if (openBtn) openBtn.addEventListener('click', openFull);

      // Allow dragging abilities directly from the Card Details pane too!
      host.querySelectorAll('[data-bcp-move]').forEach(rowEl => {
        const sIdx = parseInt(rowEl.dataset.allySlot || '-1', 10);
        const moveId = rowEl.dataset.bcpMove;
        if (sIdx >= 0 && moveId) {
          this._bindMoveChipDrag(rowEl, sIdx, moveId);
        }
      });
    }

    _resizeCanvas() {
      const mat = this.container && this.container.querySelector('#playmat');
      const canvas = this.container && this.container.querySelector('#vfxCanvas');
      if (!mat || !canvas) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, mat.clientWidth * dpr);
      canvas.height = Math.max(1, mat.clientHeight * dpr);
      canvas.style.width = `${mat.clientWidth}px`;
      canvas.style.height = `${mat.clientHeight}px`;
    }

    _buildDeckCards(ids) {
      return CE.shuffleWithDice(ids.map(id => CD.CARD_BY_ID[id]).filter(Boolean));
    }

    _getCurrentMeta() {
      if (this.mode === 'classic') {
        return CD.CLASSIC_MATCHUPS.find(m => m.id === this.selectedClassicId) || CD.CLASSIC_MATCHUPS[0];
      }
      return CD.CAMPAIGN_STAGES.find(st => st.id === this.selectedStageId) || CD.CAMPAIGN_STAGES[0];
    }

    _buildPlayerDrawDeck() {
      const s = this.app.state;
      const ids = (s.deck && s.deck.length >= 6) ? s.deck.slice(0, 10) : CD.STARTER_DECK_IDS.slice();
      return this._buildDeckCards(ids);
    }

    _getDominantArchetype(cards) {
      const counts = {};
      (cards || []).forEach(c => {
        const k = (c && c.archetype) || 'tempo';
        counts[k] = (counts[k] || 0) + 1;
      });
      let bestKey = 'tempo';
      let bestN = -1;
      Object.entries(counts).forEach(([k, n]) => {
        if (n > bestN) { bestN = n; bestKey = k; }
      });
      return CE.ARCHETYPES[bestKey] || CE.ARCHETYPES.tempo;
    }

    _syncModeHUD() {
      if (!this.container) return;
      const pill = this.container.querySelector('#battleModePill');
      const mat = this.container.querySelector('#playmat');
      const clashBtn = this.container.querySelector('#clashBtn');

      let state = 'ready';
      let label = 'READY';
      if (this.phase === 'ended') {
        state = 'ended';
        label = 'DUEL COMPLETE';
      } else if (this.phase === 'ready' || (!this.battleStarted && this.phase === 'idle')) {
        state = 'ready';
        label = 'READY';
      } else if (!this.battleStarted) {
        state = 'enemy';
        label = 'STARTING…';
      } else if (this.phase === 'enemy') {
        state = 'enemy';
        label = 'FOE TURN';
      } else if (this.phase === 'player') {
        state = 'player';
        label = `YOUR TURN · ⚡${this.energy}`;
      }

      if (pill) {
        pill.dataset.state = state;
        pill.textContent = label;
      }
      if (mat) {
        mat.dataset.phase = this.phase === 'idle' ? 'ready' : this.phase;
      }

      if (clashBtn) {
        if (this.phase === 'ended') {
          clashBtn.disabled = true;
          clashBtn.textContent = 'Ended';
        } else if (this.phase === 'ready' || this.phase === 'idle') {
          clashBtn.disabled = true;
          clashBtn.textContent = 'Ready';
        } else if (!this.battleStarted) {
          clashBtn.disabled = true;
          clashBtn.textContent = 'Starting…';
        } else if (this.phase === 'enemy') {
          clashBtn.disabled = true;
          clashBtn.textContent = 'Foe Turn…';
        } else {
          clashBtn.disabled = this.actionBusy;
          clashBtn.textContent = 'End Turn →';
        }
      }
    }

    // Guarantee an empty board never gets stuck with an all-Gear / unaffordable hand
    _ensurePlayableFighterInHand(side) {
      const slots = side === 'player' ? this.playerSlots : this.enemySlots;
      const hand = side === 'player' ? this.hand : this.enemyHand;
      const drawPile = side === 'player' ? this.drawPile : this.enemyDrawPile;
      const discardPile = side === 'player' ? this.discardPile : this.enemyDiscardPile;
      const energy = side === 'player' ? this.energy : this.enemyEnergy;

      if (slots.some(u => u && u.hp > 0)) return { rescued: false, added: 0 };
      const hasPlayable = () => hand.some(c => c && c.cardType !== 'item' && CE.getBaseCost(c) <= energy);
      if (hasPlayable()) return { rescued: false, added: 0 };

      const pickLowestFighter = (pile) => {
        let bestIdx = -1;
        let bestCost = 999;
        for (let i = 0; i < pile.length; i++) {
          const c = pile[i];
          if (!c || c.cardType === 'item') continue;
          const cost = CE.getBaseCost(c);
          if (cost < bestCost) { bestCost = cost; bestIdx = i; }
        }
        return bestIdx;
      };

      let srcPile = drawPile;
      let srcIdx = pickLowestFighter(drawPile);
      if (srcIdx < 0) {
        srcPile = discardPile;
        srcIdx = pickLowestFighter(discardPile);
      }

      let added = 0;
      if (srcIdx >= 0) {
        const picked = srcPile.splice(srcIdx, 1)[0];
        if (hand.length >= 4) {
          const repIdx = hand.length - 1;
          const replaced = hand.splice(repIdx, 1)[0];
          if (replaced) srcPile.push(replaced);
          hand.splice(repIdx, 0, picked);
        } else {
          hand.push(picked);
          if (side === 'player') this.handKeys.push(Art.nextUid('hc'));
          added = 1;
        }
        if (srcPile === drawPile && drawPile.length > 1) {
          const sh = CE.shuffleWithDice(drawPile);
          drawPile.length = 0;
          drawPile.push(...sh);
        }
      }

      let minFighterCost = 999;
      hand.forEach(c => {
        if (c && c.cardType !== 'item') minFighterCost = Math.min(minFighterCost, CE.getBaseCost(c));
      });
      if (minFighterCost < 999 && minFighterCost > energy) {
        if (side === 'player') {
          this.energy = minFighterCost;
          this.maxEnergy = Math.max(this.maxEnergy, minFighterCost);
        } else {
          this.enemyEnergy = minFighterCost;
        }
      }
      return { rescued: true, added };
    }

    // ---------- Open / Close Ally Move Tray (Go Into Card → Pick Ability + Drag onto Target) ----------
    _openAllyMoveTray(slotIdx, preferredSlotId = null) {
      if (this.phase !== 'player' || this.actionBusy) return;
      const ent = this.playerSlots[slotIdx];
      if (!ent || ent.hp <= 0) return;
      SFX.playClick();
      this.selectedHandKey = null;

      if (this.openMoveAllySlot === slotIdx && !preferredSlotId) {
        // During Tutorial Step 2, keep tray open if player clicks their ally again
        if (this._tutorialStep === 1) return;
        this._closeMoveTray(true);
        return;
      }

      this.openMoveAllySlot = slotIdx;
      const used = ent.usedMoveIds || [];
      let pickId = preferredSlotId;
      if (!pickId || !CE.KIT_SLOTS[pickId]) {
        // Default to first affordable unused move with a valid target on board, then any affordable unused move
        pickId = (ent.kit || []).find(id => !used.includes(id) && CE.KIT_SLOTS[id] && (CE.KIT_SLOTS[id].cost || 1) <= this.energy && this._moveHasValidTarget(CE.KIT_SLOTS[id]))
          || (ent.kit || []).find(id => !used.includes(id) && CE.KIT_SLOTS[id] && (CE.KIT_SLOTS[id].cost || 1) <= this.energy)
          || (ent.kit || []).find(id => !used.includes(id) && CE.KIT_SLOTS[id])
          || (ent.kit && ent.kit[0])
          || 'atk_strike';
      }
      this.activeMoveSlotId = pickId;

      if (window.innerWidth >= 1024 && this.sideTab !== 'preview') {
        this.sideTab = 'preview';
        this._syncSidePanelTab();
      }
      this._renderCardPreview(this._resolveCardForEntity(ent), ent, 'player');
      const sl = CE.KIT_SLOTS[pickId];
      if (sl) {
        this._setCallout(
          `${ent.name.toUpperCase()}`,
          `Choose a Move (⚡) & Drag onto its ${sl.targetType === 'ally' ? 'Ally' : 'Enemy'} target!`,
          `${sl.icon} ${sl.name} (⚡${sl.cost || 1}): ${sl.short}`,
          'init'
        );
      }
      this._renderBoardAndHand();
      if (this._tutorialStep === 1) this._renderTutorialStep();
    }

    _closeMoveTray(rerender = true) {
      this.openMoveAllySlot = null;
      this.activeMoveSlotId = null;
      this._dragMoveState = null;
      const dock = this.container && this.container.querySelector('#handDock');
      if (dock) dock.classList.remove('is-move-tray-open');
      const tray = this.container && this.container.querySelector('#allyMoveTray');
      if (tray) {
        tray.hidden = true;
        tray.innerHTML = '';
      }
      if (rerender) {
        this._renderBoardAndHand();
        if (this._tutorialStep === 1) this._renderTutorialStep();
      }
    }

    _renderAllyMoveTray() {
      const tray = this.container && this.container.querySelector('#allyMoveTray');
      const dock = this.container && this.container.querySelector('#handDock');
      if (!tray) return;
      if (this.phase !== 'player' || this.openMoveAllySlot === null) {
        if (dock) dock.classList.remove('is-move-tray-open');
        tray.hidden = true;
        tray.innerHTML = '';
        return;
      }
      const ent = this.playerSlots[this.openMoveAllySlot];
      if (!ent || ent.hp <= 0) {
        this.openMoveAllySlot = null;
        this.activeMoveSlotId = null;
        if (dock) dock.classList.remove('is-move-tray-open');
        tray.hidden = true;
        tray.innerHTML = '';
        return;
      }

      const cardObj = this._resolveCardForEntity(ent);
      const used = ent.usedMoveIds || [];
      const kitObjs = (ent.kit || []).map(id => CE.KIT_SLOTS[id]).filter(Boolean);
      if (!this.activeMoveSlotId || !ent.kit.includes(this.activeMoveSlotId)) {
        this.activeMoveSlotId = (kitObjs[0] && kitObjs[0].id) || null;
      }
      const activeSlot = this.activeMoveSlotId ? CE.KIT_SLOTS[this.activeMoveSlotId] : null;

      const movesHtml = kitObjs.map(sl => {
        const mCost = sl.cost || 1;
        const isUsed = used.includes(sl.id);
        const lowE = mCost > this.energy;
        const hasTarget = this._moveHasValidTarget(sl);
        const canDrag = !isUsed && !lowE && hasTarget;
        const isSel = this.activeMoveSlotId === sl.id;
        const tgtTag = sl.targetType === 'ally' ? '→ ALLY' : '→ FOE';
        const stateNote = isUsed ? '✓ USED' : lowE ? `NEED ⚡${mCost}` : !hasTarget ? 'NO TARGET' : `DRAG ${tgtTag}`;
        return `
          <div class="move-card-chip tone-${sl.tone} ${isSel ? 'is-selected' : ''} ${canDrag ? 'is-draggable' : 'is-disabled'} ${isUsed ? 'is-used' : ''}"
               data-move-id="${sl.id}" title="${sl.full}">
            <div class="mcc-top">
              <span class="mcc-cost ${lowE && !isUsed ? 'is-short' : ''}">⚡${mCost}</span>
              <strong class="mcc-name">${sl.icon} ${sl.name}</strong>
              <span class="mcc-tgt is-${sl.targetType}">${stateNote}</span>
            </div>
            <div class="mcc-desc">${sl.short}</div>
          </div>
        `;
      }).join('');

      if (dock) dock.classList.add('is-move-tray-open');
      tray.hidden = false;
      tray.innerHTML = `
        <div class="amt-head">
          <div class="amt-title">
            <span class="amt-lane">S${this.openMoveAllySlot + 1}</span>
            <strong>${ent.name}</strong>
            <span class="amt-hint">${activeSlot ? `Drag a Move onto a glowing ${activeSlot.targetType === 'ally' ? 'Ally' : 'Enemy'}!` : 'Drag a Move onto a target'}</span>
          </div>
          <div class="amt-actions">
            <button class="hab-btn" id="amtInspectBtn" type="button" title="Full Card Details">i</button>
            <button class="hab-btn is-hand-back" id="amtCloseBtn" type="button" title="Return to Hand (${this.hand.length} cards)">🃏 Hand (${this.hand.length})</button>
          </div>
        </div>
        <div class="amt-moves-grid" data-move-count="${kitObjs.length}">${movesHtml}</div>
      `;

      const infoBtn = tray.querySelector('#amtInspectBtn');
      if (infoBtn && cardObj) {
        infoBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          SFX.playClick();
          this.app.openInspectModal(cardObj);
        });
      }
      const closeBtn = tray.querySelector('#amtCloseBtn');
      if (closeBtn) {
        closeBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          SFX.playClick();
          this._closeMoveTray(true);
        });
      }

      const allyIdx = this.openMoveAllySlot;
      tray.querySelectorAll('.move-card-chip').forEach(chipEl => {
        const moveId = chipEl.dataset.moveId;
        this._bindMoveChipDrag(chipEl, allyIdx, moveId);
      });
    }

    // ---------- Bind Click-and-Drag on Any Ability Chip (Move Tray, Board Chip, or Side Panel) ----------
    _bindMoveChipDrag(chipEl, allySlotIdx, slotId) {
      if (!chipEl || !slotId) return;
      const sl = CE.KIT_SLOTS[slotId];
      if (!sl) return;

      let active = false, dragging = false, pointerId = null, startX = 0, startY = 0;
      let hitTargetIdx = -1;
      let ghost = null;

      const clearDragUi = () => {
        this._dragMoveState = null;
        this.activeArrow = null;
        if (ghost) { ghost.remove(); ghost = null; }
        if (this.container) {
          this.container.querySelectorAll('.board-slot.is-drag-target-hot').forEach(el => el.classList.remove('is-drag-target-hot'));
        }
        if (!this.vfxRaf) this._tickVfx();
      };

      const forceAbort = () => {
        if (!active) return;
        active = false;
        dragging = false;
        cleanup();
        clearDragUi();
      };

      const cleanup = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        if (this._activeDragCleanup === forceAbort) this._activeDragCleanup = null;
      };

      const onMove = (e) => {
        if (!active || e.pointerId !== pointerId) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        const actor = this.playerSlots[allySlotIdx];
        if (!actor || actor.hp <= 0) { forceAbort(); return; }

        if (!dragging) {
          if (Math.hypot(dx, dy) < 8) return;
          const used = actor.usedMoveIds || [];
          const cost = sl.cost || 1;
          if (used.includes(slotId)) {
            this._setCallout('ALREADY USED', `${sl.name} was already used this turn.`, 'Pick another move or End Turn →', 'fumble');
            forceAbort();
            return;
          }
          if (cost > this.energy) {
            const eOrb = this.container && this.container.querySelector('#energyOrb');
            if (eOrb) this._pulseEl(eOrb, 'anim-pile-shake', 300);
            this._spawnOrbFloat(`Need ⚡${cost}`, 'spend');
            this._setCallout('LOW ENERGY', `${sl.name} costs ⚡${cost} (${this.energy}⚡ left)`, 'Try a ⚡1 move or hit End Turn →', 'fumble');
            forceAbort();
            return;
          }
          if (!this._moveHasValidTarget(sl)) {
            this._setCallout('NO TARGET', `No valid ${sl.targetType === 'ally' ? 'Ally' : 'Enemy'} target on board right now.`, 'Play cards from Hand or hit End Turn →', 'init');
            forceAbort();
            return;
          }
          dragging = true;
          this.openMoveAllySlot = allySlotIdx;
          this.activeMoveSlotId = slotId;
          this._dragMoveState = { actorSlotIdx: allySlotIdx, slotId, targetType: sl.targetType || 'enemy' };
          this._clearHoverTargetArrow();
          this._renderBoardAndHand();

          const mat = this.container && this.container.querySelector('#playmat');
          if (mat) {
            ghost = document.createElement('div');
            ghost.className = `dragging-move-ghost tone-${sl.tone}`;
            ghost.innerHTML = `<span class="dmg-cost">⚡${cost}</span><strong>${sl.icon} ${sl.name}</strong>`;
            mat.appendChild(ghost);
          }
        }

        const mat = this.container && this.container.querySelector('#playmat');
        if (!mat) return;
        const matR = mat.getBoundingClientRect();
        if (ghost) {
          ghost.style.left = `${e.clientX - matR.left}px`;
          ghost.style.top = `${e.clientY - matR.top}px`;
        }

        const fromEl = this._getSlotCardEl('player', allySlotIdx);
        if (!fromEl) return;
        const [ax, ay] = this._elCenterInMat(fromEl);
        let bx = e.clientX - matR.left;
        let by = e.clientY - matR.top;

        hitTargetIdx = -1;
        this.container.querySelectorAll('.board-slot.is-drag-target-hot').forEach(el => el.classList.remove('is-drag-target-hot'));
        const isAllyTarget = sl.targetType === 'ally';
        const pool = isAllyTarget ? this.playerSlots : this.enemySlots;
        const rowPrefix = isAllyTarget ? 'player' : 'enemy';

        for (let i = 0; i < 3; i++) {
          const unit = pool[i];
          if (!unit || unit.hp <= 0) continue;
          const slotEl = this.container.querySelector(`#${rowPrefix}Slot${i}`);
          if (!slotEl) continue;
          const r = slotEl.getBoundingClientRect();
          if (e.clientX >= r.left - 8 && e.clientX <= r.right + 8 && e.clientY >= r.top - 10 && e.clientY <= r.bottom + 10) {
            hitTargetIdx = i;
            slotEl.classList.add('is-drag-target-hot');
            const uEl = this._getSlotCardEl(rowPrefix, i);
            if (uEl) [bx, by] = this._elCenterInMat(uEl);
            break;
          }
        }

        const targetUnit = hitTargetIdx >= 0 ? pool[hitTargetIdx] : null;
        let color = isAllyTarget ? '#2E7A56' : '#C43E2F';
        let label = `⚡${sl.cost || 1} ${sl.name}`;
        if (targetUnit) {
          const p = CE.previewMoveOutcome(actor, targetUnit, slotId, this.stormCount, this.playerSlots);
          if (p.isSuper) color = '#D9AE42';
          label = `${p.badgeText}${p.weakMult > 1 ? ' WEAK!' : p.vulnMult > 1 ? ' VULN!' : p.execMult > 1 ? ' EXEC!' : ''}`;
        }
        this.activeArrow = { ax, ay, bx, by, color, label };
        this._resizeCanvas();
        if (!this.vfxRaf) this._tickVfx();
      };

      const finish = (e, canceled) => {
        if (!active || e.pointerId !== pointerId) return;
        active = false;
        cleanup();
        const wasDrag = dragging;
        const targetIdx = hitTargetIdx;
        dragging = false;
        hitTargetIdx = -1;
        clearDragUi();

        if (canceled) return;

        if (!wasDrag) {
          // Clicking a move selects it and highlights valid targets, reminding player to drag onto a target!
          if (this.phase !== 'player' || this.actionBusy) return;
          SFX.playClick();
          this.openMoveAllySlot = allySlotIdx;
          this.activeMoveSlotId = slotId;
          const actor = this.playerSlots[allySlotIdx];
          const used = (actor && actor.usedMoveIds) || [];
          const cost = sl.cost || 1;
          if (used.includes(slotId)) {
            this._setCallout('ALREADY USED', `${sl.name} was already used this turn.`, 'Drag another move onto a target.', 'fumble');
          } else if (cost > this.energy) {
            const eOrb = this.container && this.container.querySelector('#energyOrb');
            if (eOrb) this._pulseEl(eOrb, 'anim-pile-shake', 300);
            this._spawnOrbFloat(`Need ⚡${cost}`, 'spend');
            this._setCallout('LOW ENERGY', `${sl.name} needs ⚡${cost} (${this.energy}⚡ left)`, 'Pick a ⚡1 move or hit End Turn →', 'fumble');
          } else {
            this._setCallout(
              `${sl.icon} ${sl.name.toUpperCase()} (⚡${cost})`,
              `Click and drag this move onto a glowing ${sl.targetType === 'ally' ? 'Ally' : 'Enemy'}!`,
              sl.full,
              'init'
            );
          }
          this._renderBoardAndHand();
          return;
        }

        if (targetIdx >= 0 && this.phase === 'player' && !this.actionBusy) {
          this._executePlayerMove(allySlotIdx, slotId, targetIdx);
        } else {
          this._setCallout(
            'DROP ON TARGET',
            `Drag ${sl.name} directly onto a living ${sl.targetType === 'ally' ? 'Ally (S1–S3)' : 'Enemy (S1–S3)'}!`,
            sl.short,
            'init'
          );
          this._renderBoardAndHand();
        }
      };

      const onUp = (e) => finish(e, false);
      const onCancel = (e) => finish(e, true);

      chipEl.addEventListener('pointerdown', (e) => {
        if (this.phase !== 'player' || this.actionBusy) return;
        if (e.button !== undefined && e.button !== 0) return;
        e.stopPropagation();
        this._cleanupActiveDrag();
        active = true;
        dragging = false;
        hitTargetIdx = -1;
        pointerId = e.pointerId;
        startX = e.clientX;
        startY = e.clientY;
        this._activeDragCleanup = forceAbort;
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onCancel);
      });
      chipEl.addEventListener('click', (e) => e.stopPropagation());
    }

    _syncTurnHint() {
      const strip = this.container && this.container.querySelector('#turnHintStrip');
      if (!strip) return;
      if (this.phase === 'ended') {
        strip.textContent = 'Match complete!';
        return;
      }
      if (this.phase === 'enemy') {
        strip.textContent = 'Opponent Turn — spending ⚡ on cards & moves…';
        return;
      }
      if (this.phase === 'ready' || this.phase === 'idle') {
        strip.textContent = 'Drag cards to S1–S3 (⚡) · Click an ally to drag an Ability (⚡) onto a target';
        return;
      }
      if (this.openMoveAllySlot !== null && this.activeMoveSlotId) {
        const sl = CE.KIT_SLOTS[this.activeMoveSlotId];
        if (sl) {
          strip.textContent = `🎯 Drag ${sl.icon} ${sl.name} (⚡${sl.cost || 1}) onto a glowing ${sl.targetType === 'ally' ? 'Ally' : 'Enemy'}!`;
          return;
        }
      }
      const hasBoardFighter = this.playerSlots.some(u => u && u.hp > 0);
      const anyMoveReady = [0, 1, 2].some(i => this._allyHasAffordableMove(this.playerSlots[i]));
      if (!hasBoardFighter) {
        strip.textContent = 'Drag a Fighter from hand onto S1–S3 (costs ⚡)';
      } else if (anyMoveReady) {
        strip.textContent = `⚡${this.energy} left · Click an Ally → drag a Move onto a target`;
      } else if (this.energy > 0 && this.hand.some(c => c && CE.getBaseCost(c) <= this.energy)) {
        strip.textContent = `⚡${this.energy} left · Drag a card to S1–S3, or End Turn →`;
      } else {
        strip.textContent = '✓ Out of ⚡ · Click End Turn →';
      }
    }

    _updateTurnGuidance() {
      if (!this.container) return;
      const clashBtn = this.container.querySelector('#clashBtn');
      this._syncTurnHint();
      if (!clashBtn) return;

      const isPlayer = this.phase === 'player' && !this.actionBusy;
      const hasBoardFighter = this.playerSlots.some(u => u && u.hp > 0);
      const anyMoveReady = [0, 1, 2].some(i => this._allyHasAffordableMove(this.playerSlots[i]));
      const openLane = this.playerSlots.some(u => !u || u.hp <= 0);
      const playableHand = this.hand.some(c => {
        if (!c || CE.getBaseCost(c) > this.energy) return false;
        if (c.cardType === 'item') return this.playerSlots.some(u => u && u.hp > 0 && (u.attachedItems || []).length < 3);
        return openLane;
      });

      const shouldPulseEnd = isPlayer && hasBoardFighter && !anyMoveReady && !playableHand;
      clashBtn.classList.toggle('is-ready-pulse', shouldPulseEnd);
      clashBtn.classList.toggle('is-end-muted', isPlayer && (anyMoveReady || (!hasBoardFighter && playableHand)));
    }

    // ---------- Simplified 3-Step Interactive Tutorial ----------
    _startTutorial(force = false) {
      if (force) {
        this.app.state.tutorialSeen = false;
        this.app.saveState();
      }
      if (this.app.state.tutorialSeen || this.phase !== 'player') return;
      this._tutorialStep = 0;
      this._renderTutorialStep();
    }

    _renderTutorialStep() {
      if (!this.container) return;
      this.container.querySelectorAll('.tut-spotlight').forEach(el => el.classList.remove('tut-spotlight'));
      const bar = this.container.querySelector('#tutCoachBar');
      if (!bar) return;

      if (this._tutorialStep === null || this.phase === 'ended') {
        bar.hidden = true;
        bar.innerHTML = '';
        return;
      }

      const trayOpen = this.openMoveAllySlot !== null;
      const steps = [
        {
          badge: 'STEP 1/3',
          title: 'Drag a Fighter to S1–S3 (⚡)',
          body: 'Click and drag a fighter card from your hand onto an empty lane (costs ⚡1–⚡2).',
          target: '#handFan',
          pos: 'top',
          nextLabel: 'Next →',
        },
        {
          badge: 'STEP 2/3',
          title: trayOpen ? 'Drag a Move Onto Target (⚡)' : 'Click Ally to Open Moves (⚡)',
          body: trayOpen
            ? 'Click and drag a Move (⚡1–⚡2) from the tray below onto a glowing target!'
            : 'Click your fighter on board to open its Moves, then drag a Move onto a target!',
          target: trayOpen ? '#allyMoveTray' : '#playerRow',
          pos: 'corner',
          nextLabel: 'Next →',
        },
        {
          badge: 'STEP 3/3',
          title: 'Spend ⚡, Then End Turn →',
          body: 'Use more Moves or tap 🃏 Hand to play cards while you have ⚡. First to 3★ KOs wins!',
          target: '#clashBtn',
          pos: 'corner',
          nextLabel: 'Got it ✓',
        },
      ];

      const st = steps[this._tutorialStep];
      if (!st) {
        this._endTutorial(true);
        return;
      }

      const targetEl = this.container.querySelector(st.target);
      if (targetEl) targetEl.classList.add('tut-spotlight');

      bar.dataset.pos = st.pos;
      bar.hidden = false;
      bar.innerHTML = `
        <div class="tut-coach-head">
          <span class="tut-step-badge">${st.badge}</span>
          <button class="tut-skip-btn" id="tutSkipBtn" type="button">Skip</button>
        </div>
        <h4>${st.title}</h4>
        <p>${st.body}</p>
        <div class="tut-coach-actions">
          <button class="tut-btn is-next" id="tutNextBtn" type="button">${st.nextLabel}</button>
        </div>
      `;

      bar.querySelector('#tutSkipBtn').addEventListener('click', (e) => {
        e.stopPropagation();
        SFX.playClick();
        this._endTutorial(true);
      });
      bar.querySelector('#tutNextBtn').addEventListener('click', (e) => {
        e.stopPropagation();
        SFX.playClick();
        if (this._tutorialStep >= 2) this._endTutorial(true);
        else {
          this._tutorialStep += 1;
          this._renderTutorialStep();
        }
      });
    }

    _advanceTutorial(trigger) {
      if (this._tutorialStep === null) return;
      if (this._tutorialStep === 0 && trigger === 'deploy') {
        this._tutorialStep = 1;
        this._renderTutorialStep();
      } else if (this._tutorialStep === 1 && trigger === 'use-move') {
        this._tutorialStep = 2;
        this._renderTutorialStep();
      }
    }

    _endTutorial(markSeen = true) {
      this._tutorialStep = null;
      if (this.container) {
        this.container.querySelectorAll('.tut-spotlight').forEach(el => el.classList.remove('tut-spotlight'));
        const bar = this.container.querySelector('#tutCoachBar');
        if (bar) { bar.hidden = true; bar.innerHTML = ''; }
      }
      if (markSeen) {
        this.app.state.tutorialSeen = true;
        this.app.saveState();
      }
    }

    prepareEncounter() {
      this.abort();
      const meta = this._getCurrentMeta();
      this.meta = meta;
      this.phase = 'ready';
      this.battleStarted = false;
      this.roundNum = 1;
      this._previewTarget = null;
      this._previewSig = '';
      this.playerSlots = [null, null, null];
      this.enemySlots = [null, null, null];
      this.drawPile = this._buildPlayerDrawDeck();
      this.hand = [];
      this.handKeys = [];
      this.discardPile = [];
      this.selectedHandKey = null;
      this.openMoveAllySlot = null;
      this.activeMoveSlotId = null;
      this._dragMoveState = null;
      this._emptyClashWarnedTurn = -1;
      this._unusedEnergyWarnedTurn = -1;
      this.energy = 4;
      this.maxEnergy = 4;
      this.stormCount = 0;
      this.playerPrizes = 0;

      this.enemyDrawPile = this._buildDeckCards(meta.enemyDeckIds || CD.STARTER_DECK_IDS);
      this.enemyHand = [];
      this.enemyDiscardPile = [];
      this.enemyEnergy = 4;
      this.enemyStormCount = 0;
      this.enemyPrizes = 0;
      this.telemetry = this._freshTelemetry();
      this.turnOrderMap = {};
      this.activeTurnKey = null;
      this.hoverArrow = null;

      const banner = this.container.querySelector('#battleResultBanner');
      if (banner) banner.hidden = true;
      const logBody = this.container.querySelector('#battleLogBody');
      if (logBody) logBody.innerHTML = '';

      this._setCallout('READY', '10v10 Duel', 'Press Start Battle', '');
      this._renderBoardAndHand();

      const mat = this.container.querySelector('#playmat');
      if (!mat) return;
      const existing = mat.querySelector('.battle-ready-overlay');
      if (existing) existing.remove();

      const playerArch = this._getDominantArchetype(this.drawPile);
      const foeArch = CE.ARCHETYPES[meta.archetype] || CE.ARCHETYPES.tempo;
      const modeBadge = this.mode === 'classic' ? 'SHOWCASE 10v10' : 'CAMPAIGN 10v10';

      const overlay = document.createElement('div');
      overlay.className = 'battle-ready-overlay';
      overlay.innerHTML = `
        <div class="ready-card">
          <span class="ready-mode-badge">${modeBadge}</span>
          <h2 class="ready-title">${meta.title}</h2>
          <div class="ready-matchup">
            <span class="ready-arch-chip"><span>${playerArch.icon}</span> Your ${playerArch.shortLabel} Deck</span>
            <span class="ready-vs">VS</span>
            <span class="ready-arch-chip is-foe"><span>${foeArch.icon}</span> ${meta.deckLabel}</span>
          </div>
          <p class="ready-subcopy">Drag Cards (⚡) · Choose &amp; Drag Moves (⚡) · First to 3★ KOs</p>
          <div class="ready-btn-row">
            <button class="btn btn-primary btn-ready-start" id="startBattleBtn" type="button">⚔ Start Battle</button>
            <button class="btn btn-ghost btn-sm" id="readyTutorialBtn" type="button">📖 Tutorial</button>
          </div>
        </div>
      `;
      mat.appendChild(overlay);
      overlay.querySelector('#startBattleBtn').addEventListener('click', () => {
        SFX.playClick();
        this.startBattle();
      });
      overlay.querySelector('#readyTutorialBtn').addEventListener('click', () => {
        SFX.playClick();
        this.app.state.tutorialSeen = false;
        this.app.saveState();
        this.startBattle();
      });
    }

    async startBattle() {
      if (this.phase !== 'ready') return;
      const sid = this.sessionId;
      const mat = this.container && this.container.querySelector('#playmat');
      if (mat) {
        const overlay = mat.querySelector('.battle-ready-overlay');
        if (overlay) overlay.remove();
      }

      this.phase = 'enemy';
      this.battleStarted = false;
      this._previewTarget = null;
      this._previewSig = '';
      this._syncModeHUD();

      this._log(`═══ 10v10 DUEL: ${this.meta.title} (${this.meta.deckLabel}) ═══`, 'heading');
      this._showPhaseBanner('⚔ BATTLE START!', `${this.meta.deckLabel} · First to 3★ KOs`, 'wave', 600, sid);
      if (!(await this._sleep(180, sid))) return;

      this.battleStarted = true;
      this._syncModeHUD();

      // Opening deployment: opponent places initial frontline (no Turn 0 attacks) so player has targets right away!
      await this._runEnemyOpeningSetup(sid);
      if (sid !== this.sessionId || this._checkMatchEnd(sid)) return;
      await this._beginPlayerTurn(sid);
    }

    startNewEncounter() {
      this.prepareEncounter();
    }

    _drawCardsFor(side, n) {
      const drawPile = side === 'player' ? this.drawPile : this.enemyDrawPile;
      const hand = side === 'player' ? this.hand : this.enemyHand;
      const discard = side === 'player' ? this.discardPile : this.enemyDiscardPile;
      const maxHand = 5;
      let drawn = 0;
      let reshuffled = false;
      for (let i = 0; i < n; i++) {
        if (hand.length >= maxHand) break;
        if (drawPile.length === 0) {
          if (discard.length === 0) break;
          const shuffled = CE.shuffleWithDice(discard);
          drawPile.push(...shuffled);
          discard.length = 0;
          reshuffled = true;
          this._log(`${side === 'player' ? 'Player' : 'Opponent'} shuffled discard into draw deck (dice).`, 'info');
        }
        const c = drawPile.pop();
        if (c) {
          hand.push(c);
          if (side === 'player') this.handKeys.push(Art.nextUid('hc'));
          drawn++;
        }
      }
      return { drawn, reshuffled };
    }

    async _animateReshuffle(side, sid) {
      const discEl = this.container.querySelector(side === 'player' ? '#discardPileBadge' : '#enemyDiscardBadge');
      const drawEl = this.container.querySelector(side === 'player' ? '#drawPileBadge' : '#enemyDrawBadge');
      if (!discEl || !drawEl) return;
      this._spawnFloatNumber(drawEl, 'SHUFFLED', 'shield');
      const jobs = [];
      for (let i = 0; i < 4; i++) {
        jobs.push((async () => {
          if (i > 0 && !(await this._sleep(i * 45, sid))) return;
          const backHtml = `<div class="flying-card-back-inner ${side === 'enemy' ? 'is-enemy-back' : ''}">印</div>`;
          await this._animateElementFlight(discEl, drawEl, backHtml, {
            durationMs: 240, arcY: side === 'player' ? -50 : 34, endScale: 0.72, spinDeg: (i % 2 === 0 ? -12 : 12),
          }, sid);
        })());
      }
      await Promise.all(jobs);
      this._pulseEl(drawEl, 'anim-pile-shake', 280);
      SFX.playDiceRoll();
    }

    async _animateEnemyDraw(count, sid) {
      const drawEl = this.container.querySelector('#enemyDrawBadge');
      const fanEl = this.container.querySelector('#enemyHandFan');
      if (!drawEl || !fanEl || count <= 0) return;
      for (let k = 0; k < count; k++) {
        this._pulseEl(drawEl, 'anim-pile-pulse', 180);
        await this._animateElementFlight(drawEl, fanEl, `<div class="flying-card-back-inner is-enemy-back">印</div>`, {
          durationMs: 155, arcY: 20, endScale: 0.56, spinDeg: -6 + k * 4,
        }, sid);
        if (sid !== this.sessionId) return;
        if (k < count - 1) await this._sleep(30, sid);
      }
    }

    async _animateCardDraw(startHandIdx, count, sid) {
      if (count <= 0) return;
      const rawDrawEl = this.container.querySelector('#drawPileBadge');
      const fan = this.container.querySelector('#handFan');
      if (!fan) return;

      // When Move Tray is open, #handFan (and on mobile #drawPileBadge) is hidden — fly drawn cards into 🃏 Hand (N)!
      if (fan.offsetParent === null) {
        this._renderAllyMoveTray();
        const handBackBtn = this.container.querySelector('#amtCloseBtn');
        const fromEl = (rawDrawEl && rawDrawEl.offsetParent !== null)
          ? rawDrawEl
          : (this.openMoveAllySlot !== null ? this._getSlotCardEl('player', this.openMoveAllySlot) : handBackBtn);
        if (!fromEl || !handBackBtn) return;
        for (let k = 0; k < count; k++) {
          if (rawDrawEl && rawDrawEl.offsetParent !== null) this._pulseEl(rawDrawEl, 'anim-pile-pulse', 180);
          await this._animateElementFlight(fromEl, handBackBtn, `<div class="flying-card-back-inner">印</div>`, {
            durationMs: 210, arcY: -36, endScale: 0.42, spinDeg: -6 + k * 6,
          }, sid);
          if (sid !== this.sessionId) return;
          this._pulseEl(handBackBtn, 'anim-chip-pop', 260);
          SFX.playCardFlip();
          if (k < count - 1) await this._sleep(32, sid);
        }
        return;
      }

      if (!rawDrawEl) return;
      const handEls = Array.from(fan.querySelectorAll('.variant-hand'));
      try {
        for (let k = 0; k < count; k++) {
          const el = handEls[startHandIdx + k];
          if (el) el.style.visibility = 'hidden';
        }
        for (let k = 0; k < count; k++) {
          const el = handEls[startHandIdx + k];
          if (!el) continue;
          this._pulseEl(rawDrawEl, 'anim-pile-pulse', 200);
          const cloneWrap = el.cloneNode(true);
          cloneWrap.style.visibility = '';
          cloneWrap.style.transform = '';
          await this._animateCardFlipFlight(rawDrawEl, el, cloneWrap.outerHTML, {
            durationMs: 230, arcY: -44, startScale: 0.58, endScale: 1.0, spinDeg: -8 + k * 4, flipFromBack: true,
          }, sid);
          if (sid !== this.sessionId) return;
          el.style.visibility = '';
          this._pulseEl(el, 'anim-hand-draw-in', 210);
          SFX.playCardFlip();
          if (k < count - 1) await this._sleep(36, sid);
        }
      } finally {
        handEls.forEach(el => { if (el) el.style.visibility = ''; });
      }
    }

    // ---------- Round 1 Opening Frontline Setup (Enemy Deploys 1 Fighter, Zero Attacks Yet) ----------
    async _runEnemyOpeningSetup(sid) {
      this.phase = 'enemy';
      this.enemyEnergy = 1;
      this.enemyStormCount = 0;
      const drawRes = this._drawCardsFor('enemy', 4);
      this._ensurePlayableFighterInHand('enemy');
      this._renderBoardAndHand();
      this._setCallout('OPENING', `${this.meta.deckLabel} enters the arena…`, 'Deploying vanguard fighter.', 'init');
      await this._animateEnemyDraw(drawRes.drawn, sid);
      if (sid !== this.sessionId) return;

      let steps = 0;
      while (sid === this.sessionId && steps < 1 && this.enemyEnergy > 0) {
        steps++;
        const dec = CE.decideEnemyTurn({
          hand: this.enemyHand,
          energy: this.enemyEnergy,
          friendlySlots: this.enemySlots,
          enemySlots: this.playerSlots,
          aiLevel: (this.meta && this.meta.aiLevel) || 1,
          stormCount: this.enemyStormCount,
          allowMoves: false,
        });
        if (dec.action === 'end') break;
        if (dec.action === 'play') {
          await this._enemyDeployCard(dec.handIdx, dec.slotIdx, sid);
        } else if (dec.action === 'equip') {
          await this._enemyEquipGear(dec.handIdx, dec.slotIdx, sid);
        } else {
          break;
        }
        if (sid !== this.sessionId) return;
      }
    }

    async _enemyDeployCard(handIdx, deployIdx, sid) {
      const card = this.enemyHand[handIdx];
      if (!card || deployIdx < 0 || deployIdx > 2) return;
      if (this.enemySlots[deployIdx] && this.enemySlots[deployIdx].hp > 0) return;
      const cost = CE.getBaseCost(card);
      if (cost > this.enemyEnergy) return;

      this.enemyEnergy -= cost;
      this.enemyHand.splice(handIdx, 1);
      this.enemyStormCount++;
      const ent = CD.cardToEntity(card, 0);

      const eFan = this.container.querySelector('#enemyHandFan');
      const targetEl = this.container.querySelector(`#enemySlot${deployIdx}`);
      const tempCardEl = CR.createCardElement(card, { variant: 'hand', playable: true });
      this.enemySlots[deployIdx] = ent;

      if (eFan && targetEl) {
        await this._animateCardFlipFlight(eFan, targetEl, tempCardEl.outerHTML, {
          durationMs: 255, arcY: 22, startScale: 0.56, endScale: 1.0, flipFromBack: true,
        }, sid);
        if (sid !== this.sessionId) return;
      }
      this._renderBoardAndHand();
      const originEl = this._getSlotCardEl('enemy', deployIdx);
      if (originEl) {
        this._pulseEl(originEl, 'anim-card-deploy', 300);
        this._spawnRingVfx(originEl, (CE.ARCHETYPES[card.archetype] || {}).color || '#C43E2F', 56);
      }
      this._log(`  FOE S${deployIdx + 1}: Deployed ${card.name} (−⚡${cost})`, 'attack');
      await this._sleep(140, sid);
    }

    async _enemyEquipGear(handIdx, slotIdx, sid) {
      const itemCard = this.enemyHand[handIdx];
      const targetEnt = this.enemySlots[slotIdx];
      if (!itemCard || !targetEnt || targetEnt.hp <= 0) return;
      const cost = CE.getBaseCost(itemCard);
      if (cost > this.enemyEnergy) return;

      this.enemyEnergy -= cost;
      this.enemyHand.splice(handIdx, 1);
      this.enemyDiscardPile.push(itemCard);
      this.enemyStormCount++;

      const eFan = this.container.querySelector('#enemyHandFan');
      const targetEl = this.container.querySelector(`#enemySlot${slotIdx}`);
      const tempItemEl = CR.createCardElement(itemCard, { variant: 'hand', playable: true });
      if (eFan && targetEl) {
        await this._animateCardFlipFlight(eFan, targetEl, tempItemEl.outerHTML, {
          durationMs: 245, arcY: 20, startScale: 0.56, endScale: 0.96, flipFromBack: true,
        }, sid);
        if (sid !== this.sessionId) return;
      }

      const upRes = CE.applyItemUpgrade(targetEnt, itemCard);
      let eqReshuffled = false;
      let drawn = 0;
      if (upRes && upRes.drawCount > 0) {
        const dr = this._drawCardsFor('enemy', upRes.drawCount);
        eqReshuffled = dr.reshuffled;
        drawn = dr.drawn;
      }
      this._renderBoardAndHand();
      const cardEl = this._getSlotCardEl('enemy', slotIdx);
      if (cardEl && upRes) {
        this._pulseEl(cardEl, 'anim-card-upgrade', 400);
        this._spawnRingVfx(cardEl, '#C79A24', 66);
        CR.triggerSlotHighlight(cardEl, { name: `${itemCard.icon || '⚙'} ${itemCard.name}`, toast: upRes.detail, tone: 'gold' });
      }
      SFX.playRarityChime(3);
      this._log(`  FOE GEAR S${slotIdx + 1}: ${itemCard.name} → ${targetEnt.name} (${upRes ? upRes.detail : 'Upgraded'})`, 'attack');
      this._setCallout('FOE GEAR!', `${itemCard.icon || '⚙'} ${itemCard.name} → ${targetEnt.name}`, upRes ? upRes.detail : '', 'ability');
      if (eqReshuffled) await this._animateReshuffle('enemy', sid);
      if (drawn > 0) await this._animateEnemyDraw(drawn, sid);
      await this._sleep(180, sid);
    }

    // ---------- Opponent Full Turn (Same Rules: Spend ⚡ Pool on Plays, Gear, and Active Moves!) ----------
    async _runEnemyFullTurn(sid) {
      this.phase = 'enemy';
      this.enemyStormCount = 0;
      this.enemySlots.forEach(u => { if (u && u.hp > 0) u.resetTurnActions(); });
      this._syncModeHUD();

      const aiLevel = (this.meta && this.meta.aiLevel) || 1;
      this._showPhaseBanner('FOE TURN ⚔', `${this.meta.deckLabel}`, 'clash', 520, sid);

      // Start-of-enemy-turn Poison ticks
      let anyPoison = false;
      for (let i = 0; i < 3; i++) {
        const foe = this.enemySlots[i];
        if (!foe || foe.hp <= 0) continue;
        for (const ev of CE.triggerTurnStart(foe, 'enemy')) {
          anyPoison = true;
          const fEl = this._getSlotCardEl('enemy', i);
          if (fEl) CR.updateBattleCardHUD(fEl, foe);
          if (ev.kind === 'poison') {
            this._pulseEl(fEl, 'anim-poison-tick', 320);
            this._spawnVfxBurst(fEl, '#2E7A56', 12);
            this._spawnFloatNumber(fEl, `−${ev.amount} ☠`, 'poison');
            SFX.playPoison();
          }
          if (!(await this._sleep(190, sid))) return;
        }
      }
      if (anyPoison) {
        await this._resolvePendingKOs(sid);
        if (sid !== this.sessionId || this._checkMatchEnd(sid)) return;
      }

      const fate = CE.rollFateEnergyDie();
      this.enemyEnergy = fate.total;

      const wantDraw = Math.max(1, 4 - this.enemyHand.length);
      const drawRes = this._drawCardsFor('enemy', wantDraw);
      this._ensurePlayableFighterInHand('enemy');
      this._renderBoardAndHand();
      if (drawRes.reshuffled) {
        await this._animateReshuffle('enemy', sid);
        if (sid !== this.sessionId) return;
      }
      this._setCallout(`FOE • TURN ${this.roundNum}`, `${this.meta.deckLabel} Acting…`, `Fate d6=${fate.die} → ⚡${this.enemyEnergy} Energy`, 'init');
      await this._animateEnemyDraw(drawRes.drawn, sid);
      if (sid !== this.sessionId) return;

      let safety = 0;
      while (sid === this.sessionId && safety < 10 && this.enemyEnergy > 0) {
        safety++;
        const dec = CE.decideEnemyTurn({
          hand: this.enemyHand,
          energy: this.enemyEnergy,
          friendlySlots: this.enemySlots,
          enemySlots: this.playerSlots,
          aiLevel,
          stormCount: this.enemyStormCount,
          allowMoves: true,
        });
        if (dec.action === 'end') break;

        if (dec.action === 'play') {
          await this._enemyDeployCard(dec.handIdx, dec.slotIdx, sid);
        } else if (dec.action === 'equip') {
          await this._enemyEquipGear(dec.handIdx, dec.slotIdx, sid);
        } else if (dec.action === 'move') {
          await this._executeMoveAction('enemy', dec.actorSlotIdx, dec.slotId, dec.targetSlotIdx, sid);
        } else {
          break;
        }
        if (sid !== this.sessionId || this._checkMatchEnd(sid)) return;
        await this._sleep(160, sid);
      }
    }

    // ---------- Player Turn ----------
    async _beginPlayerTurn(sid) {
      if (sid !== this.sessionId) return;
      this.phase = 'player';
      this.actionBusy = true;
      this.selectedHandKey = null;
      this.openMoveAllySlot = null;
      this.activeMoveSlotId = null;
      this._dragMoveState = null;
      this._emptyClashWarnedTurn = -1;
      this._unusedEnergyWarnedTurn = -1;
      this.stormCount = 0;
      this.turnOrderMap = {};
      this.activeTurnKey = null;
      this.playerSlots.forEach(u => {
        if (u && u.hp > 0) u.resetTurnActions();
      });
      this.enemySlots.forEach(u => {
        if (u && u.hp > 0) u.resetTurnActions();
      });
      this._syncModeHUD();

      let fate = { die: 6, bonus: 0, total: 4 };
      let prevHandLen = 0;
      let drawRes = { drawn: 0, reshuffled: false };
      let completed = false;
      try {
        this._showPhaseBanner(`TURN ${this.roundNum}`, 'Your Turn', 'turn', 540, sid);

        // Start-of-player-turn Poison ticks only (zero automatic ability casts!)
        let anyTick = false;
        for (let i = 0; i < 3; i++) {
          const ally = this.playerSlots[i];
          if (!ally || ally.hp <= 0) continue;
          const evs = CE.triggerTurnStart(ally, 'player');
          for (const ev of evs) {
            anyTick = true;
            const aEl = this._getSlotCardEl('player', i);
            if (aEl) CR.updateBattleCardHUD(aEl, ally);
            if (ev.kind === 'poison') {
              this._pulseEl(aEl, 'anim-poison-tick', 320);
              this._spawnVfxBurst(aEl, '#2E7A56', 12);
              this._spawnFloatNumber(aEl, `−${ev.amount} ☠`, 'poison');
              SFX.playPoison();
            }
            if (!(await this._sleep(190, sid))) return;
          }
        }
        if (anyTick) {
          await this._resolvePendingKOs(sid);
          if (sid !== this.sessionId || this._checkMatchEnd(sid)) return;
        }

        fate = CE.rollFateEnergyDie();
        this.fateDie = fate.die;
        this.maxEnergy = fate.total;
        this.energy = this.maxEnergy;

        prevHandLen = this.hand.length;
        const wantDraw = Math.max(1, 4 - this.hand.length);
        drawRes = this._drawCardsFor('player', wantDraw);
        const rescue = this._ensurePlayableFighterInHand('player');
        if (rescue && rescue.added) drawRes.drawn += rescue.added;

        this._renderBoardAndHand();
        if (drawRes.reshuffled) {
          await this._animateReshuffle('player', sid);
          if (sid !== this.sessionId) return;
        }

        await this._showDice({
          mode: '1d6', d1: fate.die,
          formula: 'FATE d6',
          totalText: `⚡${this.energy}`,
          tone: fate.bonus > 0 ? 'crit' : 'init', sid,
        });
        if (sid !== this.sessionId) return;

        const eOrb = this.container.querySelector('#energyOrb');
        if (eOrb) {
          this._pulseEl(eOrb, 'anim-energy-gain', 360);
          this._spawnOrbFloat(`+⚡${this.energy}`, fate.bonus > 0 ? 'crit' : 'gain');
          if (fate.bonus > 0) this._spawnVfxBurst(eOrb, '#D9AE42', 12);
        }

        await this._animateCardDraw(prevHandLen, drawRes.drawn, sid);
        if (sid !== this.sessionId) return;
        completed = true;
      } finally {
        if (sid === this.sessionId) {
          this.actionBusy = false;
          this._syncModeHUD();
        }
      }
      if (!completed || sid !== this.sessionId) return;

      const hasAllies = this.playerSlots.some(u => u && u.hp > 0);
      this._setCallout(
        `TURN ${this.roundNum}`,
        `Fate d6=${fate.die} → ⚡${this.energy} Energy`,
        hasAllies
          ? 'Drag cards to S1–S3, or click an Ally to choose & drag an Ability!'
          : 'Click & drag a Fighter from hand onto S1–S3!',
        fate.bonus > 0 ? 'crit' : ''
      );
      this._log(`— Turn ${this.roundNum}: Fate d6=${fate.die} → ⚡${this.energy}, Hand=${this.hand.length} —`, 'info');
      this._recordTelemetry();
      this._updateTurnGuidance();

      if (this.roundNum === 1 && !this.app.state.tutorialSeen) {
        this._startTutorial(false);
      }
    }

    // ---------- Drag-Deploy Fighter to Specific Empty Slot (Costs ⚡, Zero Free Blast) ----------
    async _playHandCardToSlot(handIdx, slotIdx, opts = {}) {
      if (this.phase !== 'player' || this.actionBusy) return;
      const card = this.hand[handIdx];
      if (!card) return;
      if (card.cardType === 'item') return this._equipItemToSlot(handIdx, slotIdx, opts);

      if (slotIdx < 0 || slotIdx > 2 || (this.playerSlots[slotIdx] && this.playerSlots[slotIdx].hp > 0)) {
        this._setCallout('LANE OCCUPIED', 'Drag Fighter onto an empty S1–S3 slot!', 'Each lane holds 1 Fighter.', 'fumble');
        return;
      }

      const cost = CE.getBaseCost(card);
      if (cost > this.energy) {
        const eOrb = this.container.querySelector('#energyOrb');
        if (eOrb) this._pulseEl(eOrb, 'anim-pile-shake', 300);
        this._spawnOrbFloat(`Need ⚡${cost}`, 'spend');
        this._setCallout('LOW ENERGY', `${card.name} costs ⚡${cost} (${this.energy}⚡ left)`, 'Use ⚡1 cards/moves or hit End Turn →', 'fumble');
        return;
      }

      const sid = this.sessionId;
      this.actionBusy = true;
      const clashBtnPre = this.container.querySelector('#clashBtn');
      if (clashBtnPre) clashBtnPre.disabled = true;

      try {
        const fan = this.container.querySelector('#handFan');
        const handEl = fan ? fan.querySelectorAll('.variant-hand')[handIdx] : null;
        const targetSlotEl = this.container.querySelector(`#playerSlot${slotIdx}`);
        const arch = CE.ARCHETYPES[card.archetype] || CE.ARCHETYPES.tempo;
        let ghostHtml = `<div class="flying-card-back-inner">印</div>`;
        let handW = 98, handH = 123;
        if (handEl) {
          const cloned = handEl.cloneNode(true);
          cloned.style.visibility = '';
          cloned.style.transform = '';
          ghostHtml = cloned.outerHTML;
          handW = handEl.offsetWidth || 98;
          handH = handEl.offsetHeight || 123;
        }
        const fromSource = opts.fromRect || handEl;

        const eOrb = this.container.querySelector('#energyOrb');
        if (eOrb) {
          this._pulseEl(eOrb, 'anim-energy-spend', 280);
          this._spawnOrbFloat(`−⚡${cost}`, 'spend');
        }

        if (fromSource && targetSlotEl) {
          if (handEl) handEl.style.visibility = 'hidden';
          await this._animateElementFlight(fromSource, targetSlotEl, ghostHtml, {
            durationMs: 255, arcY: -50, endScale: 1.04, pitchX: -16, spinDeg: (slotIdx - 1) * 5,
            sizeW: handW, sizeH: handH,
          }, sid);
          if (sid !== this.sessionId) return;
        }

        this.energy -= cost;
        this.hand.splice(handIdx, 1);
        this.handKeys.splice(handIdx, 1);
        this.stormCount++;

        const flair = (this.app.state.flair && this.app.state.flair[card.id]) || 0;
        const eqId = this.app.state.equippedItems && this.app.state.equippedItems[card.id];
        const eqItem = eqId ? CD.CARD_BY_ID[eqId] : null;
        const incomingEnt = CD.cardToEntity(card, flair, eqItem);
        this.playerSlots[slotIdx] = incomingEnt;

        SFX.playRarityChime(card.rarityTier >= 4 ? 3 : 2);
        // Automatically open the newly deployed fighter's Move Tray if the player still has ⚡ to use an ability!
        if (this._allyHasAffordableMove(incomingEnt)) {
          this.openMoveAllySlot = slotIdx;
          const firstAffordable = (incomingEnt.kit || []).find(id => CE.KIT_SLOTS[id] && (CE.KIT_SLOTS[id].cost || 1) <= this.energy);
          this.activeMoveSlotId = firstAffordable || incomingEnt.kit[0] || null;
        }
        this._renderBoardAndHand();

        const originEl = this._getSlotCardEl('player', slotIdx);
        if (originEl) {
          const slotWrap = this.container.querySelector(`#playerSlot${slotIdx}`);
          if (slotWrap) this._pulseEl(slotWrap, 'is-slot-landed', 340);
          this._pulseEl(originEl, 'anim-card-deploy', 320);
          this._spawnRingVfx(originEl, arch.color, 64);
          this._spawnVfxBurst(originEl, arch.color, 12);
        }

        this._recordTelemetry();
        this._log(`✦ S${slotIdx + 1}: Deployed ${card.name} (−⚡${cost})`, 'win');
        this._setCallout(
          'DEPLOYED!',
          `${card.name} → S${slotIdx + 1} (−⚡${cost})`,
          this.energy > 0
            ? 'Now drag one of its Moves onto a target, or drag more cards!'
            : 'Out of ⚡ Energy — click End Turn →',
          'ability'
        );

        if (this._tutorialStep === 0) this._advanceTutorial('deploy');
      } finally {
        this.selectedHandKey = null;
        this.actionBusy = false;
        this._syncModeHUD();
        this._updateTurnGuidance();
      }
    }

    // ---------- Drag Gear Card onto Specific Living Ally (Costs ⚡) ----------
    async _equipItemToSlot(handIdx, targetSlotIdx, opts = {}) {
      if (this.phase !== 'player' || this.actionBusy) return;
      const itemCard = this.hand[handIdx];
      if (!itemCard || itemCard.cardType !== 'item') return;

      const validAlly = (i) => i >= 0 && i < 3 && this.playerSlots[i] && this.playerSlots[i].hp > 0 && (this.playerSlots[i].attachedItems || []).length < 3;
      if (!validAlly(targetSlotIdx)) {
        this._setCallout('DRAG TO ALLY', 'Drag Gear directly onto a living Ally (max 3 Gear)!', itemCard.shortEffect || '', 'fumble');
        return;
      }

      const cost = CE.getBaseCost(itemCard);
      if (cost > this.energy) {
        const eOrb = this.container.querySelector('#energyOrb');
        if (eOrb) this._pulseEl(eOrb, 'anim-pile-shake', 300);
        this._spawnOrbFloat(`Need ⚡${cost}`, 'spend');
        this._setCallout('LOW ENERGY', `${itemCard.name} costs ⚡${cost} (${this.energy}⚡ left)`, 'Hit End Turn → when done.', 'fumble');
        return;
      }

      const sid = this.sessionId;
      this.actionBusy = true;
      const cbPre = this.container.querySelector('#clashBtn');
      if (cbPre) cbPre.disabled = true;

      try {
        const tIdx = targetSlotIdx;
        const targetEnt = this.playerSlots[tIdx];
        const fan = this.container.querySelector('#handFan');
        const handEl = fan ? fan.querySelectorAll('.variant-hand')[handIdx] : null;
        const targetSlotEl = this.container.querySelector(`#playerSlot${tIdx}`);
        const fromSource = opts.fromRect || handEl;
        let ghostHtml = `<div class="flying-card-back-inner">⚙</div>`;
        let handW = 92, handH = 116;
        if (handEl) {
          const cloned = handEl.cloneNode(true);
          cloned.style.visibility = '';
          cloned.style.transform = '';
          ghostHtml = cloned.outerHTML;
          handW = handEl.offsetWidth || 92;
          handH = handEl.offsetHeight || 116;
        }

        const eOrb = this.container.querySelector('#energyOrb');
        if (eOrb) {
          this._pulseEl(eOrb, 'anim-energy-spend', 280);
          this._spawnOrbFloat(`−⚡${cost}`, 'spend');
        }

        if (fromSource && targetSlotEl) {
          if (handEl) handEl.style.visibility = 'hidden';
          await this._animateElementFlight(fromSource, targetSlotEl, ghostHtml, {
            durationMs: 250, arcY: -48, endScale: 0.88, pitchX: -14, spinDeg: (tIdx - 1) * 6,
            sizeW: handW, sizeH: handH,
          }, sid);
          if (sid !== this.sessionId) return;
        }

        this.energy -= cost;
        this.hand.splice(handIdx, 1);
        this.handKeys.splice(handIdx, 1);
        this.discardPile.push(itemCard);
        this.stormCount++;
        this.telemetry.upgradesApplied = (this.telemetry.upgradesApplied || 0) + 1;

        const prevHandLen = this.hand.length;
        const upRes = CE.applyItemUpgrade(targetEnt, itemCard);
        let drewReshuffled = false;
        let drawn = 0;
        if (upRes && upRes.drawCount > 0) {
          const dr = this._drawCardsFor('player', upRes.drawCount);
          drewReshuffled = dr.reshuffled;
          drawn = dr.drawn;
        }

        SFX.playRarityChime(upRes && (upRes.grantedSlot || upRes.overclocked) ? 5 : 4);
        this._renderBoardAndHand();

        const cardEl = this._getSlotCardEl('player', tIdx);
        if (cardEl && upRes) {
          this._pulseEl(cardEl, 'anim-card-upgrade', 440);
          this._spawnRingVfx(cardEl, '#C79A24', 74);
          this._spawnVfxBurst(cardEl, '#D9AE42', 16);
          CR.triggerSlotHighlight(cardEl, { name: `${itemCard.icon || '⚙'} ${itemCard.name}`, toast: upRes.detail, tone: 'gold' });
          if (upRes.statDeltas.atk) this._spawnFloatNumber(cardEl, `+${upRes.statDeltas.atk} ATK`, 'crit');
          if (upRes.shieldAdded) this._spawnFloatNumber(cardEl, `+${upRes.shieldAdded} ⛨`, 'shield');
          if (upRes.healed) this._spawnFloatNumber(cardEl, `+${upRes.healed} HP`, 'heal');
          if (upRes.grantedSlot) this._spawnFloatNumber(cardEl, `+${upRes.grantedSlot.name.split(' ')[0]}!`, 'gold');
        }

        if (drewReshuffled) {
          await this._animateReshuffle('player', sid);
          if (sid !== this.sessionId) return;
        }
        if (drawn > 0) {
          await this._animateCardDraw(prevHandLen, drawn, sid);
          if (sid !== this.sessionId) return;
        }

        if (upRes && upRes.grantedSlot && this._allyHasAffordableMove(targetEnt)) {
          const gSlot = upRes.grantedSlot;
          const canUseGranted = (gSlot.cost || 1) <= this.energy && this._moveHasValidTarget(gSlot) && !(targetEnt.usedMoveIds || []).includes(gSlot.id);
          this.openMoveAllySlot = tIdx;
          this.activeMoveSlotId = canUseGranted
            ? gSlot.id
            : (targetEnt.kit || []).find(id => !(targetEnt.usedMoveIds || []).includes(id) && CE.KIT_SLOTS[id] && (CE.KIT_SLOTS[id].cost || 1) <= this.energy && this._moveHasValidTarget(CE.KIT_SLOTS[id])) || gSlot.id;
          this._renderBoardAndHand();
        }

        this._recordTelemetry();
        this._log(`⚙ GEAR S${tIdx + 1}: ${itemCard.name} → ${targetEnt.name} (−⚡${cost} · ${upRes ? upRes.detail : 'Upgraded'})`, 'win');
        this._setCallout(
          'GEAR EQUIPPED! ⚙',
          `${itemCard.icon || '⚙'} ${itemCard.name} → ${targetEnt.name}`,
          upRes ? upRes.detail : '',
          'crit'
        );
      } finally {
        this.selectedHandKey = null;
        this.actionBusy = false;
        this._syncModeHUD();
        this._updateTurnGuidance();
      }
    }

    // ---------- Execute Active Ability / Move (Shared by Player Drag-Target & Opponent AI) ----------
    async _executeMoveAction(side, actorSlotIdx, slotId, targetSlotIdx, sid) {
      const friendly = side === 'player' ? this.playerSlots : this.enemySlots;
      const foes = side === 'player' ? this.enemySlots : this.playerSlots;
      const foeSide = side === 'player' ? 'enemy' : 'player';
      const actor = friendly[actorSlotIdx];
      const slotObj = CE.KIT_SLOTS[slotId];
      if (!actor || actor.hp <= 0 || !slotObj) return;

      const cost = slotObj.cost || 1;
      if (side === 'player') {
        if (cost > this.energy) return;
        this.energy -= cost;
        this.stormCount++;
        const eOrb = this.container.querySelector('#energyOrb');
        if (eOrb) {
          this._pulseEl(eOrb, 'anim-energy-spend', 260);
          this._spawnOrbFloat(`−⚡${cost}`, 'spend');
        }
      } else {
        if (cost > this.enemyEnergy) return;
        this.enemyEnergy -= cost;
        this.enemyStormCount++;
      }

      actor.usedMoveIds = Array.isArray(actor.usedMoveIds) ? actor.usedMoveIds : [];
      if (!actor.usedMoveIds.includes(slotId)) actor.usedMoveIds.push(slotId);
      if (!this._allyHasAnyUnusedMove(actor)) actor.hasAttacked = true;

      const matEl = this.container.querySelector('#playmat');
      if (matEl) matEl.classList.add('has-active-turn');
      const actingCard = this._getSlotCardEl(side, actorSlotIdx);
      if (actingCard) actingCard.classList.add('is-turn-active');

      // Branch A: Non-2d6 Targeted Skill (Buff, Shield, Heal, Poison/Burn Tech, Draw, Surge)
      if (!CE.isAttackMove(slotObj)) {
        const prevHandLen = side === 'player' ? this.hand.length : this.enemyHand.length;
        let drewReshuffled = false;
        const ev = CE.executeTargetedSkill({
          actor,
          slotId,
          actorSlotIdx,
          targetSlotIdx,
          friendlySlots: friendly,
          enemySlots: foes,
          drawFn: (k) => {
            const r = this._drawCardsFor(side, k);
            drewReshuffled = drewReshuffled || r.reshuffled;
            return r.drawn;
          },
          grantEnergyFn: (e) => {
            if (side === 'player') this.energy += e;
            else this.enemyEnergy += e;
          },
        });

        if (actingCard) {
          CR.triggerSlotHighlight(actingCard, { slotId, name: `${slotObj.name} (⚡${cost})`, toast: ev.detail, tone: ev.tone });
          this._spawnRingVfx(actingCard, (CE.ARCHETYPES[actor.archetype] || {}).color || '#2B5B9E', 58);
        }
        SFX.playRarityChime(3);
        await this._animatePlaySlotVfx(ev, side, actorSlotIdx, actingCard, sid);
        if (sid !== this.sessionId) return;

        if (side === 'player' && ev.energyGain > 0) {
          const eOrb = this.container.querySelector('#energyOrb');
          if (eOrb) {
            this._pulseEl(eOrb, 'anim-energy-gain', 360);
            this._spawnOrbFloat(`+⚡${ev.energyGain}!`, 'crit');
          }
        }

        if (drewReshuffled) {
          await this._animateReshuffle(side, sid);
          if (sid !== this.sessionId) return;
        }
        if (ev.drawnCount > 0) {
          if (side === 'player') await this._animateCardDraw(prevHandLen, ev.drawnCount, sid);
          else await this._animateEnemyDraw(ev.drawnCount, sid);
          if (sid !== this.sessionId) return;
        }

        this._setCallout(
          `${side === 'player' ? 'ALLY' : 'FOE'} • ⚡${cost}`,
          `${actor.name} used ${slotObj.name}!`,
          ev.detail,
          'ability'
        );
        this._log(`[R${this.roundNum}] ${actor.name} → ${slotObj.name} (⚡${cost}): ${ev.detail}`, side === 'player' ? 'win' : 'attack');

        await this._resolvePendingKOs(sid);
        if (actingCard) actingCard.classList.remove('is-turn-active');
        if (matEl) matEl.classList.remove('has-active-turn');
        this._renderBoardAndHand();
        return;
      }

      // Branch B: 2d6 Targeted Attack Move
      const tIdx = (targetSlotIdx >= 0 && foes[targetSlotIdx] && foes[targetSlotIdx].hp > 0)
        ? targetSlotIdx
        : CE.pickTargetSlot(actorSlotIdx, foes);
      if (tIdx < 0) {
        if (actingCard) actingCard.classList.remove('is-turn-active');
        if (matEl) matEl.classList.remove('has-active-turn');
        return;
      }
      const defender = foes[tIdx];
      const atkEl = this._getSlotCardEl(side, actorSlotIdx);
      const defEl = this._getSlotCardEl(foeSide, tIdx);
      const stormNow = side === 'player' ? this.stormCount : this.enemyStormCount;

      const res = CE.resolveAttack(actor, defender, side, foeSide, {
        slotId,
        stormCount: stormNow,
        friendlySlots: friendly,
        enemySlots: foes,
      });

      if (res.selfShieldGained > 0 && atkEl) {
        CR.updateBattleCardHUD(atkEl, actor);
        this._spawnRingVfx(atkEl, '#2B5B9E', 56);
        this._spawnFloatNumber(atkEl, `+${res.selfShieldGained} ⛨`, 'shield');
      }

      await this._showDice({
        mode: '2d6', d1: res.roll.d1, d2: res.roll.d2,
        formula: `${res.loadedBonus > 0 ? `2d6+${res.loadedBonus}` : '2d6'} ${res.evalRoll.label} ×${res.evalRoll.mult}`,
        totalText: String(res.effectiveTotal),
        tone: res.evalRoll.tone, sid,
      });
      if (sid !== this.sessionId) return;

      const hitsLbl = res.hitsDetail.length > 1 ? ` (${res.hitsDetail.length} hits)` : '';
      this._setCallout(
        `${side === 'player' ? 'ALLY' : 'FOE'} • ⚡${cost}`,
        `${actor.name} → ${defender.name}: ${res.totalDamage} DMG${hitsLbl}`,
        `${res.atkSlot.name} · 2d6=${res.effectiveTotal} ${res.evalRoll.label} (×${res.evalRoll.mult})${res.weakMult > 1 ? ' · WEAK ×1.5' : ''}${res.vulnMult > 1 ? ' · VULN ×1.4' : ''}${res.execMult > 1 ? ` · EXEC ×${res.execMult}` : ''}`,
        res.evalRoll.tone === 'crit' ? 'crit' : res.weakMult > 1 || res.vulnMult > 1 || res.execMult > 1 ? 'super' : ''
      );
      this._log(`[R${this.roundNum}] ${actor.name} → ${defender.name} (${res.atkSlot.name} ⚡${cost}${hitsLbl}, 2d6=${res.effectiveTotal}) ${res.totalDamage} dmg`, res.evalRoll.isCrit ? 'win' : 'attack');

      if (res.evalRoll.isFumble && atkEl) {
        this._pulseEl(atkEl, 'anim-fumble', 280);
        this._spawnFloatNumber(atkEl, 'FUMBLE ×0.5', 'poison');
      } else if (res.evalRoll.isCrit && atkEl) {
        this._pulseEl(atkEl, 'anim-crit-charge', 210);
        this._spawnRingVfx(atkEl, '#D9AE42', 64);
        if (!(await this._sleep(100, sid))) return;
      }

      if (atkEl) CR.triggerSlotHighlight(atkEl, { slotId, name: res.atkSlot.name, toast: `⚡${cost}`, tone: res.atkSlot.tone });

      const archColor = (CE.ARCHETYPES[actor.archetype] || {}).color || '#C43E2F';
      await this._animateProceduralAttack(atkEl, defEl, {
        isMagic: res.atkSlot.isMagic, isCrit: res.evalRoll.isCrit, color: archColor,
        moveName: res.hitsDetail.length > 1 ? `${res.atkSlot.name} ×${res.hitsDetail.length}` : res.atkSlot.name,
        hits: res.hitsDetail.length,
      }, sid);
      if (sid !== this.sessionId) return;

      if (res.weakMult > 1 && defEl) this._spawnFloatNumber(defEl, 'WEAK ×1.5!', 'crit');
      if (res.totalShieldAbsorbed > 0 && defEl) {
        this._spawnRingVfx(defEl, '#2B5B9E', 54);
        this._spawnFloatNumber(defEl, `⛨ −${res.totalShieldAbsorbed}`, 'shield');
      }
      this._spawnFloatNumber(defEl, `${res.evalRoll.isCrit ? '★ ' : ''}−${res.totalDamage}`, res.evalRoll.isCrit ? 'crit' : 'dmg');
      if (res.poisonAdded > 0 && defEl) this._spawnFloatNumber(defEl, `+${res.poisonAdded} ☠`, 'poison');
      if (res.burnAdded > 0 && defEl) this._spawnFloatNumber(defEl, `+${res.burnAdded} 🔥`, 'crit');

      if ((res.healTotal > 0 || res.shieldFromOverhealTotal > 0) && atkEl && defEl) {
        this._launchProjectile(defEl, atkEl, { color: '#2E7A56', coreColor: '#D4F5DF', radius: 6, durationMs: 185 }, sid);
        this._pulseEl(atkEl, 'anim-heal-pulse', 300);
        const drainTxt = res.healTotal > 0 && res.shieldFromOverhealTotal > 0
          ? `+${res.healTotal}HP +${res.shieldFromOverhealTotal}⛨`
          : res.shieldFromOverhealTotal > 0
            ? `+${res.shieldFromOverhealTotal} ⛨`
            : `+${res.healTotal} HP`;
        this._spawnFloatNumber(atkEl, drainTxt, res.healTotal > 0 ? 'heal' : 'shield');
      }
      if (res.allyHealInfo) {
        const hEl = this._getSlotCardEl(side, res.allyHealInfo.slotIdx);
        if (hEl) {
          CR.updateBattleCardHUD(hEl, friendly[res.allyHealInfo.slotIdx]);
          this._pulseEl(hEl, 'anim-heal-pulse', 300);
          const ah = res.allyHealInfo;
          const allyTxt = ah.healed > 0 && ah.shielded > 0
            ? `+${ah.healed}HP +${ah.shielded}⛨`
            : ah.shielded > 0
              ? `+${ah.shielded} ⛨`
              : `+${ah.healed} HP`;
          this._spawnFloatNumber(hEl, allyTxt, ah.healed > 0 ? 'heal' : 'shield');
        }
      }
      if (res.poisonSplashHits && res.poisonSplashHits.length) {
        res.poisonSplashHits.forEach(ps => {
          const sEl = this._getSlotCardEl(foeSide, ps.slotIdx);
          if (sEl) {
            CR.updateBattleCardHUD(sEl, foes[ps.slotIdx]);
            this._spawnVfxBurst(sEl, '#2E7A56', 10);
            this._spawnFloatNumber(sEl, `+${ps.add} ☠`, 'poison');
          }
        });
      }
      if (res.splashHits && res.splashHits.length) {
        res.splashHits.forEach(sh => {
          const sEl = this._getSlotCardEl(foeSide, sh.slotIdx);
          if (sEl) {
            CR.updateBattleCardHUD(sEl, foes[sh.slotIdx]);
            this._spawnVfxBurst(sEl, '#C43E2F', 10);
            this._spawnFloatNumber(sEl, `SPLASH −${sh.dmg}`, 'crit');
          }
        });
      }
      if (res.supernovaHit && defEl) {
        this._spawnRingVfx(defEl, '#C43E2F', 84);
        this._spawnVfxBurst(defEl, '#FF7B29', 20);
        this._pulseEl(defEl, 'anim-hit-shake', 280);
        this._spawnFloatNumber(defEl, `SUPERNOVA −${res.supernovaHit.dmg}!`, 'crit');
        CR.updateBattleCardHUD(defEl, defender);
      }

      if (res.instantEnergyGain > 0) {
        if (side === 'player') {
          this.energy += res.instantEnergyGain;
          const eOrb = this.container.querySelector('#energyOrb');
          if (eOrb) {
            this._pulseEl(eOrb, 'anim-energy-gain', 340);
            this._spawnOrbFloat(`+${res.instantEnergyGain}⚡`, 'crit');
          }
        } else {
          this.enemyEnergy += res.instantEnergyGain;
        }
      }

      if (res.drawCount > 0) {
        const prevLen = side === 'player' ? this.hand.length : this.enemyHand.length;
        const dr = this._drawCardsFor(side, res.drawCount);
        this._renderBoardAndHand();
        if (dr.reshuffled) await this._animateReshuffle(side, sid);
        if (dr.drawn > 0) {
          if (side === 'player') await this._animateCardDraw(prevLen, dr.drawn, sid);
          else await this._animateEnemyDraw(dr.drawn, sid);
        }
        if (sid !== this.sessionId) return;
      }

      if (atkEl) CR.updateBattleCardHUD(atkEl, actor);
      if (defEl) CR.updateBattleCardHUD(defEl, defender);

      for (const abEv of res.abilityEvents) {
        const evEl = abEv.side === side ? atkEl : defEl;
        if (evEl) CR.triggerSlotHighlight(evEl, { slotId: abEv.slotId, name: abEv.name, toast: abEv.toast, tone: abEv.tone });
        this._log(`  ✦ ${abEv.actor.name}: ${abEv.summary}`, 'trait');
      }
      if (res.abilityEvents.length && !(await this._sleep(160, sid))) return;

      if (res.koPoisonSpreads && res.koPoisonSpreads.length) {
        res.koPoisonSpreads.forEach(sp => {
          const sEl = this._getSlotCardEl(foeSide, sp.slotIdx);
          if (sEl) {
            CR.updateBattleCardHUD(sEl, foes[sp.slotIdx]);
            this._spawnFloatNumber(sEl, `SPREAD +${sp.add}☠`, 'poison');
          }
        });
      }

      await this._resolvePendingKOs(sid);
      if (actingCard) actingCard.classList.remove('is-turn-active');
      if (matEl) matEl.classList.remove('has-active-turn');
      this._renderBoardAndHand();
    }

    async _executePlayerMove(allySlotIdx, slotId, targetSlotIdx) {
      if (this.phase !== 'player' || this.actionBusy) return;
      const actor = this.playerSlots[allySlotIdx];
      const sl = CE.KIT_SLOTS[slotId];
      if (!actor || actor.hp <= 0 || !sl) return;
      if ((actor.usedMoveIds || []).includes(slotId)) return;
      if ((sl.cost || 1) > this.energy) return;

      const targetPool = sl.targetType === 'ally' ? this.playerSlots : this.enemySlots;
      const targetEnt = targetPool[targetSlotIdx];
      if (!targetEnt || targetEnt.hp <= 0) return;

      const sid = this.sessionId;
      this.actionBusy = true;
      this._dragMoveState = null;
      this._clearHoverTargetArrow();
      this._syncModeHUD();

      try {
        await this._executeMoveAction('player', allySlotIdx, slotId, targetSlotIdx, sid);
        if (sid !== this.sessionId || this._checkMatchEnd(sid)) return;
        this._recordTelemetry();

        // Advance selection to next affordable unused move WITH a valid target on board, or return to Hand
        const nextMove = (actor.hp > 0)
          ? (actor.kit || []).find(id => !(actor.usedMoveIds || []).includes(id) && CE.KIT_SLOTS[id] && (CE.KIT_SLOTS[id].cost || 1) <= this.energy && this._moveHasValidTarget(CE.KIT_SLOTS[id]))
          : null;
        if (nextMove) {
          this.openMoveAllySlot = allySlotIdx;
          this.activeMoveSlotId = nextMove;
        } else {
          this.openMoveAllySlot = null;
          this.activeMoveSlotId = null;
        }
        this._renderBoardAndHand();
        if (this._tutorialStep === 1) this._advanceTutorial('use-move');
      } finally {
        if (sid === this.sessionId) {
          this.actionBusy = false;
          this._syncModeHUD();
          this._updateTurnGuidance();
        }
      }
    }

    async _animatePlaySlotVfx(ev, side, slotIdx, originEl, sid) {
      const foeSide = side === 'player' ? 'enemy' : 'player';
      for (const h of (ev.allySlotsHit || [])) {
        const aEl = this._getSlotCardEl(side, h.slotIdx);
        if (!aEl) continue;
        if (originEl && aEl !== originEl) {
          await this._launchProjectile(originEl, aEl, { color: '#2E7A56', coreColor: '#E4FBF0', radius: 7, durationMs: 180 }, sid);
          if (sid !== this.sessionId) return;
        }
        CR.updateBattleCardHUD(aEl, (side === 'player' ? this.playerSlots : this.enemySlots)[h.slotIdx]);
        if (h.kind === 'shield') {
          this._spawnRingVfx(aEl, '#2B5B9E', h.doubled ? 80 : 58);
          this._pulseEl(aEl, 'anim-shield-up', 360);
          this._spawnFloatNumber(aEl, h.doubled ? `×2! +${h.amount}⛨` : `+${h.amount}⛨`, 'shield');
        } else if (h.kind === 'heal') {
          this._pulseEl(aEl, 'anim-heal-pulse', 360);
          this._spawnFloatNumber(aEl, `+${h.amount} HP`, 'heal');
        } else if (h.kind === 'atk') {
          this._pulseEl(aEl, 'anim-stat-buff', 340);
          this._spawnFloatNumber(aEl, `+${h.amount} ATK`, 'heal');
        } else if (h.kind === 'hpCost') {
          this._pulseEl(aEl, 'anim-hit-shake', 220);
          this._spawnFloatNumber(aEl, `−${h.amount} HP`, 'poison');
        }
      }

      if (ev.poisonDeltas && ev.poisonDeltas.length) {
        const jobs = ev.poisonDeltas.map(async (pd) => {
          const fEl = this._getSlotCardEl(foeSide, pd.slotIdx);
          if (!fEl) return;
          if (originEl) await this._launchProjectile(originEl, fEl, { color: '#2E7A56', coreColor: '#BDF0CE', radius: pd.doubled ? 10 : 7, durationMs: 210 }, sid);
          if (sid !== this.sessionId) return;
          CR.updateBattleCardHUD(fEl, (foeSide === 'enemy' ? this.enemySlots : this.playerSlots)[pd.slotIdx]);
          this._spawnVfxBurst(fEl, '#2E7A56', pd.doubled ? 20 : 12);
          this._spawnRingVfx(fEl, '#2E7A56', pd.doubled ? 76 : 52);
          this._pulseEl(fEl, 'anim-poison-tick', 320);
          this._spawnFloatNumber(fEl, pd.doubled ? `×2! ☠${pd.total}` : `+${pd.add} ☠`, 'poison');
        });
        await Promise.all(jobs);
        if (sid !== this.sessionId) return;
        SFX.playPoison();
      }

      if (ev.burnDeltas && ev.burnDeltas.length) {
        ev.burnDeltas.forEach(bd => {
          const fEl = this._getSlotCardEl(foeSide, bd.slotIdx);
          if (!fEl) return;
          CR.updateBattleCardHUD(fEl, (foeSide === 'enemy' ? this.enemySlots : this.playerSlots)[bd.slotIdx]);
          this._spawnVfxBurst(fEl, '#C43E2F', 14);
          this._spawnFloatNumber(fEl, `+${bd.add} 🔥`, 'crit');
        });
      }

      if (ev.vulnSlotIdx >= 0) {
        const fEl = this._getSlotCardEl(foeSide, ev.vulnSlotIdx);
        if (fEl) {
          this._spawnRingVfx(fEl, '#C43E2F', 64);
          this._spawnFloatNumber(fEl, 'VULN ×1.4!', 'crit');
          CR.updateBattleCardHUD(fEl, (foeSide === 'enemy' ? this.enemySlots : this.playerSlots)[ev.vulnSlotIdx]);
        }
      }

      if (ev.instantHits && ev.instantHits.length) {
        const jobs = ev.instantHits.map(async (ih) => {
          const fEl = this._getSlotCardEl(foeSide, ih.targetSlotIdx);
          if (!fEl) return;
          if (originEl) await this._launchProjectile(originEl, fEl, { color: ih.isMagic ? '#C43E2F' : '#1D6F63', coreColor: '#FFD670', radius: 9, durationMs: 210 }, sid);
          if (sid !== this.sessionId) return;
          this._spawnSlashVfx(...this._elCenterInMat(fEl), 0.3, ih.isMagic, '#C43E2F');
          this._spawnVfxBurst(fEl, '#C43E2F', 16);
          this._pulseEl(fEl, 'anim-hit-shake', 250);
          this._spawnFloatNumber(fEl, `−${ih.dmg}`, 'crit');
          CR.updateBattleCardHUD(fEl, (foeSide === 'enemy' ? this.enemySlots : this.playerSlots)[ih.targetSlotIdx]);
        });
        await Promise.all(jobs);
        if (sid !== this.sessionId) return;
        SFX.playHit(true, true);
      }
    }

    // ---------- End Player Turn → Opponent Turn & Round-End Status Ticks ----------
    async endPlayerTurn() {
      if (this.actionBusy || this.phase !== 'player') return;
      this._cleanupActiveDrag();
      this._clearHoverTargetArrow();
      this.selectedHandKey = null;
      this._closeMoveTray(false);

      const sid = this.sessionId;
      this.phase = 'enemy';
      this._syncModeHUD();
      this._renderBoardAndHand();

      await this._runEnemyFullTurn(sid);
      if (sid !== this.sessionId || this._checkMatchEnd(sid)) return;

      // End-of-Round Ticks (Burn damage, Vulnerable decay, Shield decay unless Barricade!)
      const endEvents = [
        ...CE.triggerRoundEnd(this.enemySlots, 'enemy'),
        ...CE.triggerRoundEnd(this.playerSlots, 'player'),
      ];
      let anyBurn = false;
      for (const ev of endEvents) {
        const el = this._getSlotCardEl(ev.side, ev.slotIdx);
        if (!el) continue;
        CR.updateBattleCardHUD(el, ev.actor);
        if (ev.kind === 'burn') {
          anyBurn = true;
          this._spawnVfxBurst(el, '#C43E2F', 10);
          this._pulseEl(el, 'anim-poison-tick', 260);
          this._spawnFloatNumber(el, `−${ev.dmg} 🔥`, 'crit');
        }
      }
      if (anyBurn) {
        if (!(await this._sleep(240, sid))) return;
        await this._resolvePendingKOs(sid);
        if (sid !== this.sessionId || this._checkMatchEnd(sid)) return;
      }

      this._recordTelemetry();
      this._renderBoardAndHand();
      if (this._checkMatchEnd(sid)) return;

      this.roundNum++;
      await this._beginPlayerTurn(sid);
    }

    resolveClashPhase() {
      return this.endPlayerTurn();
    }

    // ---------- KO Resolution & Prize Star Awards ----------
    async _resolvePendingKOs(sid) {
      const jobs = [];
      for (let i = 0; i < 3; i++) {
        if (this.enemySlots[i] && this.enemySlots[i].hp <= 0) {
          const deadEl = this._getSlotCardEl('enemy', i);
          const ent = this.enemySlots[i];
          this._log(`✕ ${ent.name} KO’d! (+1★ YOU)`, 'win');
          jobs.push(this._animateCardKO(deadEl, 'enemy', i, sid).then(() => {
            if (sid !== this.sessionId) return;
            const cardObj = ent.cardId && CD.CARD_BY_ID[ent.cardId];
            if (cardObj) this.enemyDiscardPile.push(cardObj);
            this.enemySlots[i] = null;
            this.playerPrizes = Math.min(3, this.playerPrizes + 1);
            const pPill = this.container.querySelector('#prizeScorePill');
            if (pPill) this._pulseEl(pPill, 'anim-chip-pop', 420);
          }));
        }
        if (this.playerSlots[i] && this.playerSlots[i].hp <= 0) {
          const deadEl = this._getSlotCardEl('player', i);
          const ent = this.playerSlots[i];
          this._log(`✕ ${ent.name} fell! (+1★ FOE)`, 'damage');
          if (this.openMoveAllySlot === i) {
            this.openMoveAllySlot = null;
            this.activeMoveSlotId = null;
          }
          jobs.push(this._animateCardKO(deadEl, 'player', i, sid).then(() => {
            if (sid !== this.sessionId) return;
            const cardObj = ent.cardId && CD.CARD_BY_ID[ent.cardId];
            if (cardObj) this.discardPile.push(cardObj);
            this.playerSlots[i] = null;
            this.enemyPrizes = Math.min(3, this.enemyPrizes + 1);
            const pPill = this.container.querySelector('#prizeScorePill');
            if (pPill) this._pulseEl(pPill, 'anim-chip-pop', 420);
          }));
        }
      }
      if (jobs.length) {
        await Promise.all(jobs);
        this._renderBoardAndHand();
      }
    }

    _checkMatchEnd(sid) {
      if (this.phase === 'ended') return true;
      const pBoard = this.playerSlots.filter(u => u && u.hp > 0).length;
      const pDeck = this.hand.length + this.drawPile.length + this.discardPile.length;
      const eBoard = this.enemySlots.filter(u => u && u.hp > 0).length;
      const eDeck = this.enemyHand.length + this.enemyDrawPile.length + this.enemyDiscardPile.length;

      if (this.playerPrizes >= 3 || (eBoard === 0 && eDeck === 0)) {
        this._finishEncounter(true, sid);
        return true;
      }
      if (this.enemyPrizes >= 3 || (pBoard === 0 && pDeck === 0)) {
        this._finishEncounter(false, sid);
        return true;
      }
      return false;
    }

    // ---------- Board & Hand Renderer ----------
    _renderBoardAndHand() {
      if (!this.container) return;
      const waveSub = this.container.querySelector('#stageWaveSub');
      const arch = this.meta ? (CE.ARCHETYPES[this.meta.archetype] || CE.ARCHETYPES.tempo) : CE.ARCHETYPES.tempo;
      if (waveSub) waveSub.textContent = `${arch.icon} ${(this.meta && this.meta.deckLabel) || '10v10'} · Turn ${this.roundNum} · First to 3★`;

      const starStr = (n) => '★'.repeat(Math.min(3, n)) + '☆'.repeat(Math.max(0, 3 - n));
      const pSt = this.container.querySelector('#playerStars');
      const eSt = this.container.querySelector('#enemyStars');
      if (pSt) pSt.textContent = starStr(this.playerPrizes);
      if (eSt) eSt.textContent = starStr(this.enemyPrizes);

      const depthOf = (n) => n <= 0 ? '0' : n <= 2 ? '1' : n <= 5 ? '2' : '3';
      const edc = this.container.querySelector('#enemyDrawCount');
      if (edc) edc.textContent = String(this.enemyDrawPile.length);
      const edb = this.container.querySelector('#enemyDrawBadge');
      if (edb) edb.dataset.depth = depthOf(this.enemyDrawPile.length);
      const edisc = this.container.querySelector('#enemyDiscardCount');
      if (edisc) edisc.textContent = String(this.enemyDiscardPile.length);
      const ediscb = this.container.querySelector('#enemyDiscardBadge');
      if (ediscb) ediscb.dataset.depth = depthOf(this.enemyDiscardPile.length);
      const eFan = this.container.querySelector('#enemyHandFan');
      if (eFan) {
        eFan.innerHTML = '';
        this.enemyHand.forEach((_, idx) => {
          const b = document.createElement('span');
          b.className = 'mini-enemy-back';
          const mid = (this.enemyHand.length - 1) / 2;
          b.style.transform = `rotate(${((idx - mid) * 5).toFixed(1)}deg)`;
          eFan.appendChild(b);
        });
      }

      const eVal = this.container.querySelector('#energyVal');
      if (eVal) eVal.textContent = `${this.energy}/${this.maxEnergy}`;
      const eOrb = this.container.querySelector('#energyOrb');
      if (eOrb) eOrb.classList.toggle('is-empty', this.energy <= 0);

      const syncLaneTag = (slotEl, i, occupied) => {
        let lt = slotEl.querySelector(':scope > .slot-lane-tag');
        if (!occupied) { if (lt) lt.remove(); return; }
        if (!lt) {
          lt = document.createElement('span');
          lt.className = 'slot-lane-tag';
          slotEl.appendChild(lt);
        }
        lt.textContent = `S${i + 1}`;
      };

      // Determine active Move preview context (when Move Tray is open or a Move is being dragged)
      const activeActorIdx = this._dragMoveState
        ? this._dragMoveState.actorSlotIdx
        : this.openMoveAllySlot;
      const activeMoveId = this._dragMoveState
        ? this._dragMoveState.slotId
        : this.activeMoveSlotId;
      const activeActor = (this.phase === 'player' && activeActorIdx !== null && this.playerSlots[activeActorIdx] && this.playerSlots[activeActorIdx].hp > 0)
        ? this.playerSlots[activeActorIdx]
        : null;
      const activeMoveObj = (activeActor && activeMoveId && CE.KIT_SLOTS[activeMoveId] && !(activeActor.usedMoveIds || []).includes(activeMoveId) && (CE.KIT_SLOTS[activeMoveId].cost || 1) <= this.energy)
        ? CE.KIT_SLOTS[activeMoveId]
        : null;

      const syncReadyBadge = (slotEl, ent, slotIdx) => {
        let rb = slotEl.querySelector(':scope > .ally-ready-badge');
        if (!ent || ent.hp <= 0 || this.phase !== 'player') {
          if (rb) rb.remove();
          return;
        }
        const unusedCount = (ent.kit || []).filter(id => CE.KIT_SLOTS[id] && !(ent.usedMoveIds || []).includes(id)).length;
        const canAct = this._allyHasAffordableMove(ent);
        const isOpen = this.openMoveAllySlot === slotIdx;
        if (!rb) {
          rb = document.createElement('span');
          slotEl.appendChild(rb);
        }
        if (unusedCount === 0) {
          rb.className = 'ally-ready-badge is-acted';
          rb.textContent = '✓ DONE';
        } else if (isOpen) {
          rb.className = 'ally-ready-badge is-open';
          rb.textContent = '✦ MOVES';
        } else if (canAct) {
          rb.className = 'ally-ready-badge';
          rb.textContent = `⚡ ${unusedCount} MOVES`;
        } else {
          rb.className = 'ally-ready-badge is-acted';
          rb.textContent = 'LOW ⚡';
        }
      };

      const syncTargetBadge = (slotEl, unitEnt, rowType) => {
        let tb = slotEl.querySelector(':scope > .target-dmg-badge');
        const matchesRow = activeMoveObj && (
          (rowType === 'enemy' && activeMoveObj.targetType === 'enemy') ||
          (rowType === 'ally' && activeMoveObj.targetType === 'ally')
        );
        slotEl.classList.toggle('is-attack-target', Boolean(matchesRow && rowType === 'enemy' && unitEnt && unitEnt.hp > 0));
        slotEl.classList.toggle('is-ally-move-target', Boolean(matchesRow && rowType === 'ally' && unitEnt && unitEnt.hp > 0));
        if (!matchesRow || !unitEnt || unitEnt.hp <= 0) {
          if (tb) tb.remove();
          return;
        }
        const est = CE.previewMoveOutcome(activeActor, unitEnt, activeMoveObj.id, this.stormCount, this.playerSlots);
        const tag = est.weakMult > 1 ? ' WEAK!' : est.vulnMult > 1 ? ' VULN!' : est.execMult > 1 ? ' EXEC!' : '';
        if (!tb) {
          tb = document.createElement('span');
          slotEl.appendChild(tb);
        }
        tb.className = `target-dmg-badge ${est.isSuper ? 'is-super' : ''} ${rowType === 'ally' ? 'is-ally-badge' : ''}`;
        tb.textContent = `${est.badgeText}${tag}`;
      };

      const bindIntentHover = (pill, slotIdx) => {
        pill.dataset.intentSlot = String(slotIdx);
        if (pill.dataset.hoverBound === '1') return;
        pill.dataset.hoverBound = '1';
        pill.addEventListener('pointerenter', () => {
          const i = parseInt(pill.dataset.intentSlot || '-1', 10);
          if (i >= 0) this._setHoverTargetArrow('enemy', i);
        });
        pill.addEventListener('pointerleave', () => this._clearHoverTargetArrow());
      };

      const bindBoardCardInteractions = (cardEl, ent, side, slotIdx) => {
        cardEl._previewData = { card: this._resolveCardForEntity(ent), entity: ent, side, slotIdx };
        if (cardEl.dataset.previewBound !== '1') {
          cardEl.dataset.previewBound = '1';
          cardEl.addEventListener('pointerenter', () => {
            const d = cardEl._previewData;
            if (!d || this._dragMoveState) return;
            if (window.innerWidth >= 1024 && this.sideTab !== 'preview') {
              this.sideTab = 'preview';
              this._syncSidePanelTab();
            }
            if (this.openMoveAllySlot === null) {
              this._renderCardPreview(d.card, d.entity, d.side);
            }
            if (d.side === 'enemy') this._setHoverTargetArrow('enemy', d.slotIdx);
          });
          cardEl.addEventListener('pointerleave', () => {
            if (!this._dragMoveState) this._clearHoverTargetArrow();
          });
          cardEl.addEventListener('click', (e) => {
            if (e.target && e.target.closest('button')) return;
            const d = cardEl._previewData;
            if (!d) return;
            if (d.side === 'player' && this.phase === 'player' && !this.actionBusy) {
              e.stopPropagation();
              this._openAllyMoveTray(d.slotIdx);
              return;
            }
            if (d.side === 'enemy' && this.phase === 'player' && !this.actionBusy) {
              if (this.openMoveAllySlot !== null && this.activeMoveSlotId) {
                const sl = CE.KIT_SLOTS[this.activeMoveSlotId];
                if (sl && sl.targetType === 'enemy') {
                  this._setCallout('DRAG MOVE ONTO FOE', `Click and drag ${sl.icon} ${sl.name} onto ${d.entity.name}!`, 'Abilities must be dragged onto their target.', 'init');
                  return;
                }
              }
              if (this.playerSlots.some(u => this._allyHasAffordableMove(u))) {
                this._setCallout('OPEN AN ALLY FIRST', 'Click one of your Allies to pick a Move, then drag it onto this Enemy!', '', 'init');
              }
              this._renderCardPreview(d.card, d.entity, 'enemy');
              if (window.innerWidth < 1024 && d.card && this.openMoveAllySlot === null) {
                SFX.playClick();
                this.app.openInspectModal(d.card);
              }
            }
          });
        }

        // Also make the mini move chips directly on player board cards draggable onto targets!
        if (side === 'player') {
          cardEl.querySelectorAll('.slot-kit-chip[data-slot-id]').forEach(chip => {
            if (chip.dataset.moveDragBound === '1') return;
            chip.dataset.moveDragBound = '1';
            this._bindMoveChipDrag(chip, slotIdx, chip.dataset.slotId);
          });
        }
      };

      // Enemy 3-Slot Row
      for (let i = 0; i < 3; i++) {
        const slot = this.container.querySelector(`#enemySlot${i}`);
        if (!slot) continue;
        const ent = this.enemySlots[i];
        const existingCard = slot.querySelector('.tcg-card-wrap');
        if (ent && ent.hp > 0) {
          const intent = CE.previewEnemyIntent(ent, i, this.playerSlots, this.enemyStormCount);
          const sameEnt = existingCard && existingCard.dataset.entityUid === ent.uid;
          if (sameEnt) {
            CR.updateBattleCardHUD(existingCard, ent);
            bindBoardCardInteractions(existingCard, ent, 'enemy', i);
            let pill = slot.querySelector('.intent-pill');
            if (intent) {
              if (!pill) {
                pill = document.createElement('div');
                pill.className = 'intent-pill';
                slot.insertBefore(pill, existingCard);
              }
              const prevText = pill.textContent;
              pill.className = `intent-pill ${intent.isSuper ? 'is-super' : ''}`;
              pill.title = intent.tooltip || intent.label;
              bindIntentHover(pill, i);
              if (prevText !== intent.label) {
                pill.textContent = intent.label;
                if (prevText) this._pulseEl(pill, 'anim-intent-shift', 240);
              }
            } else if (pill) pill.remove();
            syncLaneTag(slot, i, true);
          } else {
            slot.innerHTML = '';
            if (intent) {
              const pill = document.createElement('div');
              pill.className = `intent-pill ${intent.isSuper ? 'is-super' : ''}`;
              pill.textContent = intent.label;
              pill.title = intent.tooltip || intent.label;
              bindIntentHover(pill, i);
              slot.appendChild(pill);
            }
            const cEl = CR.createEntityCardElement(ent, 'slot');
            CR.updateBattleCardHUD(cEl, ent);
            bindBoardCardInteractions(cEl, ent, 'enemy', i);
            slot.appendChild(cEl);
            syncLaneTag(slot, i, true);
          }
          syncTargetBadge(slot, ent, 'enemy');
        } else {
          syncLaneTag(slot, i, false);
          syncTargetBadge(slot, null, 'enemy');
          if (!slot.querySelector('.empty-board-slot')) {
            slot.innerHTML = `<div class="empty-board-slot is-enemy"><span>S${i + 1}</span></div>`;
          }
        }
      }

      // Player 3-Slot Row
      for (let i = 0; i < 3; i++) {
        const slot = this.container.querySelector(`#playerSlot${i}`);
        if (!slot) continue;
        const ent = this.playerSlots[i];
        const existingCard = slot.querySelector('.tcg-card-wrap');
        if (ent && ent.hp > 0) {
          let cEl = existingCard;
          if (existingCard && existingCard.dataset.entityUid === ent.uid) {
            CR.updateBattleCardHUD(existingCard, ent);
          } else {
            slot.innerHTML = '';
            cEl = CR.createEntityCardElement(ent, 'slot');
            CR.updateBattleCardHUD(cEl, ent);
            slot.appendChild(cEl);
          }
          bindBoardCardInteractions(cEl, ent, 'player', i);
          syncLaneTag(slot, i, true);
          const canAct = this.phase === 'player' && this._allyHasAffordableMove(ent);
          const allUsed = this.phase === 'player' && !this._allyHasAnyUnusedMove(ent);
          slot.classList.toggle('is-ready-attacker', canAct);
          slot.classList.toggle('is-acted-ally', allUsed);
          slot.classList.toggle('is-selected-attacker', this.phase === 'player' && this.openMoveAllySlot === i);
          syncReadyBadge(slot, ent, i);
          syncTargetBadge(slot, ent, 'ally');
        } else {
          slot.classList.remove('is-ready-attacker', 'is-acted-ally', 'is-selected-attacker', 'is-ally-move-target');
          syncReadyBadge(slot, null, i);
          syncTargetBadge(slot, null, 'ally');
          syncLaneTag(slot, i, false);
          if (!slot.querySelector('.empty-board-slot')) {
            slot.innerHTML = `<div class="empty-board-slot"><span>S${i + 1}</span></div>`;
          }
        }
      }

      // Player Draw/Discard + Hand Fan
      const dc = this.container.querySelector('#drawCount');
      if (dc) dc.textContent = String(this.drawPile.length);
      const dBadge = this.container.querySelector('#drawPileBadge');
      if (dBadge) dBadge.dataset.depth = depthOf(this.drawPile.length);
      const disc = this.container.querySelector('#discardCount');
      if (disc) disc.textContent = String(this.discardPile.length);
      const discBadge = this.container.querySelector('#discardPileBadge');
      if (discBadge) discBadge.dataset.depth = depthOf(this.discardPile.length);

      if (!this._dragMoveState) this._cleanupActiveDrag();

      const boardFull = this.playerSlots.every(u => u && u.hp > 0);
      const isMobHand = typeof window !== 'undefined' && window.innerWidth <= 640;
      const fan = this.container.querySelector('#handFan');
      if (fan) {
        const prevScrollLeft = fan.scrollLeft;
        const prevHandMap = new Map();
        fan.querySelectorAll('.variant-hand').forEach(el => {
          const k = el.dataset.handKey;
          if (!k) return;
          const r = el.getBoundingClientRect();
          prevHandMap.set(k, { left: r.left, top: r.top, angle: parseFloat(el.dataset.fanAngle || '0') || 0, lift: parseFloat(el.dataset.fanLift || '0') || 0 });
        });

        fan.innerHTML = '';
        const mid = (this.hand.length - 1) / 2;
        const newEls = [];
        this.hand.forEach((card, idx) => {
          const isItem = card.cardType === 'item';
          const cost = CE.getBaseCost(card);
          const hasAllyTarget = !isItem || this.playerSlots.some(u => u && u.hp > 0 && (u.attachedItems || []).length < 3);
          const hasEmptySlot = isItem || !boardFull;
          const playable = this.phase === 'player' && cost <= this.energy && hasAllyTarget && hasEmptySlot;
          const blockedReason = !playable && this.phase === 'player'
            ? (cost > this.energy ? 'energy' : !hasAllyTarget ? 'no-ally' : !hasEmptySlot ? 'full' : '')
            : '';
          const handKey = this.handKeys[idx] || `hc_tmp_${idx}`;
          const eqId = !isItem && this.app.state.equippedItems && this.app.state.equippedItems[card.id];
          const eqItem = eqId ? CD.CARD_BY_ID[eqId] : null;

          const cardEl = CR.createCardElement(card, {
            variant: 'hand',
            flair: (this.app.state.flair && this.app.state.flair[card.id]) || 0,
            baseCost: cost,
            effectiveCost: cost,
            playable,
            boardFull,
            blockedReason,
            selected: this.selectedHandKey === handKey,
            equippedItem: eqItem,
            tilt: false,
          });
          if (playable) cardEl.classList.add('is-playable');

          const angle = isMobHand ? 0 : (idx - mid) * 3.0;
          const lift = isMobHand ? 0 : Math.abs(idx - mid) * 3;
          cardEl.dataset.handKey = handKey;
          cardEl.dataset.fanAngle = angle.toFixed(1);
          cardEl.dataset.fanLift = String(lift);
          cardEl.style.transform = `rotate(${angle.toFixed(1)}deg) translateY(${lift}px)`;

          cardEl.addEventListener('pointerenter', () => {
            if (window.innerWidth >= 1024 && this.sideTab !== 'preview') {
              this.sideTab = 'preview';
              this._syncSidePanelTab();
            }
            if (this.openMoveAllySlot === null) {
              this._renderCardPreview(card, null, isItem ? 'item' : 'hand');
            }
            if (this.phase === 'player' && !this.actionBusy && playable) {
              if (isItem) {
                for (let s = 0; s < 3; s++) {
                  const u = this.playerSlots[s];
                  if (u && u.hp > 0 && (u.attachedItems || []).length < 3) {
                    const allyEl = this._getSlotCardEl('player', s);
                    if (allyEl) allyEl.classList.add('is-equip-target');
                  }
                }
              } else {
                for (let s = 0; s < 3; s++) {
                  if (!this.playerSlots[s] || this.playerSlots[s].hp <= 0) {
                    const slotEmpty = this.container.querySelector(`#playerSlot${s} .empty-board-slot`);
                    if (slotEmpty) slotEmpty.classList.add('is-drop-preview');
                  }
                }
                this._showDeployMatchups(card);
              }
            }
          });
          cardEl.addEventListener('pointerleave', () => {
            this.container.querySelectorAll('.is-drop-preview, .is-equip-target').forEach(el => el.classList.remove('is-drop-preview', 'is-equip-target'));
            this._clearDeployMatchups();
          });

          this._attachHandDrag(cardEl, idx, card, playable, blockedReason);

          fan.appendChild(cardEl);
          newEls.push({ el: cardEl, key: handKey, angle, lift });
        });

        fan.scrollLeft = prevScrollLeft;

        if (!isMobHand) {
          newEls.forEach(({ el, key, angle, lift }) => {
            const prev = prevHandMap.get(key);
            if (!prev) return;
            const cur = el.getBoundingClientRect();
            const dx = prev.left - cur.left;
            const dy = prev.top - cur.top;
            if (Math.hypot(dx, dy) > 1.5 || Math.abs(angle - prev.angle) > 0.3) {
              el.animate([
                { transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) rotate(${prev.angle.toFixed(1)}deg) translateY(${prev.lift}px)` },
                { transform: `rotate(${angle.toFixed(1)}deg) translateY(${lift}px)` },
              ], { duration: 210, easing: 'cubic-bezier(.22,1,.36,1)' });
            }
          });
        }
      }

      // Refresh desktop Card Details side-panel
      if (this.openMoveAllySlot !== null && this.playerSlots[this.openMoveAllySlot]) {
        const openEnt = this.playerSlots[this.openMoveAllySlot];
        this._renderCardPreview(this._resolveCardForEntity(openEnt), openEnt, 'player');
      } else if (this._previewTarget && this._previewTarget.entity) {
        const uid = this._previewTarget.entity.uid;
        const liveEnt = [...this.playerSlots, ...this.enemySlots].find(u => u && u.uid === uid && u.hp > 0);
        if (liveEnt) {
          this._renderCardPreview(this._resolveCardForEntity(liveEnt), liveEnt, this._previewTarget.side);
        } else {
          this._previewTarget = null;
        }
      }
      if (!this._previewTarget) {
        if (this.hand && this.hand.length) {
          const c0 = this.hand[0];
          this._renderCardPreview(c0, null, c0.cardType === 'item' ? 'item' : 'hand');
        } else {
          const p0 = this.playerSlots.find(u => u && u.hp > 0);
          const e0 = this.enemySlots.find(u => u && u.hp > 0);
          if (p0) this._renderCardPreview(this._resolveCardForEntity(p0), p0, 'player');
          else if (e0) this._renderCardPreview(this._resolveCardForEntity(e0), e0, 'enemy');
        }
      }

      this._renderAllyMoveTray();
      this._syncModeHUD();
      this._updateTurnGuidance();
    }

    // ---------- Drag-Only Hand Card Play (Always Click & Drag onto Target Slot S1–S3!) ----------
    _attachHandDrag(cardEl, idx, card, playable, blockedReason = '') {
      const isItem = card.cardType === 'item';
      let active = false, dragging = false, startX = 0, startY = 0, lastX = 0, pointerId = null;
      let ghost = null, halo = null, gw = 98, gh = 123, matR = null;

      const clearPreviews = () => {
        if (!this.container) return;
        this.container.querySelectorAll('.is-drag-over, .is-drop-preview, .is-equip-target, .is-equip-over').forEach(el => {
          el.classList.remove('is-drag-over', 'is-drop-preview', 'is-equip-target', 'is-equip-over');
        });
        this._clearDeployMatchups();
        if (halo) { halo.remove(); halo = null; }
      };

      const explainHandCard = () => {
        SFX.playClick();
        const cost = CE.getBaseCost(card);
        this._renderCardPreview(card, null, isItem ? 'item' : 'hand');
        if (blockedReason === 'energy') {
          const eOrb = this.container.querySelector('#energyOrb');
          if (eOrb) this._pulseEl(eOrb, 'anim-pile-shake', 300);
          this._spawnOrbFloat(`Need ⚡${cost}`, 'spend');
          this._setCallout('LOW ENERGY', `${card.name} costs ⚡${cost} (${this.energy}⚡ left)`, 'Use ⚡1 moves or click End Turn →', 'fumble');
        } else if (blockedReason === 'no-ally') {
          this._setCallout('NEED ALLY', 'Drag a Fighter onto S1–S3 first!', 'Gear attaches onto a living Ally.', 'fumble');
        } else if (blockedReason === 'full') {
          this._setCallout('LANES FULL', 'All 3 lanes (S1–S3) are full!', 'Click your allies on board to use their Moves.', 'init');
        } else if (isItem) {
          this._setCallout('DRAG GEAR (⚡' + cost + ')', `Click & drag ${card.name} onto a living Ally!`, card.shortEffect || '', 'init');
        } else {
          for (let s = 0; s < 3; s++) {
            if (!this.playerSlots[s] || this.playerSlots[s].hp <= 0) {
              const es = this.container.querySelector(`#playerSlot${s} .empty-board-slot`);
              if (es) this._pulseEl(es, 'is-drop-preview', 750);
            }
          }
          this._setCallout('DRAG TO LANE (⚡' + cost + ')', `Click & drag ${card.name} onto an empty S1–S3 slot!`, 'Cards must be dragged onto a lane.', 'init');
        }
      };

      const startDrag = (e) => {
        if (!playable) {
          forceAbortDrag();
          explainHandCard();
          return;
        }
        const mat = this.container.querySelector('#playmat');
        if (!mat) return;
        if (this.openMoveAllySlot !== null) this._closeMoveTray(false);
        dragging = true;
        matR = mat.getBoundingClientRect();
        gw = cardEl.offsetWidth || 98;
        gh = cardEl.offsetHeight || 123;
        const cloned = cardEl.cloneNode(true);
        cloned.style.transform = '';
        cloned.style.visibility = '';

        ghost = document.createElement('div');
        ghost.className = 'dragging-card-ghost';
        ghost.style.width = `${gw}px`;
        ghost.style.height = `${gh}px`;
        ghost.style.left = `${e.clientX - matR.left - gw / 2}px`;
        ghost.style.top = `${e.clientY - matR.top - gh / 2}px`;
        ghost.innerHTML = cloned.outerHTML;
        mat.appendChild(ghost);
        cardEl.style.visibility = 'hidden';

        if (isItem) {
          for (let i = 0; i < 3; i++) {
            const u = this.playerSlots[i];
            if (u && u.hp > 0 && (u.attachedItems || []).length < 3) {
              const allyEl = this._getSlotCardEl('player', i);
              if (allyEl) allyEl.classList.add('is-equip-target');
            }
          }
          halo = document.createElement('div');
          halo.className = 'combo-drop-halo is-item-halo';
          halo.textContent = `⚙ DROP ON ALLY (⚡${CE.getBaseCost(card)})`;
          mat.appendChild(halo);
        } else {
          for (let i = 0; i < 3; i++) {
            if (!this.playerSlots[i] || this.playerSlots[i].hp <= 0) {
              const es = this.container.querySelector(`#playerSlot${i} .empty-board-slot`);
              if (es) es.classList.add('is-drop-preview');
            }
          }
          this._showDeployMatchups(card);
        }
      };

      const cleanupListeners = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        const fanEl = this.container && this.container.querySelector('#handFan');
        if (fanEl) fanEl.removeEventListener('scroll', onFanScroll);
        if (this._activeDragCleanup === forceAbortDrag) this._activeDragCleanup = null;
      };

      const forceAbortDrag = () => {
        if (!active) return;
        active = false;
        cleanupListeners();
        clearPreviews();
        if (ghost) { ghost.remove(); ghost = null; }
        cardEl.style.visibility = '';
        dragging = false;
      };

      const onFanScroll = () => {
        if (!active || dragging) return;
        forceAbortDrag();
      };

      const onMove = (e) => {
        if (!active || e.pointerId !== pointerId) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (!dragging) {
          if (e.pointerType === 'touch') {
            if (Math.abs(dx) > 8 && Math.abs(dx) >= Math.abs(dy) * 0.85) {
              forceAbortDrag();
              return;
            }
            if (dy < -16 && Math.abs(dy) > Math.abs(dx) * 1.25) startDrag(e);
            return;
          } else if (Math.hypot(dx, dy) > 8) {
            startDrag(e);
          } else {
            return;
          }
        }
        if (!dragging || !ghost || !matR) return;
        const vx = e.clientX - lastX;
        lastX = e.clientX;
        ghost.style.left = `${e.clientX - matR.left - gw / 2}px`;
        ghost.style.top = `${e.clientY - matR.top - gh / 2}px`;
        ghost.style.transform = `perspective(700px) rotateZ(${Math.max(-16, Math.min(16, vx * 0.45)).toFixed(1)}deg) rotateY(${Math.max(-14, Math.min(14, vx * 0.3)).toFixed(1)}deg) scale(1.08)`;

        if (isItem) {
          this.container.querySelectorAll('.player-slot .is-equip-over').forEach(el => el.classList.remove('is-equip-over'));
          let hitAlly = -1;
          for (let i = 0; i < 3; i++) {
            const u = this.playerSlots[i];
            if (!u || u.hp <= 0 || (u.attachedItems || []).length >= 3) continue;
            const slotEl = this.container.querySelector(`#playerSlot${i}`);
            if (!slotEl) continue;
            const r = slotEl.getBoundingClientRect();
            if (e.clientX >= r.left - 8 && e.clientX <= r.right + 8 && e.clientY >= r.top - 12 && e.clientY <= r.bottom + 12) {
              const allyEl = this._getSlotCardEl('player', i);
              if (allyEl) allyEl.classList.add('is-equip-over');
              hitAlly = i;
              break;
            }
          }
          if (halo) halo.classList.toggle('is-hot', hitAlly >= 0);
          return;
        }

        this.container.querySelectorAll('.player-slot .empty-board-slot.is-drag-over').forEach(el => el.classList.remove('is-drag-over'));
        for (let i = 0; i < 3; i++) {
          if (this.playerSlots[i] && this.playerSlots[i].hp > 0) continue;
          const slotEl = this.container.querySelector(`#playerSlot${i}`);
          if (!slotEl) continue;
          const r = slotEl.getBoundingClientRect();
          if (e.clientX >= r.left - 8 && e.clientX <= r.right + 8 && e.clientY >= r.top - 12 && e.clientY <= r.bottom + 12) {
            const ei = slotEl.querySelector('.empty-board-slot');
            if (ei) ei.classList.add('is-drag-over');
            break;
          }
        }
      };

      const finish = async (e, canceled = false) => {
        if (!active || (pointerId !== null && e.pointerId !== pointerId)) return;
        active = false;
        cleanupListeners();

        if (!dragging) {
          clearPreviews();
          if (!canceled && this.phase === 'player' && !this.actionBusy) {
            // Single click inspects / prompts drag — NEVER auto-plays without dragging!
            explainHandCard();
          }
          return;
        }

        let hitSlot = -1;
        if (playable && !canceled) {
          for (let i = 0; i < 3; i++) {
            if (isItem) {
              const u = this.playerSlots[i];
              if (!u || u.hp <= 0 || (u.attachedItems || []).length >= 3) continue;
            } else {
              if (this.playerSlots[i] && this.playerSlots[i].hp > 0) continue;
            }
            const slotEl = this.container.querySelector(`#playerSlot${i}`);
            if (!slotEl) continue;
            const r = slotEl.getBoundingClientRect();
            if (e.clientX >= r.left - 10 && e.clientX <= r.right + 10 && e.clientY >= r.top - 14 && e.clientY <= r.bottom + 14) {
              hitSlot = i;
              break;
            }
          }
        }

        clearPreviews();

        if (!canceled && this.phase === 'player' && !this.actionBusy && playable && hitSlot >= 0) {
          const gRect = ghost ? ghost.getBoundingClientRect() : null;
          if (ghost) { ghost.remove(); ghost = null; }
          if (isItem) {
            this._equipItemToSlot(idx, hitSlot, { fromRect: gRect });
          } else {
            this._playHandCardToSlot(idx, hitSlot, { fromRect: gRect });
          }
        } else {
          // Snap back cleanly if not dropped directly onto a valid S1–S3 target slot!
          if (!canceled) {
            this._setCallout(
              isItem ? 'DROP ON ALLY' : 'DROP ON S1–S3',
              isItem ? 'Drop Gear directly onto a living Ally!' : 'Drop Fighter directly onto an empty S1–S3 slot!',
              '',
              'init'
            );
          }
          if (ghost) {
            const gRef = ghost; ghost = null;
            const targetR = cardEl.getBoundingClientRect();
            const curR = gRef.getBoundingClientRect();
            const bDx = (targetR.left + targetR.width / 2) - (curR.left + curR.width / 2);
            const bDy = (targetR.top + targetR.height / 2) - (curR.top + curR.height / 2);
            const angle = parseFloat(cardEl.dataset.fanAngle || '0') || 0;
            const anim = gRef.animate([
              { transform: gRef.style.transform || 'scale(1.06)' },
              { transform: `translate3d(${bDx.toFixed(1)}px, ${bDy.toFixed(1)}px, 0) rotate(${angle.toFixed(1)}deg) scale(1)` },
            ], { duration: 175, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' });
            await Promise.race([anim.finished.catch(() => {}), new Promise(r => setTimeout(r, 240))]);
            gRef.remove();
          }
          cardEl.style.visibility = '';
        }
        dragging = false;
      };

      const onUp = (e) => finish(e, false);
      const onCancel = (e) => finish(e, true);

      cardEl.addEventListener('pointerdown', (e) => {
        if (this.phase !== 'player' || this.actionBusy) return;
        if (e.button !== undefined && e.button !== 0) return;
        this._cleanupActiveDrag();
        active = true; dragging = false; pointerId = e.pointerId;
        startX = e.clientX; startY = e.clientY; lastX = e.clientX;
        this._activeDragCleanup = forceAbortDrag;
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onCancel);
        const fanEl = this.container && this.container.querySelector('#handFan');
        if (fanEl) fanEl.addEventListener('scroll', onFanScroll, { passive: true });
      });
    }

    _finishEncounter(playerVictory, sid) {
      if (sid !== this.sessionId) return;
      this.phase = 'ended';
      this.battleStarted = false;
      this.actionBusy = false;
      this.activeArrow = null;
      this.openMoveAllySlot = null;
      this.activeMoveSlotId = null;
      this.turnOrderMap = {};
      this.activeTurnKey = null;
      const matClear = this.container && this.container.querySelector('#playmat');
      if (matClear) matClear.classList.remove('has-active-turn');
      if (this.container) this.container.querySelectorAll('.is-turn-active').forEach(c => c.classList.remove('is-turn-active'));
      this._renderBoardAndHand();

      if (playerVictory) {
        SFX.playVictory();
        this._spawnVictoryConfetti();
        for (let i = 0; i < 3; i++) {
          const el = this._getSlotCardEl('player', i);
          if (el) {
            el.style.animationDelay = `${i * 75}ms`;
            this._pulseEl(el, 'anim-victory-hop', 600 + i * 80);
          }
        }
      } else {
        SFX.playDefeat();
        if (matClear) this._pulseEl(matClear, 'anim-mat-shake', 400);
      }

      const gradeInfo = CE.computeSkillGrade({
        victory: playerVictory,
        playerPrizes: this.playerPrizes,
        enemyPrizes: this.enemyPrizes,
        ...this.telemetry,
      });

      const banner = this.container.querySelector('#battleResultBanner');
      if (!banner) return;
      let rewardLine = '';
      if (this.mode === 'campaign' && playerVictory) {
        const s = this.app.state;
        const firstClear = !(s.clearedStages || []).includes(this.meta.id);
        const dust = firstClear ? this.meta.rewardDust : Math.round(this.meta.rewardDust * 0.45);
        const packs = firstClear ? this.meta.rewardPacks : 0;
        s.stardust += dust;
        s.packs += packs;
        if (firstClear) {
          s.clearedStages = [...(s.clearedStages || []), this.meta.id];
          s.unlockedStage = Math.max(s.unlockedStage || 1, Math.min(CD.CAMPAIGN_STAGES.length, this.meta.num + 1));
        }
        this.app.saveState();
        this.app.updateHeaderHUD();
        rewardLine = firstClear ? `First Clear: +${dust} Dust${packs ? ` & +${packs} Pack${packs > 1 ? 's' : ''}` : ''}` : `Replay: +${dust} Dust`;
      } else if (!playerVictory) {
        this.app.state.stardust += 25;
        this.app.saveState();
        this.app.updateHeaderHUD();
        rewardLine = '+25 Dust';
      } else {
        rewardLine = `Defeated ${this.meta.deckLabel}!`;
      }

      banner.hidden = false;
      banner.className = `battle-result-banner ${playerVictory ? 'is-win' : 'is-loss'} anim-banner-in`;
      banner.innerHTML = `
        <div class="res-head-group">
          <span class="skill-grade-badge grade-${gradeInfo.grade.toLowerCase()}" title="Duel Skill Grade">${gradeInfo.grade}</span>
          <div>
            <h3>${playerVictory ? 'Victory!' : 'Defeated'} (${this.playerPrizes}★–${this.enemyPrizes}★)</h3>
            <p>${gradeInfo.summary}</p>
            <p class="res-reward-sub">${rewardLine}</p>
          </div>
        </div>
        <div class="result-btns">
          <button class="btn btn-primary" id="resRematchBtn">Play Again</button>
          <button class="btn btn-gold" id="resPacksBtn">Open Packs</button>
        </div>
      `;
      const rematchBtn = banner.querySelector('#resRematchBtn');
      rematchBtn.addEventListener('click', () => {
        if (rematchBtn.disabled) return;
        rematchBtn.disabled = true;
        SFX.playClick();
        this.prepareEncounter();
        this.startBattle();
      });
      banner.querySelector('#resPacksBtn').addEventListener('click', () => this.app.switchTab('packs'));
    }

    // ---------- Rigid-Body Zero-Distortion Flight & VFX Helpers ----------
    _getSlotCardEl(side, idx) {
      return this.container && this.container.querySelector(`#${side}Slot${idx} .tcg-card-wrap`);
    }

    _elCenterInMat(el) {
      const mat = this.container.querySelector('#playmat');
      if (!mat || !el) return [0, 0];
      const matR = mat.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      return [r.left - matR.left + r.width / 2, r.top - matR.top + r.height / 2];
    }

    _pulseEl(el, cls, ms = 360) {
      if (!el) return;
      el.classList.remove(cls);
      void el.offsetWidth;
      el.classList.add(cls);
      const scaled = Math.max(80, ms / this.speedMult);
      setTimeout(() => el.classList.remove(cls), scaled + 60);
    }

    _spawnOrbFloat(text, tone = 'gain') {
      const orb = this.container && this.container.querySelector('#energyOrb');
      if (!orb) return;
      const chip = document.createElement('span');
      chip.className = `orb-float-callout is-${tone}`;
      chip.textContent = text;
      orb.appendChild(chip);
      setTimeout(() => chip.remove(), Math.max(260, 740 / this.speedMult));
    }

    _showPhaseBanner(title, sub = '', tone = 'turn', durationMs = 620, sid = this.sessionId) {
      const mat = this.container && this.container.querySelector('#playmat');
      if (!mat) return;
      mat.querySelectorAll('.playmat-phase-banner').forEach(b => b.remove());
      const banner = document.createElement('div');
      banner.className = `playmat-phase-banner tone-${tone}`;
      banner.innerHTML = `<strong>${title}</strong>${sub ? `<span>${sub}</span>` : ''}`;
      mat.appendChild(banner);
      const dur = Math.max(220, durationMs / this.speedMult);
      setTimeout(() => {
        if (sid === this.sessionId) banner.classList.add('is-out');
        setTimeout(() => banner.remove(), 220);
      }, dur);
    }

    _resolveBoxRect(elOrRect) {
      if (!elOrRect) return null;
      return typeof elOrRect.getBoundingClientRect === 'function' ? elOrRect.getBoundingClientRect() : elOrRect;
    }

    async _animateElementFlight(fromEl, toEl, contentHtml, { durationMs = 240, arcY = -36, endScale = 1, spinDeg = 0, pitchX = 0, sizeW = 0, sizeH = 0 } = {}, sid = this.sessionId) {
      const mat = this.container.querySelector('#playmat');
      const fR = this._resolveBoxRect(fromEl);
      const tR = this._resolveBoxRect(toEl);
      if (!mat || !fR || !tR) return sid === this.sessionId;
      const matR = mat.getBoundingClientRect();

      const isBack = contentHtml.includes('flying-card-back-inner');
      let w, h;
      if (isBack) {
        const isMob = typeof window !== 'undefined' && window.innerWidth <= 640;
        w = isMob ? 40 : 52;
        h = isMob ? 56 : 72;
      } else {
        w = sizeW || (fromEl && fromEl.offsetWidth) || fR.width;
        h = sizeH || (fromEl && fromEl.offsetHeight) || fR.height;
      }

      const ghost = document.createElement('div');
      ghost.className = isBack ? 'flying-card-back' : 'flying-card-ghost';
      ghost.style.width = `${Math.max(34, w)}px`;
      ghost.style.height = `${Math.max(46, h)}px`;
      ghost.style.left = `${fR.left - matR.left + (fR.width - w) / 2}px`;
      ghost.style.top = `${fR.top - matR.top + (fR.height - h) / 2}px`;
      ghost.innerHTML = contentHtml;
      mat.appendChild(ghost);

      const dx = (tR.left + tR.width / 2) - (fR.left + fR.width / 2);
      const dy = (tR.top + tR.height / 2) - (fR.top + fR.height / 2);
      const dur = Math.max(70, durationMs / this.speedMult);

      const anim = ghost.animate([
        { transform: `perspective(800px) translate3d(0px, 0px, 0px) rotate(0deg) rotateX(${pitchX}deg) scale(1)`, opacity: 0.96 },
        { transform: `perspective(800px) translate3d(${(dx * 0.5).toFixed(1)}px, ${(dy * 0.5 + arcY).toFixed(1)}px, 0px) rotate(${(spinDeg * 0.55).toFixed(1)}deg) rotateX(${(pitchX * 0.4).toFixed(1)}deg) scale(${Math.max(0.75, (1 + endScale) / 2 + 0.06).toFixed(2)})`, opacity: 1, offset: 0.52 },
        { transform: `perspective(800px) translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0px) rotate(${spinDeg.toFixed(1)}deg) rotateX(0deg) scale(${endScale})`, opacity: 0.92 },
      ], { duration: dur, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' });

      await Promise.race([anim.finished.catch(() => {}), new Promise(r => setTimeout(r, Math.max(90, dur + 120)))]);
      ghost.remove();
      return sid === this.sessionId;
    }

    async _animateCardFlipFlight(fromElOrRect, toElOrRect, frontHtml, { durationMs = 260, arcY = -44, startScale = 1, endScale = 1, spinDeg = 0, pitchX = 0, flipFromBack = false, flipToBack = false } = {}, sid = this.sessionId) {
      const mat = this.container.querySelector('#playmat');
      const fR = this._resolveBoxRect(fromElOrRect);
      const tR = this._resolveBoxRect(toElOrRect);
      if (!mat || !fR || !tR) return sid === this.sessionId;
      const matR = mat.getBoundingClientRect();

      const fromIsEl = fromElOrRect && typeof fromElOrRect.offsetWidth === 'number';
      const toIsEl = toElOrRect && typeof toElOrRect.offsetWidth === 'number';
      const w = flipFromBack ? ((toIsEl && toElOrRect.offsetWidth) || tR.width || 94) : ((fromIsEl && fromElOrRect.offsetWidth) || fR.width || 94);
      const h = flipFromBack ? ((toIsEl && toElOrRect.offsetHeight) || tR.height || 120) : ((fromIsEl && fromElOrRect.offsetHeight) || fR.height || 120);

      const outer = document.createElement('div');
      outer.className = 'flying-flip-card';
      outer.style.width = `${Math.max(40, w)}px`;
      outer.style.height = `${Math.max(52, h)}px`;
      outer.style.left = `${fR.left - matR.left + (fR.width - w) / 2}px`;
      outer.style.top = `${fR.top - matR.top + (fR.height - h) / 2}px`;

      const inner = document.createElement('div');
      inner.className = 'flying-flip-inner';
      const front = document.createElement('div');
      front.className = 'flip-face-front';
      front.innerHTML = frontHtml;
      const back = document.createElement('div');
      back.className = 'flip-face-back';
      back.innerHTML = `<div class="flying-card-back-inner">印</div>`;
      inner.appendChild(front);
      inner.appendChild(back);
      outer.appendChild(inner);
      mat.appendChild(outer);

      const dx = (tR.left + tR.width / 2) - (fR.left + fR.width / 2);
      const dy = (tR.top + tR.height / 2) - (fR.top + fR.height / 2);
      const dur = Math.max(80, durationMs / this.speedMult);
      const midScale = Math.max(startScale, endScale, (startScale + endScale) / 2) + 0.08;

      const moveAnim = outer.animate([
        { transform: `perspective(900px) translate3d(0px, 0px, 0px) rotate(${flipFromBack ? -spinDeg * 0.4 : 0}deg) rotateX(${pitchX}deg) scale(${startScale})`, opacity: 0.96 },
        { transform: `perspective(900px) translate3d(${(dx * 0.5).toFixed(1)}px, ${(dy * 0.5 + arcY).toFixed(1)}px, 0px) rotate(${(spinDeg * 0.45).toFixed(1)}deg) rotateX(${(pitchX * 0.35).toFixed(1)}deg) scale(${midScale.toFixed(2)})`, opacity: 1, offset: 0.5 },
        { transform: `perspective(900px) translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0px) rotate(${spinDeg.toFixed(1)}deg) rotateX(0deg) scale(${endScale})`, opacity: 0.96 },
      ], { duration: dur, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' });

      const rStart = flipFromBack ? 180 : 0;
      const rEnd = flipToBack ? 180 : 0;
      const flipAnim = inner.animate([
        { transform: `rotateY(${rStart}deg)` },
        { transform: `rotateY(${(rStart + rEnd) / 2}deg)`, offset: 0.46 },
        { transform: `rotateY(${rEnd}deg)` },
      ], { duration: dur, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' });

      await Promise.race([
        Promise.all([moveAnim.finished.catch(() => {}), flipAnim.finished.catch(() => {})]),
        new Promise(r => setTimeout(r, Math.max(100, dur + 120))),
      ]);
      outer.remove();
      return sid === this.sessionId;
    }

    async _animateCardKO(cardEl, side, slotIdx, sid) {
      if (!cardEl) return;
      this._spawnFloatNumber(cardEl, '✕ KO! ★', 'crit');
      this._spawnVfxBurst(cardEl, side === 'enemy' ? '#D9AE42' : '#C43E2F', 18);
      this._spawnRingVfx(cardEl, side === 'enemy' ? '#D9AE42' : '#C43E2F', 70);
      const discEl = this.container.querySelector(side === 'player' ? '#discardPileBadge' : '#enemyDiscardBadge');
      if (discEl) {
        const cloneWrap = cardEl.cloneNode(true);
        cloneWrap.style.transform = '';
        cloneWrap.style.visibility = '';
        cardEl.style.visibility = 'hidden';
        await this._animateCardFlipFlight(cardEl, discEl, cloneWrap.outerHTML, {
          durationMs: 310, arcY: side === 'player' ? -44 : 26, startScale: 1.0, endScale: 0.48, spinDeg: 26, flipToBack: true,
        }, sid);
        if (sid === this.sessionId) this._pulseEl(discEl, 'anim-pile-shake', 250);
      } else {
        cardEl.classList.add('anim-card-ko');
        await this._sleep(260, sid);
      }
    }

    async _animateProceduralAttack(atkEl, defEl, { isMagic, isCrit, color, moveName, hits = 1 }, sid) {
      if (!atkEl || !defEl) return;
      const mat = this.container.querySelector('#playmat');
      if (!mat) return;
      this._resizeCanvas();
      const [ax, ay] = this._elCenterInMat(atkEl);
      const [bx, by] = this._elCenterInMat(defEl);
      const dx = bx - ax;
      const dy = by - ay;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const ux = dx / dist;
      const uy = dy / dist;
      const tiltDeg = Math.max(-18, Math.min(18, (dx / 180) * 12));

      atkEl.classList.add('is-attacking-card');
      defEl.classList.add('is-targeted-card');
      const windupChip = moveName ? this._spawnMoveChip(atkEl, moveName, isMagic) : null;
      this.activeArrow = { ax, ay, bx, by, color, progress: 0 };
      if (!this.vfxRaf) this._tickVfx();
      if (!(await this._sleep(180, sid))) { if (windupChip) windupChip.remove(); return; }

      for (let h = 0; h < Math.max(1, hits); h++) {
        if (isMagic) {
          this._pulseEl(atkEl, 'anim-cast-lean', 250);
          this._spawnRingVfx(atkEl, color, 48);
          this.activeArrow = null;
          await this._launchProjectile(atkEl, defEl, { color, coreColor: isCrit ? '#FFF2B2' : '#FFFFFF', radius: isCrit ? 11 : 8, durationMs: 205 }, sid);
          if (sid !== this.sessionId) { if (windupChip) windupChip.remove(); return; }
        } else {
          if (h === 0) {
            const windMs = Math.max(45, 80 / this.speedMult);
            atkEl.style.transition = `transform ${windMs}ms cubic-bezier(.4,0,.2,1)`;
            atkEl.style.transform = `translate(${-ux * 14}px, ${-uy * 14}px) rotate(${(-tiltDeg * 0.45).toFixed(1)}deg) scale(1.06)`;
            if (!(await this._sleep(windMs, sid))) { if (windupChip) windupChip.remove(); return; }
          }
          const lungeMs = Math.max(75, (hits > 1 ? 115 : 175) / this.speedMult);
          atkEl.style.transition = `transform ${lungeMs}ms cubic-bezier(.22,1,.36,1)`;
          atkEl.style.transform = `translate(${(dx * 0.78).toFixed(1)}px, ${(dy * 0.78).toFixed(1)}px) rotate(${tiltDeg.toFixed(1)}deg) scale(1.10)`;
          if (!(await this._sleep(lungeMs, sid))) { if (windupChip) windupChip.remove(); return; }
          this.activeArrow = null;
        }

        const defMs = Math.max(70, 135 / this.speedMult);
        defEl.style.transition = `transform ${defMs}ms ease-out`;
        defEl.style.transform = `translate(${(ux * (isCrit ? 22 : 14)).toFixed(1)}px, ${(uy * (isCrit ? 22 : 14)).toFixed(1)}px) rotate(${isCrit ? 7 : 3}deg)`;
        this._spawnSlashVfx(bx, by, Math.atan2(dy, dx) + h * 0.5, isMagic, isCrit ? '#D9AE42' : color);
        this._spawnRingVfx(defEl, isCrit ? '#D9AE42' : color, isCrit ? 78 : 54);
        this._spawnVfxBurst(defEl, isCrit ? '#D9AE42' : color, isCrit ? 20 : 11);
        if (isCrit && h === 0) this._pulseEl(mat, 'anim-mat-shake', 230);
        SFX.playHit(isMagic, isCrit);

        if (h < hits - 1) {
          atkEl.style.transform = `translate(${(dx * 0.35).toFixed(1)}px, ${(dy * 0.35).toFixed(1)}px) rotate(${(-tiltDeg * 0.4).toFixed(1)}deg) scale(1.04)`;
          defEl.style.transform = '';
          if (!(await this._sleep(65, sid))) { if (windupChip) windupChip.remove(); return; }
        } else {
          await this._sleep(Math.max(55, 115 / this.speedMult), sid);
        }
      }

      if (windupChip) windupChip.remove();
      atkEl.style.transition = `transform ${Math.max(115, 210 / this.speedMult)}ms cubic-bezier(.34,1.35,.64,1)`;
      atkEl.style.transform = '';
      defEl.style.transform = '';
      await this._sleep(Math.max(85, 150 / this.speedMult), sid);
      atkEl.classList.remove('is-attacking-card');
      defEl.classList.remove('is-targeted-card');
      atkEl.style.transition = '';
      defEl.style.transition = '';
    }

    _spawnMoveChip(cardEl, moveName, isMagic) {
      if (!cardEl) return null;
      cardEl.querySelectorAll('.move-windup-chip').forEach(c => c.remove());
      const chip = document.createElement('div');
      chip.className = `move-windup-chip ${isMagic ? 'is-magic' : 'is-phys'}`;
      chip.textContent = `${isMagic ? '✦' : '⚔'} ${moveName}`;
      cardEl.appendChild(chip);
      return chip;
    }

    _spawnRingVfx(targetEl, color = '#D9AE42', maxR = 62) {
      const mat = this.container.querySelector('#playmat');
      if (!mat || !targetEl) return;
      this._resizeCanvas();
      const [cx, cy] = this._elCenterInMat(targetEl);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      this.vfxRings.push({ kind: 'ring', x: cx * dpr, y: cy * dpr, maxR: maxR * dpr, color, width: 4.5 * dpr, life: 1, dpr });
      if (!this.vfxRaf) this._tickVfx();
    }

    _launchProjectile(fromEl, toEl, { color = '#C43E2F', coreColor = '#FFF8DC', radius = 8, durationMs = 230 } = {}, sid = this.sessionId) {
      return new Promise((resolve) => {
        const mat = this.container.querySelector('#playmat');
        if (!mat || !fromEl || !toEl) { resolve(sid === this.sessionId); return; }
        this._resizeCanvas();
        const [ax, ay] = this._elCenterInMat(fromEl);
        const [bx, by] = this._elCenterInMat(toEl);
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const frames = Math.max(5, Math.round((durationMs / this.speedMult) / 16));
        let done = false;
        const finish = () => { if (done) return; done = true; clearTimeout(timer); resolve(sid === this.sessionId); };
        const timer = setTimeout(finish, Math.max(120, (durationMs / this.speedMult) + 180));
        this.vfxProjectiles.push({ ax: ax * dpr, ay: ay * dpr, bx: bx * dpr, by: by * dpr, color, coreColor, radius: radius * dpr, t: 0, speed: 1 / frames, dpr, trail: [], onDone: finish });
        if (!this.vfxRaf) this._tickVfx();
      });
    }

    _spawnSlashVfx(cx, cy, angle, isMagic, color) {
      const mat = this.container.querySelector('#playmat');
      if (!mat) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      this.vfxSlashes.push({ x: cx * dpr, y: cy * dpr, angle, isMagic, color, life: 1, dpr });
      if (!this.vfxRaf) this._tickVfx();
    }

    _spawnFloatNumber(targetEl, text, tone = 'dmg') {
      if (!targetEl) return;
      const now = performance.now();
      const stack = (targetEl._floatTs && now - targetEl._floatTs < 340) ? ((targetEl._floatStack || 0) + 1) % 4 : 0;
      targetEl._floatTs = now;
      targetEl._floatStack = stack;
      const num = document.createElement('div');
      num.className = `float-callout is-${tone}`;
      num.textContent = text;
      num.style.top = `calc(26% + ${stack * 20 - 10}px)`;
      num.style.animationDelay = `${stack * 90}ms`;
      targetEl.appendChild(num);
      setTimeout(() => num.remove(), Math.max(260, 780 / this.speedMult) + stack * 90);
    }

    _setHoverTargetArrow(fromSide, fromIdx) {
      if (!this.container || (this.phase !== 'player' && this.phase !== 'ready')) return;
      this.container.querySelectorAll('.board-slot.is-hover-target').forEach(el => el.classList.remove('is-hover-target'));
      const attackerSlots = fromSide === 'enemy' ? this.enemySlots : this.playerSlots;
      const foes = fromSide === 'enemy' ? this.playerSlots : this.enemySlots;
      const foeSide = fromSide === 'enemy' ? 'player' : 'enemy';
      const attacker = attackerSlots[fromIdx];
      if (!attacker || attacker.hp <= 0) { this._clearHoverTargetArrow(); return; }
      const tIdx = CE.pickTargetSlot(fromIdx, foes);
      if (tIdx < 0) { this._clearHoverTargetArrow(); return; }
      const fromEl = this._getSlotCardEl(fromSide, fromIdx);
      const toEl = this._getSlotCardEl(foeSide, tIdx);
      if (!fromEl || !toEl) { this._clearHoverTargetArrow(); return; }
      const [ax, ay] = this._elCenterInMat(fromEl);
      const [bx, by] = this._elCenterInMat(toEl);
      const target = foes[tIdx];
      const isWeak = CE.isSuperEffective(attacker.affinity, target.affinity);
      const isVuln = target.vulnerable > 0;
      const color = fromSide === 'enemy' ? '#C43E2F' : (isWeak ? '#D9AE42' : '#2E7A56');
      const label = isWeak ? 'WEAK ×1.5' : isVuln ? 'VULN ×1.4' : '';
      this.hoverArrow = { ax, ay, bx, by, color, label };
      const targetSlotEl = this.container.querySelector(`#${foeSide}Slot${tIdx}`);
      if (targetSlotEl) targetSlotEl.classList.add('is-hover-target');
      this._resizeCanvas();
      if (!this.vfxRaf) this._tickVfx();
    }

    _clearHoverTargetArrow() {
      this.hoverArrow = null;
      if (!this.container) return;
      this.container.querySelectorAll('.board-slot.is-hover-target').forEach(el => el.classList.remove('is-hover-target'));
      if (!this.vfxRaf) this._tickVfx();
    }

    _showDeployMatchups(card) {
      if (!this.container || !card || card.cardType === 'item') return;
      for (let i = 0; i < 3; i++) {
        const emptyEl = this.container.querySelector(`#playerSlot${i} .empty-board-slot`);
        if (!emptyEl) continue;
        const opp = this.enemySlots[i];
        if (opp && opp.hp > 0 && CE.isSuperEffective(card.affinity, opp.affinity)) {
          emptyEl.dataset.matchup = 'strong';
        } else if (opp && opp.hp > 0 && CE.isSuperEffective(opp.affinity, card.affinity)) {
          emptyEl.dataset.matchup = 'weak';
        } else {
          delete emptyEl.dataset.matchup;
        }
      }
    }

    _clearDeployMatchups() {
      if (!this.container) return;
      this.container.querySelectorAll('.empty-board-slot[data-matchup]').forEach(el => delete el.dataset.matchup);
    }

    _spawnVfxBurst(targetEl, color = '#C43E2F', count = 12) {
      const mat = this.container.querySelector('#playmat');
      const canvas = this.container.querySelector('#vfxCanvas');
      if (!mat || !canvas || !targetEl) return;
      this._resizeCanvas();
      const [mx, my] = this._elCenterInMat(targetEl);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cx = mx * dpr, cy = my * dpr;
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        const spd = (2.4 + Math.random() * 4.8) * dpr;
        this.vfxParticles.push({ x: cx, y: cy, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, r: (2.8 + Math.random() * 4) * dpr, color, life: 1 });
      }
      if (!this.vfxRaf) this._tickVfx();
    }

    _spawnVictoryConfetti() {
      const mat = this.container.querySelector('#playmat');
      const canvas = this.container.querySelector('#vfxCanvas');
      if (!mat || !canvas) return;
      this._resizeCanvas();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.width;
      const palette = ['#D9AE42', '#C43E2F', '#2E7A56', '#2B5B9E', '#F5CE62', '#FBF4DE'];
      for (let i = 0; i < 38; i++) {
        this.vfxParticles.push({
          petal: true, x: (i / 38) * w + ((i % 3) - 1) * 14 * dpr, y: -12 * dpr - (i % 5) * 18 * dpr,
          vx: (((i * 37) % 11) - 5) * 0.45 * dpr, vy: (2.2 + ((i * 19) % 7) * 0.45) * dpr,
          r: (5 + (i % 3) * 1.8) * dpr, rot: i * 0.5, vrot: (i % 2 === 0 ? 0.14 : -0.14),
          color: palette[i % palette.length], life: 1.4,
        });
      }
      if (!this.vfxRaf) this._tickVfx();
    }

    _tickVfx() {
      const canvas = this.container && this.container.querySelector('#vfxCanvas');
      if (!canvas) { this.vfxRaf = null; return; }
      const ctx = canvas.getContext('2d');
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const arrowToDraw = this.activeArrow || this.hoverArrow;
      if (arrowToDraw) {
        const a = arrowToDraw;
        const mx = (a.ax + a.bx) / 2 + (a.by - a.ay) * 0.12;
        const my = (a.ay + a.by) / 2 - (a.bx - a.ax) * 0.12;
        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(251, 249, 244, 0.85)';
        ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(a.ax, a.ay); ctx.quadraticCurveTo(mx, my, a.bx, a.by); ctx.stroke();
        ctx.strokeStyle = a.color || '#C43E2F';
        ctx.lineWidth = 4; ctx.setLineDash([8, 6]);
        ctx.beginPath(); ctx.moveTo(a.ax, a.ay); ctx.quadraticCurveTo(mx, my, a.bx, a.by); ctx.stroke();
        ctx.setLineDash([]);
        const ang = Math.atan2(a.by - my, a.bx - mx);
        ctx.fillStyle = a.color || '#C43E2F';
        ctx.beginPath();
        ctx.moveTo(a.bx, a.by);
        ctx.lineTo(a.bx - 14 * Math.cos(ang - 0.5), a.by - 14 * Math.sin(ang - 0.5));
        ctx.lineTo(a.bx - 14 * Math.cos(ang + 0.5), a.by - 14 * Math.sin(ang + 0.5));
        ctx.closePath(); ctx.fill();
        if (a.label) {
          const lx = 0.25 * a.ax + 0.5 * mx + 0.25 * a.bx;
          const ly = 0.25 * a.ay + 0.5 * my + 0.25 * a.by;
          ctx.font = '800 10px "JetBrains Mono", monospace';
          const tw = ctx.measureText(a.label).width;
          const pw = tw + 12, ph = 18;
          ctx.fillStyle = '#1C1B18';
          ctx.strokeStyle = a.color || '#D9AE42';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          if (typeof ctx.roundRect === 'function') ctx.roundRect(lx - pw / 2, ly - ph / 2, pw, ph, 9);
          else ctx.rect(lx - pw / 2, ly - ph / 2, pw, ph);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#FBF4DE';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(a.label, lx, ly + 0.5);
        }
        ctx.restore();
      }

      this.vfxRings = this.vfxRings.filter(r => r.life > 0.04);
      for (const r of this.vfxRings) {
        r.life -= 0.06;
        ctx.save();
        ctx.globalAlpha = Math.max(0, r.life);
        ctx.strokeStyle = r.color;
        ctx.lineWidth = Math.max(1.5, r.width * r.life);
        ctx.beginPath(); ctx.arc(r.x, r.y, (1 - r.life) * r.maxR + 10 * r.dpr, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }

      const remProj = [];
      for (const p of this.vfxProjectiles) {
        p.t = Math.min(1, p.t + p.speed);
        const mx = (p.ax + p.bx) / 2 + (p.by - p.ay) * 0.14;
        const my = (p.ay + p.by) / 2 - (p.bx - p.ax) * 0.14;
        const inv = 1 - p.t;
        const px = inv * inv * p.ax + 2 * inv * p.t * mx + p.t * p.t * p.bx;
        const py = inv * inv * p.ay + 2 * inv * p.t * my + p.t * p.t * p.by;
        p.trail.push({ x: px, y: py });
        if (p.trail.length > 7) p.trail.shift();
        ctx.save();
        for (let k = 0; k < p.trail.length; k++) {
          const pt = p.trail[k], frac = (k + 1) / p.trail.length;
          ctx.globalAlpha = frac * 0.65;
          ctx.fillStyle = p.color;
          ctx.beginPath(); ctx.arc(pt.x, pt.y, p.radius * frac * 0.9, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = p.color; ctx.strokeStyle = '#1A1714'; ctx.lineWidth = 1.6 * p.dpr;
        ctx.beginPath(); ctx.arc(px, py, p.radius, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = p.coreColor;
        ctx.beginPath(); ctx.arc(px, py, p.radius * 0.5, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        if (p.t >= 1) { if (p.onDone) p.onDone(); } else remProj.push(p);
      }
      this.vfxProjectiles = remProj;

      this.vfxSlashes = this.vfxSlashes.filter(s => s.life > 0.04);
      for (const s of this.vfxSlashes) {
        s.life -= 0.07;
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.globalAlpha = Math.max(0, s.life);
        if (s.isMagic) {
          ctx.strokeStyle = s.color; ctx.lineWidth = 4 * s.dpr * s.life;
          ctx.beginPath(); ctx.arc(0, 0, (1 - s.life) * 58 * s.dpr + 10 * s.dpr, 0, Math.PI * 2); ctx.stroke();
        } else {
          ctx.rotate(s.angle - 0.55);
          ctx.strokeStyle = '#1A1714'; ctx.lineWidth = 10 * s.dpr * s.life;
          ctx.beginPath(); ctx.arc(0, 0, 42 * s.dpr, -1.1, 0.9); ctx.stroke();
          ctx.strokeStyle = s.color; ctx.lineWidth = 5 * s.dpr * s.life;
          ctx.beginPath(); ctx.arc(0, 0, 42 * s.dpr, -1.0, 0.85); ctx.stroke();
        }
        ctx.restore();
      }

      this.vfxParticles = this.vfxParticles.filter(p => p.life > 0.02);
      for (const p of this.vfxParticles) {
        if (p.petal) {
          p.x += p.vx; p.y += p.vy; p.rot += p.vrot; p.life -= 0.015;
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
          ctx.globalAlpha = Math.min(1, Math.max(0, p.life));
          ctx.fillStyle = p.color; ctx.strokeStyle = '#1A1714'; ctx.lineWidth = 1;
          ctx.fillRect(-p.r, -p.r * 0.55, p.r * 2, p.r * 1.1); ctx.strokeRect(-p.r, -p.r * 0.55, p.r * 2, p.r * 1.1);
          ctx.restore();
        } else {
          p.x += p.vx; p.y += p.vy; p.vx *= 0.92; p.vy *= 0.92; p.life -= 0.05;
          ctx.globalAlpha = Math.max(0, p.life);
          ctx.fillStyle = p.color; ctx.strokeStyle = '#1A1714'; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r * p.life, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;

      if (this.activeArrow || this.vfxRings.length || this.vfxProjectiles.length || this.vfxSlashes.length || this.vfxParticles.length) {
        this.vfxRaf = requestAnimationFrame(() => this._tickVfx());
      } else {
        this.vfxRaf = null;
      }
    }

    async _showDice({ mode = '2d6', d1 = 1, d2 = 1, formula = '2d6', totalText = '—', tone = '', sid }) {
      const tray = this.container.querySelector('#diceTray');
      const slot = this.container.querySelector('#diceVisualSlot');
      const form = this.container.querySelector('#diceFormula');
      const tot = this.container.querySelector('#diceTotal');
      if (!tray || !slot || !form || !tot) return;
      tray.dataset.tone = '';
      const draw = (a, b) => { slot.innerHTML = mode === '1d6' ? Art.renderDieFaceSVG(a, 26) : Art.renderDieFaceSVG(a, 26) + Art.renderDieFaceSVG(b, 26); };
      if (this.speedMult < 4) {
        tray.classList.add('is-rolling');
        SFX.playDiceRoll();
        for (let i = 0; i < 3; i++) {
          draw(CE.rollDie(6), CE.rollDie(6));
          if (!(await this._sleep(40, sid))) return;
        }
        tray.classList.remove('is-rolling');
      }
      draw(d1, d2);
      form.textContent = formula;
      tot.textContent = totalText;
      tray.dataset.tone = tone;
      if (tone === 'crit') SFX.playDiceCrit();
    }

    _setCallout(rollTag, main, sub, tone = '') {
      const pill = this.container && this.container.querySelector('#calloutPill');
      const tag = this.container && this.container.querySelector('#rollTypeTag');
      const m = this.container && this.container.querySelector('#calloutMain');
      const sb = this.container && this.container.querySelector('#calloutSub');
      if (!pill || !tag || !m || !sb) return;
      tag.textContent = rollTag;
      tag.dataset.tone = tone;
      m.textContent = main;
      sb.textContent = sub;
      pill.dataset.tone = tone;
    }

    _log(msg, cls = '') {
      const body = this.container && this.container.querySelector('#battleLogBody');
      if (!body) return;
      const line = document.createElement('div');
      line.className = `log-line ${cls}`;
      line.textContent = msg;
      body.appendChild(line);
      while (body.children.length > 220) body.removeChild(body.firstChild);
      body.scrollTop = body.scrollHeight;
    }
  }

  global.BattleController = BattleController;
})(typeof window !== 'undefined' ? window : globalThis);
