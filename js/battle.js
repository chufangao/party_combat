/* =================================================================
   Pocket Arena — 10v10 Deck Duel Controller (4-Slot Kit Edition)
   - Symmetric 10-card player deck vs 10-card opponent deck
   - Real hand cycling: Pin 1 card, Pitch 1×/turn (+1⚡+1🃏), Flush rest
   - Drag-to-Lane (S1–S3), Drag-to-Center Combo Cast, Drag-to-DISC Pitch
   - First to 3★ KOs (Prize Stars) or empty enemy board + deck wins!
   - Full rigid-body zero-distortion animations for BOTH sides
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
      this.autoPlay = false;
      this.battleStarted = false;
      this._autoLoopRunning = false;
      this.logOpen = false;
      this.sideTab = 'preview'; // 'preview' | 'log'
      this._previewTarget = null;
      this._previewSig = '';
      this.sessionId = 0;
      this.phase = 'idle'; // 'ready' | 'enemy' | 'player' | 'clash' | 'ended'

      // Symmetric 10-card duel state
      this.enemySlots = [null, null, null];
      this.playerSlots = [null, null, null];
      this.drawPile = [];
      this.hand = [];
      this.handKeys = [];
      this.discardPile = [];
      this.pinnedHandKey = null;
      this.selectedHandKey = null;
      this._emptyClashWarnedTurn = -1;
      this._activeDragCleanup = null;
      this._tutorialStep = null;
      this.pitchUsedTurn = false;
      this.energy = 3;
      this.maxEnergy = 3;
      this.bonusEnergyNextTurn = 0;
      this.stormCount = 0;
      this.fateDie = 6;
      this.playerPrizes = 0;

      this.enemyDrawPile = [];
      this.enemyHand = [];
      this.enemyDiscardPile = [];
      this.enemyEnergy = 3;
      this.enemyBonusEnergyNextTurn = 0;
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
      this.selectedAttackerSlot = null;
      this._dragAttackerSlot = null;
      this._unattackedWarnedTurn = -1;
      this.meta = null;
    }

    _freshTelemetry() {
      return { peakPoison: 0, peakShield: 0, peakBurn: 0, peakStorm: 0, pitchesUsed: 0, comboCastsUsed: 0, upgradesApplied: 0 };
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
      this.autoPlay = false;
      this._autoLoopRunning = false;
      this.actionBusy = false;
      this.selectedHandKey = null;
      this.selectedAttackerSlot = null;
      this._dragAttackerSlot = null;
      this._tutorialStep = null;
      this._emptyClashWarnedTurn = -1;
      this._unattackedWarnedTurn = -1;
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
        if (mat) {
          delete mat.dataset.phase;
          delete mat.dataset.controlMode;
        }
        const hab = this.container.querySelector('#handActionBar');
        if (hab) hab.hidden = true;
        const tut = this.container.querySelector('#tutCoachBar');
        if (tut) tut.hidden = true;
        this.container.querySelectorAll('.battle-ready-overlay, .flying-card-ghost, .flying-card-back, .flying-flip-card, .dragging-card-ghost, .combo-cast-stage-card, .combo-drop-halo, .playmat-phase-banner, .move-windup-chip, .orb-float-callout, .ally-ready-badge, .target-dmg-badge').forEach(el => el.remove());
        this.container.querySelectorAll('.is-drag-over, .is-drop-preview, .is-combo-preview, .has-active-turn, .is-turn-active, .is-slot-landed, .is-pitch-ready, .is-pitch-hot, .is-equip-target, .is-equip-over, .is-tap-target, .is-hover-target, .is-ready-attacker, .is-selected-attacker, .is-acted-ally, .is-attack-target, .is-drag-target-hot, .tut-spotlight, .is-ready-pulse, .anim-nudge-card').forEach(el => {
          el.classList.remove('is-drag-over', 'is-drop-preview', 'is-combo-preview', 'has-active-turn', 'is-turn-active', 'is-slot-landed', 'is-pitch-ready', 'is-pitch-hot', 'is-equip-target', 'is-equip-over', 'is-tap-target', 'is-hover-target', 'is-ready-attacker', 'is-selected-attacker', 'is-acted-ally', 'is-attack-target', 'is-drag-target-hot', 'tut-spotlight', 'is-ready-pulse', 'anim-nudge-card');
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
              <span class="battle-mode-pill" id="battleModePill" data-state="ready">READY · MANUAL</span>
              <button class="btn btn-sm btn-ghost" id="autoToggleBtn" type="button" disabled title="Start battle first to manually enable Auto mode">Auto: OFF</button>
              <button class="btn btn-ghost btn-sm" id="battleSpeedBtn">${SPEEDS[this.speedIdx].label}</button>
              <button class="btn btn-ghost btn-sm" id="battleLogToggle">${this.logOpen ? 'Hide Log' : 'Log'}</button>
              <button class="btn btn-ghost btn-sm" id="battleRestartBtn" type="button" title="Reset duel to Ready screen">↻</button>
            </div>
          </div>

          <div class="battle-layout ${this.logOpen ? 'has-log' : ''}">
            <div class="playmat sts-playmat" id="playmat">
              <canvas class="playmat-vfx" id="vfxCanvas"></canvas>
              <div class="tut-coach-bar" id="tutCoachBar" hidden></div>
              <span class="mat-corner tl"></span><span class="mat-corner tr"></span>
              <span class="mat-corner bl"></span><span class="mat-corner br"></span>

              <!-- Compact Opponent 10-Card Deck Strip + Prize Score -->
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

              <!-- Center Clash / Energy / Storm / Dice / Action Bar -->
              <div class="clash-wrap">
                <div class="sts-center-bar">
                  <div class="sts-energy-group">
                    <div class="energy-orb" id="energyOrb" title="Turn Energy: 3⚡ base (+1⚡ on Fate d6 5–6) · Pitch +1⚡">
                      <span class="e-bolt">⚡</span><strong id="energyVal">3/3</strong>
                    </div>
                    <span class="combo-chip" id="comboChip" hidden>STORM ×0</span>
                  </div>

                  <div class="callout-pill sts-callout" id="calloutPill">
                    <div class="callout-top-row">
                      <span class="roll-type-tag" id="rollTypeTag">TURN 1</span>
                      <span class="callout-main" id="calloutMain">10v10 Duel</span>
                    </div>
                    <span class="callout-sub" id="calloutSub">Play cards, Attack with allies, then End Turn.</span>
                  </div>

                  <div class="sts-right-actions">
                    <div class="dice-tray compact-dice" id="diceTray" title="2d6 Attack: 2=×0.5 · 3–5=×0.8 · 6–8=×1.0 · 9–10=×1.25 · 11–12=×1.5 CRIT | Fate d6: 1–4=3⚡ · 5–6=4⚡">
                      <div class="die-slot" id="diceVisualSlot">${Art.renderDieFaceSVG(6, 26)}${Art.renderDieFaceSVG(5, 26)}</div>
                      <div class="dice-readout"><span class="dice-formula" id="diceFormula">2d6</span><strong class="dice-total" id="diceTotal">—</strong></div>
                    </div>
                    <button class="btn btn-primary clash-btn" id="clashBtn" type="button">End Turn →</button>
                  </div>
                </div>
                <div class="turn-hint-strip" id="turnHintStrip">Play cards with ⚡ · Tap your glowing fighters to Attack · First to 3★ KOs wins</div>
              </div>

              <!-- Player 3-Slot Row -->
              <div class="board-row player-row" id="playerRow">
                ${[0, 1, 2].map(i => `<div class="board-slot player-slot" id="playerSlot${i}" data-slot="${i}"></div>`).join('')}
              </div>

              <!-- Fanned Player Hand Tray -->
              <div class="hand-dock" id="handDock">
                <!-- Selected Hand Card / Attacker Quick Action Bar -->
                <div class="hand-action-bar" id="handActionBar" hidden></div>
                <div class="pile-badge" id="drawPileBadge" title="Draw Pile"><span>DRAW</span><strong id="drawCount">10</strong></div>
                <div class="hand-fan" id="handFan"></div>
                <div class="pile-badge is-discard" id="discardPileBadge" title="Discard Pile — Drag or tap a card here to Pitch (+1⚡ & Draw +1) once/turn"><span>DISC</span><strong id="discardCount">0</strong><em class="pitch-drop-lbl" id="pitchDropLbl">PITCH</em></div>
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

      container.querySelector('#autoToggleBtn').addEventListener('click', () => {
        if (!this.battleStarted || (this.phase !== 'player' && this.phase !== 'enemy' && this.phase !== 'clash')) return;
        SFX.playClick();
        this.autoPlay = !this.autoPlay;
        if (this.autoPlay) {
          this.selectedHandKey = null;
          this.selectedAttackerSlot = null;
          this._renderHandActionBar();
          if (this._tutorialStep !== null) this._endTutorial(true);
        }
        this._syncModeHUD();
        const pill = container.querySelector('#battleModePill');
        if (pill) this._pulseEl(pill, 'anim-chip-pop', 300);
        if (this.autoPlay && this.phase === 'player' && !this._autoLoopRunning) {
          this._runAutoPlayerTurn();
        }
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
          if (window.innerWidth < 1024 && this.sideTab === 'log') {
            this.logOpen = true;
          }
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

      // Tap-to-deploy / tap-to-equip on player slots when a hand card is selected
      [0, 1, 2].forEach(slotIdx => {
        const slotEl = container.querySelector(`#playerSlot${slotIdx}`);
        if (!slotEl) return;
        slotEl.addEventListener('click', (e) => {
          if (this.phase !== 'player' || this.actionBusy || this.autoPlay || !this.selectedHandKey) return;
          const hIdx = this.handKeys.indexOf(this.selectedHandKey);
          if (hIdx < 0) return;
          const card = this.hand[hIdx];
          if (!card) return;
          const isItem = card.cardType === 'item';
          const u = this.playerSlots[slotIdx];
          const isOccupied = Boolean(u && u.hp > 0);
          if (isItem && isOccupied && (u.attachedItems || []).length < 3) {
            e.stopPropagation();
            this._equipItemToSlot(hIdx, slotIdx);
          } else if (!isItem && !isOccupied) {
            e.stopPropagation();
            this._playHandCardToSlot(hIdx, slotIdx);
          }
        });
      });

      // Tap DISC badge or Pitch chip to pitch currently selected hand card
      const tryPitchSelected = () => {
        if (this.phase !== 'player' || this.actionBusy || this.autoPlay || this.pitchUsedTurn) return;
        if (!this.selectedHandKey) {
          this._setCallout('PITCH', 'Select or drag a card to DISC', '1×/turn: +1⚡ Energy & Draw +1 card.', 'init');
          return;
        }
        const hIdx = this.handKeys.indexOf(this.selectedHandKey);
        if (hIdx >= 0) this._pitchHandCard(hIdx);
      };
      const discBadgeClick = container.querySelector('#discardPileBadge');
      if (discBadgeClick) discBadgeClick.addEventListener('click', tryPitchSelected);

      container.querySelector('#clashBtn').addEventListener('click', () => {
        if (this.phase !== 'player' || this.actionBusy || this.autoPlay) return;
        // Guard against accidentally ending turn with 0 fighters on board
        const hasBoardFighter = this.playerSlots.some(u => u && u.hp > 0);
        const hasPlayableFighter = this.hand.some(c => c.cardType !== 'item' && CE.getEffectiveCost(c, this.playerSlots) <= this.energy);
        const canPitchToDig = !this.pitchUsedTurn && this.hand.length > 0;
        if (!hasBoardFighter && (hasPlayableFighter || canPitchToDig) && this._emptyClashWarnedTurn !== this.roundNum) {
          this._emptyClashWarnedTurn = this.roundNum;
          SFX.playClick();
          const fan = container.querySelector('#handFan');
          if (fan) {
            fan.querySelectorAll('.variant-hand').forEach((el, i) => {
              const c = this.hand[i];
              if (c && c.cardType !== 'item' && CE.getEffectiveCost(c, this.playerSlots) <= this.energy) {
                this._pulseEl(el, 'anim-nudge-card', 500);
              }
            });
          }
          const s0 = container.querySelector('#playerSlot0 .empty-board-slot');
          if (s0) this._pulseEl(s0, 'is-drop-preview', 900);
          this._setCallout('PLAY A FIGHTER!', 'Tap or drag a card to S1–S3 first!', 'Or tap End Turn again to pass.', 'fumble');
          return;
        }
        // Guard against accidentally ending turn while fighters can still attack
        const hasLivingEnemy = this.enemySlots.some(u => u && u.hp > 0);
        const readySlots = [0, 1, 2].filter(i => this.playerSlots[i] && this.playerSlots[i].hp > 0 && !this.playerSlots[i].hasAttacked);
        if (readySlots.length > 0 && hasLivingEnemy && this._unattackedWarnedTurn !== this.roundNum) {
          this._unattackedWarnedTurn = this.roundNum;
          SFX.playClick();
          readySlots.forEach(i => {
            const cEl = this._getSlotCardEl('player', i);
            if (cEl) this._pulseEl(cEl, 'anim-nudge-card', 500);
          });
          this._setCallout(
            'FIGHTERS READY!',
            `${readySlots.length} ally can still attack!`,
            'Tap a glowing ally to attack, or tap End Turn again.',
            'init'
          );
          return;
        }
        SFX.playClick();
        if (this._tutorialStep !== null) this._endTutorial(true);
        this.selectedHandKey = null;
        this.selectedAttackerSlot = null;
        this._renderHandActionBar();
        this.endPlayerTurn();
      });

      this._syncSidePanelTab();
      this._renderCardPreview(null);
      this._resizeCanvas();
      this.prepareEncounter();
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
        if (isDesktop) {
          logBtn.textContent = showLogTab ? 'Card Details' : 'Log';
        } else {
          logBtn.textContent = this.logOpen ? 'Hide Log' : 'Log';
        }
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
            <p>Hover or tap a card to inspect.</p>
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
      const cost = CE.getEffectiveCost(card, side === 'enemy' ? this.enemySlots : this.playerSlots);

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
          <div class="bcp-item-tip">⚙ Drag onto an Ally to upgrade.</div>
          ${grantSlot ? `
            <div class="bcp-kit-list">
              <div class="bcp-sec-label">Bonus Slot (+8/+12 if full)</div>
              <div class="bcp-kit-card tone-${grantSlot.tone}">
                <div class="bcp-kit-head">
                  <span class="ability-trigger">+${grantSlot.kind}</span>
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

        const mySlots = side === 'enemy' ? this.enemySlots : this.playerSlots;
        const foeSlots = side === 'enemy' ? this.playerSlots : this.enemySlots;
        const myIdx = entity ? mySlots.indexOf(entity) : -1;
        const tIdx = (entity && myIdx >= 0 && (side === 'player' || side === 'enemy')) ? CE.pickTargetSlot(myIdx, foeSlots) : -1;
        const targetEnt = tIdx >= 0 ? foeSlots[tIdx] : null;
        const tWeak = Boolean(targetEnt && CE.isSuperEffective(entity.affinity, targetEnt.affinity));
        const targetNoteHtml = targetEnt
          ? `<div class="bcp-target-note">🎯 Attacks S${tIdx + 1} (${targetEnt.name})${tWeak ? ' · <b>WEAK ×1.5</b>' : ''}${targetEnt.vulnerable > 0 ? ' · <b>VULN ×1.4</b>' : ''}</div>`
          : '';

        sig = `${entity ? entity.uid : card.id}:${side}:${curHp}/${maxHp}:${atk}:${def}:${spd}:${shield}:${poison}:${burn}:${vuln}:${kitIds.join(',')}:${attachedList.map(i => i.id).join(',')}:${targetEnt ? `${targetEnt.uid}:${targetEnt.hp}:${targetEnt.vulnerable}` : ''}`;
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
          ${targetNoteHtml}
        `;

        const kitHtml = kitIds.map((slId, idx) => {
          const sl = CE.KIT_SLOTS[slId];
          if (!sl) return '';
          return `
            <div class="bcp-kit-card tone-${sl.tone}">
              <div class="bcp-kit-head">
                <span class="ability-trigger">${sl.kind}</span>
                <strong>${sl.icon} ${sl.name}</strong>
              </div>
              <p>${sl.full}</p>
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
            <div class="bcp-sec-label">Kit (${kitIds.length}/4)${weakAff ? ` · Weak to ${weakAff.label}` : ''}</div>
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
            <span class="bcp-cost-badge">⚡${cost}</span>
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
      const autoBtn = this.container.querySelector('#autoToggleBtn');
      const pill = this.container.querySelector('#battleModePill');
      const mat = this.container.querySelector('#playmat');
      const clashBtn = this.container.querySelector('#clashBtn');
      const isActivePhase = this.phase === 'enemy' || this.phase === 'player' || this.phase === 'clash';
      const autoUnlocked = this.battleStarted && isActivePhase;

      if (autoBtn) {
        autoBtn.disabled = !autoUnlocked;
        autoBtn.textContent = (autoUnlocked && this.autoPlay) ? 'Auto: ON' : 'Auto: OFF';
        autoBtn.className = `btn btn-sm ${(autoUnlocked && this.autoPlay) ? 'btn-gold' : 'btn-ghost'}`;
        autoBtn.title = !autoUnlocked
          ? 'Start battle first to manually enable Auto mode'
          : (this.autoPlay ? 'Switch back to Manual control' : 'Manually enable Auto battle AI');
      }

      let state = 'ready';
      let label = 'READY · MANUAL';
      if (this.phase === 'ended') {
        state = 'ended';
        label = 'DUEL COMPLETE';
      } else if (this.phase === 'ready' || (!this.battleStarted && this.phase === 'idle')) {
        state = 'ready';
        label = 'READY · MANUAL';
      } else if (!this.battleStarted) {
        state = 'enemy';
        label = 'STARTING…';
      } else if (this.autoPlay) {
        state = 'auto';
        label = (this.phase === 'clash' || this.phase === 'enemy') ? 'AUTO · FOE TURN' : 'AUTO · PLAYING';
      } else if (this.phase === 'clash') {
        state = 'clash';
        label = 'ENEMY ATTACK';
      } else if (this.phase === 'enemy') {
        state = 'enemy';
        label = 'MANUAL · FOE TURN';
      } else if (this.phase === 'player') {
        state = 'player';
        label = 'MANUAL · YOUR TURN';
      }

      if (pill) {
        pill.dataset.state = state;
        pill.textContent = label;
      }

      if (mat) {
        mat.dataset.phase = this.phase === 'idle' ? 'ready' : this.phase;
        mat.dataset.controlMode = (autoUnlocked && this.autoPlay) ? 'auto' : 'manual';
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
        } else if (this.phase === 'clash') {
          clashBtn.disabled = true;
          clashBtn.textContent = 'Enemy Turn…';
        } else if (this.phase === 'enemy') {
          clashBtn.disabled = true;
          clashBtn.textContent = 'Foe Turn…';
        } else if (this.autoPlay) {
          clashBtn.disabled = true;
          clashBtn.textContent = 'Auto Playing…';
        } else {
          clashBtn.disabled = this.actionBusy;
          clashBtn.textContent = 'End Turn →';
        }
      }
    }

    // Guarantee an empty board never gets stuck with an all-item / unaffordable hand
    _ensurePlayableFighterInHand(side) {
      const slots = side === 'player' ? this.playerSlots : this.enemySlots;
      const hand = side === 'player' ? this.hand : this.enemyHand;
      const drawPile = side === 'player' ? this.drawPile : this.enemyDrawPile;
      const discardPile = side === 'player' ? this.discardPile : this.enemyDiscardPile;
      const energy = side === 'player' ? this.energy : this.enemyEnergy;

      if (slots.some(u => u && u.hp > 0)) return { rescued: false, added: 0 };
      const hasPlayable = () => hand.some(c => c && c.cardType !== 'item' && CE.getEffectiveCost(c, slots) <= energy);
      if (hasPlayable()) return { rescued: false, added: 0 };

      const pickLowestFighter = (pile) => {
        let bestIdx = -1;
        let bestCost = 999;
        for (let i = 0; i < pile.length; i++) {
          const c = pile[i];
          if (!c || c.cardType === 'item') continue;
          const cost = CE.getEffectiveCost(c, slots);
          if (cost < bestCost) {
            bestCost = cost;
            bestIdx = i;
          }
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
          let repIdx = -1;
          for (let i = hand.length - 1; i >= 0; i--) {
            if (side !== 'player' || this.handKeys[i] !== this.pinnedHandKey) {
              repIdx = i;
              break;
            }
          }
          if (repIdx < 0) repIdx = hand.length - 1;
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

      // Safety floor: if a fighter is in hand but costs more than energy on an empty board, bump energy
      let minFighterCost = 999;
      hand.forEach(c => {
        if (c && c.cardType !== 'item') {
          minFighterCost = Math.min(minFighterCost, CE.getEffectiveCost(c, slots));
        }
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

    _selectHandCard(handKey, explainIfBlocked = false) {
      if (!handKey || !this.container) return;
      const idx = this.handKeys.indexOf(handKey);
      if (idx < 0) return;
      const card = this.hand[idx];
      if (!card) return;
      const isItem = card.cardType === 'item';
      const eCost = CE.getEffectiveCost(card, this.playerSlots);
      const hasAllyTarget = !isItem || this.playerSlots.some(u => u && u.hp > 0 && (u.attachedItems || []).length < 3);

      this.selectedHandKey = handKey;
      this.selectedAttackerSlot = null;
      SFX.playClick();
      if (window.innerWidth >= 1024 && this.sideTab !== 'preview') {
        this.sideTab = 'preview';
        this._syncSidePanelTab();
      }
      this._renderCardPreview(card, null, isItem ? 'item' : 'hand');
      this._renderBoardAndHand();

      if (explainIfBlocked) {
        if (eCost > this.energy) {
          const eOrb = this.container.querySelector('#energyOrb');
          if (eOrb) this._pulseEl(eOrb, 'anim-pile-shake', 300);
          this._spawnOrbFloat(`Need ⚡${eCost}`, 'spend');
          this._setCallout(
            'LOW ENERGY',
            `Need ⚡${eCost} Energy (${this.energy} left)`,
            this.pitchUsedTurn ? 'Attack with allies or hit End Turn →' : 'Pitch a card to DISC for +1⚡ & +1 Draw!',
            'fumble'
          );
        } else if (!hasAllyTarget) {
          const s0 = this.container.querySelector('#playerSlot0 .empty-board-slot');
          if (s0) this._pulseEl(s0, 'is-drop-preview', 700);
          this._setCallout('NO ALLY', 'Deploy a Fighter first!', 'Gear attaches onto a living ally in S1–S3.', 'fumble');
        }
      }
    }

    _selectAttackerSlot(slotIdx) {
      if (this.phase !== 'player' || this.actionBusy || this.autoPlay) return;
      const ent = this.playerSlots[slotIdx];
      if (!ent || ent.hp <= 0 || ent.hasAttacked) return;
      const hasLivingEnemy = this.enemySlots.some(u => u && u.hp > 0);
      if (!hasLivingEnemy) return;
      SFX.playClick();
      this.selectedHandKey = null;
      this.selectedAttackerSlot = (this.selectedAttackerSlot === slotIdx) ? null : slotIdx;
      if (this.selectedAttackerSlot !== null) {
        if (window.innerWidth >= 1024 && this.sideTab !== 'preview') {
          this.sideTab = 'preview';
          this._syncSidePanelTab();
        }
        this._renderCardPreview(this._resolveCardForEntity(ent), ent, 'player');
        this._setCallout(
          'PICK TARGET 🎯',
          `${ent.name} ready to attack!`,
          'Tap any glowing enemy card to strike.',
          'init'
        );
      }
      this._renderBoardAndHand();
    }

    _renderHandActionBar() {
      const bar = this.container && this.container.querySelector('#handActionBar');
      if (!bar) return;

      // Clear previous tap targets & matchup badges
      this.container.querySelectorAll('#playerRow .board-slot.is-tap-target').forEach(el => el.classList.remove('is-tap-target'));
      this._clearDeployMatchups();

      if (this.phase === 'player' && !this.autoPlay && this.selectedAttackerSlot !== null) {
        const ent = this.playerSlots[this.selectedAttackerSlot];
        if (ent && ent.hp > 0 && !ent.hasAttacked && this.enemySlots.some(u => u && u.hp > 0)) {
          const cardObj = this._resolveCardForEntity(ent);
          bar.hidden = false;
          bar.innerHTML = `
            <div class="hab-info">
              <strong>⚔ ${ent.name}</strong>
              <span>Tap any glowing enemy to attack!</span>
            </div>
            <div class="hab-actions">
              <button class="hab-btn" id="habInfoBtn" type="button" aria-label="Inspect card">i</button>
              <button class="hab-btn" id="habCancelAtkBtn" type="button">× Cancel</button>
            </div>
          `;
          const infoBtn = bar.querySelector('#habInfoBtn');
          if (infoBtn && cardObj) {
            infoBtn.addEventListener('click', (e) => {
              e.stopPropagation();
              SFX.playClick();
              this.app.openInspectModal(cardObj);
            });
          }
          const cancelBtn = bar.querySelector('#habCancelAtkBtn');
          if (cancelBtn) {
            cancelBtn.addEventListener('click', (e) => {
              e.stopPropagation();
              SFX.playClick();
              this.selectedAttackerSlot = null;
              this._renderBoardAndHand();
            });
          }
          return;
        }
        this.selectedAttackerSlot = null;
      }

      if (this.phase !== 'player' || this.autoPlay || !this.selectedHandKey) {
        bar.hidden = true;
        bar.innerHTML = '';
        return;
      }
      const idx = this.handKeys.indexOf(this.selectedHandKey);
      if (idx < 0 || !this.hand[idx]) {
        this.selectedHandKey = null;
        bar.hidden = true;
        bar.innerHTML = '';
        return;
      }

      const card = this.hand[idx];
      const isItem = card.cardType === 'item';
      const eCost = CE.getEffectiveCost(card, this.playerSlots);
      const hasAllyTarget = !isItem || this.playerSlots.some(u => u && u.hp > 0 && (u.attachedItems || []).length < 3);
      const lowEnergy = eCost > this.energy;
      const playable = !lowEnergy && hasAllyTarget;
      const emptyIdx = this.playerSlots.findIndex(u => !u || u.hp <= 0);
      const boardFull = emptyIdx < 0;

      // Highlight valid tap targets directly on board slots
      if (playable) {
        for (let i = 0; i < 3; i++) {
          const u = this.playerSlots[i];
          const isOccupied = Boolean(u && u.hp > 0);
          const slotEl = this.container.querySelector(`#playerSlot${i}`);
          if (!slotEl) continue;
          if ((isItem && isOccupied && (u.attachedItems || []).length < 3) || (!isItem && !isOccupied)) {
            slotEl.classList.add('is-tap-target');
          }
        }
        if (!isItem && !boardFull) this._showDeployMatchups(card);
      }

      let subText = '';
      let primaryLabel = '';
      if (lowEnergy) {
        subText = `Need ⚡${eCost} Energy (${this.energy} left)${this.pitchUsedTurn ? '' : ' · Pitch +1⚡'}`;
      } else if (!hasAllyTarget) {
        subText = 'Deploy a Fighter first to attach Gear!';
      } else if (isItem) {
        subText = `${card.shortEffect || 'Upgrade Ally'} · Tap an ally or button`;
        primaryLabel = '⚙ Equip';
      } else if (boardFull) {
        const playSlot = (card.kit || []).map(id => CE.KIT_SLOTS[id]).find(s => s && s.kind === 'PLAY');
        subText = `Board full → Combo Cast: ${playSlot ? playSlot.short : 'Effect'}`;
        primaryLabel = '✦ Cast';
      } else {
        subText = `⚡${eCost} · Tap S${emptyIdx + 1} or button`;
        primaryLabel = `⚔ Play S${emptyIdx + 1}`;
      }

      const isPinned = this.pinnedHandKey === this.selectedHandKey;
      bar.hidden = false;
      bar.innerHTML = `
        <div class="hab-info ${playable ? '' : 'is-blocked'}">
          <strong>${isItem ? `${card.icon || '⚙'} ` : ''}${card.name}</strong>
          <span>${subText}</span>
        </div>
        <div class="hab-actions">
          ${playable ? `<button class="hab-btn ${isItem ? 'is-gold' : 'is-primary'}" id="habPlayBtn" type="button">${primaryLabel}</button>` : ''}
          <button class="hab-btn ${isPinned ? 'is-gold' : ''}" id="habPinBtn" type="button" title="${isPinned ? 'Unpin card' : 'Keep this card for next turn'}">${isPinned ? '📌 Kept' : '📌 Pin'}</button>
          ${!this.pitchUsedTurn ? `<button class="hab-btn is-pitch" id="habPitchBtn" type="button" title="Discard for +1 Energy & Draw +1">♻ Pitch</button>` : ''}
          <button class="hab-btn" id="habInfoBtn" type="button" aria-label="Inspect card">i</button>
          <button class="hab-btn" id="habCloseBtn" type="button" aria-label="Close">×</button>
        </div>
      `;

      const playBtn = bar.querySelector('#habPlayBtn');
      if (playBtn) {
        playBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (this.phase !== 'player' || this.actionBusy) return;
          this.selectedHandKey = null;
          this._renderHandActionBar();
          if (isItem) this._equipItemToSlot(idx, -1);
          else this._playHandCardToSlot(idx, emptyIdx, { forceComboCast: boardFull });
        });
      }
      const pinBtn = bar.querySelector('#habPinBtn');
      if (pinBtn) {
        pinBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (this.phase !== 'player' || this.actionBusy) return;
          SFX.playClick();
          const hk = this.handKeys[idx];
          this.pinnedHandKey = (this.pinnedHandKey === hk) ? null : hk;
          if (this._tutorialStep === 2) this._advanceTutorial('pin');
          this._renderBoardAndHand();
          this._setCallout(
            this.pinnedHandKey ? 'PINNED 📌' : 'UNPINNED',
            this.pinnedHandKey ? `Holding ${card.name} for next turn!` : `${card.name} will flush to DISC.`,
            this.pinnedHandKey ? 'Kept for next turn.' : 'Discards at turn end.',
            this.pinnedHandKey ? 'init' : ''
          );
        });
      }
      const pitchBtn = bar.querySelector('#habPitchBtn');
      if (pitchBtn) {
        pitchBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (this.phase !== 'player' || this.actionBusy || this.pitchUsedTurn) return;
          this.selectedHandKey = null;
          this._renderHandActionBar();
          this._pitchHandCard(idx);
        });
      }
      const infoBtn = bar.querySelector('#habInfoBtn');
      if (infoBtn) {
        infoBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          SFX.playClick();
          this.app.openInspectModal(card);
        });
      }
      const closeBtn = bar.querySelector('#habCloseBtn');
      if (closeBtn) {
        closeBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.selectedHandKey = null;
          this._renderBoardAndHand();
        });
      }
    }

    _syncTurnHint() {
      const strip = this.container && this.container.querySelector('#turnHintStrip');
      if (!strip) return;
      if (this.phase === 'ended') {
        strip.textContent = 'Match complete!';
        return;
      }
      if (this.phase === 'enemy' || this.phase === 'clash') {
        strip.textContent = 'Enemy Turn — surviving foes act!';
        return;
      }
      if (this.phase === 'ready' || this.phase === 'idle') {
        strip.textContent = 'Play cards with ⚡ · Tap your glowing fighters to Attack · First to 3★ KOs wins';
        return;
      }
      if (this.selectedAttackerSlot !== null) {
        strip.textContent = '🎯 Tap any glowing Enemy to roll 2d6 & attack! (11–12 = CRIT ×1.5)';
        return;
      }
      const hasBoardFighter = this.playerSlots.some(u => u && u.hp > 0);
      const hasEnemy = this.enemySlots.some(u => u && u.hp > 0);
      const readyCount = this.playerSlots.filter(u => u && u.hp > 0 && !u.hasAttacked).length;
      if (!hasBoardFighter) {
        strip.textContent = 'Step 1: Play a Fighter into S1–S3 · First to 3★ KOs wins';
      } else if (readyCount > 0 && hasEnemy) {
        strip.textContent = '⚔ Tap/drag Ally → Enemy · Or play cards';
      } else if (!hasEnemy) {
        strip.textContent = 'Enemy board cleared! Hit End Turn → for next wave';
      } else {
        strip.textContent = '✓ All fighters acted · Play cards or hit End Turn →';
      }
    }

    _updateTurnGuidance() {
      if (!this.container) return;
      const clashBtn = this.container.querySelector('#clashBtn');
      const discBadge = this.container.querySelector('#discardPileBadge');
      this._syncTurnHint();
      if (!clashBtn) return;

      const isPlayer = this.phase === 'player' && !this.actionBusy && !this.autoPlay;
      const hasBoardFighter = this.playerSlots.some(u => u && u.hp > 0);
      const hasLivingEnemy = this.enemySlots.some(u => u && u.hp > 0);
      const readyCount = this.playerSlots.filter(u => u && u.hp > 0 && !u.hasAttacked).length;
      const playableCount = this.hand.filter(c => {
        if (!c) return false;
        const isItem = c.cardType === 'item';
        const hasAlly = !isItem || this.playerSlots.some(u => u && u.hp > 0 && (u.attachedItems || []).length < 3);
        return hasAlly && CE.getEffectiveCost(c, this.playerSlots) <= this.energy;
      }).length;

      const shouldPulseEnd = isPlayer && hasBoardFighter && (readyCount === 0 || !hasLivingEnemy) && playableCount === 0;
      clashBtn.classList.toggle('is-ready-pulse', shouldPulseEnd);
      clashBtn.classList.toggle('is-end-muted', isPlayer && readyCount > 0 && hasLivingEnemy);

      if (discBadge) {
        const urgePitch = isPlayer && playableCount === 0 && !this.pitchUsedTurn && this.hand.length > 0 && readyCount === 0;
        discBadge.classList.toggle('is-pitch-ready', urgePitch);
      }
    }

    // ---------- Non-Blocking 4-Step Interactive Battle Tutorial ----------
    _startTutorial(force = false) {
      if (force) {
        this.app.state.tutorialSeen = false;
        this.app.saveState();
      }
      if (this.app.state.tutorialSeen || this.autoPlay || this.phase !== 'player') return;
      this._tutorialStep = 0;
      this._renderTutorialStep();
    }

    _renderTutorialStep() {
      if (!this.container) return;
      this.container.querySelectorAll('.tut-spotlight').forEach(el => el.classList.remove('tut-spotlight'));
      const bar = this.container.querySelector('#tutCoachBar');
      if (!bar) return;

      if (this._tutorialStep === null || this.phase === 'ended' || this.autoPlay) {
        bar.hidden = true;
        bar.innerHTML = '';
        return;
      }

      const steps = [
        {
          badge: 'STEP 1/4',
          title: 'Play a Fighter',
          body: 'Tap or drag a fighter from hand into S1–S3.',
          target: '#handFan',
          pos: 'top',
          nextLabel: 'Next →',
        },
        {
          badge: 'STEP 2/4',
          title: 'Attack an Enemy!',
          body: 'Tap your glowing ⚔ READY fighter, then tap any enemy to roll 2d6 & strike!',
          target: '#playerRow',
          pos: 'top',
          nextLabel: 'Next →',
        },
        {
          badge: 'STEP 3/4',
          title: 'Gear & Energy ⚡',
          body: 'Attach ⚙ Gear onto allies, or match top-right icons for −1⚡.',
          target: '#energyOrb',
          pos: 'top',
          nextLabel: 'Next →',
        },
        {
          badge: 'STEP 4/4',
          title: 'Hit End Turn →',
          body: 'Surviving enemies strike back on their turn. First to 3★ KOs wins!',
          target: '#clashBtn',
          pos: 'top',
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
        if (this._tutorialStep >= 3) this._endTutorial(true);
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
      } else if (this._tutorialStep === 1 && trigger === 'attack') {
        this._tutorialStep = 2;
        this._renderTutorialStep();
      } else if (this._tutorialStep === 2 && (trigger === 'second-play' || trigger === 'equip' || trigger === 'pitch' || trigger === 'pin')) {
        this._tutorialStep = 3;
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
      this.autoPlay = false;
      this._autoLoopRunning = false;
      this.roundNum = 1;
      this._previewTarget = null;
      this._previewSig = '';
      this.playerSlots = [null, null, null];
      this.enemySlots = [null, null, null];
      this.drawPile = this._buildPlayerDrawDeck();
      this.hand = [];
      this.handKeys = [];
      this.discardPile = [];
      this.pinnedHandKey = null;
      this.selectedHandKey = null;
      this.selectedAttackerSlot = null;
      this._dragAttackerSlot = null;
      this._emptyClashWarnedTurn = -1;
      this._unattackedWarnedTurn = -1;
      this.pitchUsedTurn = false;
      this.energy = 3;
      this.maxEnergy = 3;
      this.bonusEnergyNextTurn = 0;
      this.stormCount = 0;
      this.playerPrizes = 0;

      this.enemyDrawPile = this._buildDeckCards(meta.enemyDeckIds || CD.STARTER_DECK_IDS);
      this.enemyHand = [];
      this.enemyDiscardPile = [];
      this.enemyEnergy = 3;
      this.enemyBonusEnergyNextTurn = 0;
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
          <p class="ready-subcopy">10v10 Duel · First to 3★ KOs</p>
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
      this.autoPlay = false;
      this._autoLoopRunning = false;
      this._previewTarget = null;
      this._previewSig = '';
      this._syncModeHUD();

      this._log(`═══ 10v10 DUEL: ${this.meta.title} (${this.meta.deckLabel}) ═══`, 'heading');
      this._showPhaseBanner('⚔ BATTLE START!', `${this.meta.deckLabel} · First to 3★ KOs`, 'wave', 680, sid);
      if (!(await this._sleep(220, sid))) return;

      this.battleStarted = true;
      this._syncModeHUD();
      const autoBtn = this.container && this.container.querySelector('#autoToggleBtn');
      if (autoBtn) this._pulseEl(autoBtn, 'anim-chip-pop', 420);

      await this._beginRound(sid);
    }

    startNewEncounter() {
      this.prepareEncounter();
    }

    async _beginRound(sid) {
      if (sid !== this.sessionId) return;
      if (this._checkMatchEnd(sid)) return;
      await this._runEnemyTurn(sid);
      if (sid !== this.sessionId) return;
      if (this._checkMatchEnd(sid)) return;
      await this._beginPlayerTurn(sid);
    }

    _drawCardsFor(side, n) {
      const drawPile = side === 'player' ? this.drawPile : this.enemyDrawPile;
      const hand = side === 'player' ? this.hand : this.enemyHand;
      const discard = side === 'player' ? this.discardPile : this.enemyDiscardPile;
      const maxHand = side === 'player' ? 6 : 5;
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
      for (let i = 0; i < 5; i++) {
        jobs.push((async () => {
          if (i > 0 && !(await this._sleep(i * 45, sid))) return;
          const backHtml = `<div class="flying-card-back-inner ${side === 'enemy' ? 'is-enemy-back' : ''}">印</div>`;
          await this._animateElementFlight(discEl, drawEl, backHtml, {
            durationMs: 250, arcY: side === 'player' ? -50 : 34, endScale: 0.72, spinDeg: (i % 2 === 0 ? -12 : 12),
          }, sid);
        })());
      }
      await Promise.all(jobs);
      this._pulseEl(drawEl, 'anim-pile-shake', 300);
      SFX.playDiceRoll();
    }

    async _animateEnemyDraw(count, sid) {
      const drawEl = this.container.querySelector('#enemyDrawBadge');
      const fanEl = this.container.querySelector('#enemyHandFan');
      if (!drawEl || !fanEl || count <= 0) return;
      for (let k = 0; k < count; k++) {
        this._pulseEl(drawEl, 'anim-pile-pulse', 180);
        await this._animateElementFlight(drawEl, fanEl, `<div class="flying-card-back-inner is-enemy-back">印</div>`, {
          durationMs: 165, arcY: 20, endScale: 0.56, spinDeg: -6 + k * 4,
        }, sid);
        if (sid !== this.sessionId) return;
        if (k < count - 1) await this._sleep(35, sid);
      }
    }

    async _animateCardDraw(startHandIdx, count, sid) {
      if (count <= 0) return;
      const drawEl = this.container.querySelector('#drawPileBadge');
      const fan = this.container.querySelector('#handFan');
      if (!drawEl || !fan) return;
      const handEls = Array.from(fan.querySelectorAll('.variant-hand'));
      try {
        for (let k = 0; k < count; k++) {
          const el = handEls[startHandIdx + k];
          if (el) el.style.visibility = 'hidden';
        }
        for (let k = 0; k < count; k++) {
          const el = handEls[startHandIdx + k];
          if (!el) continue;
          this._pulseEl(drawEl, 'anim-pile-pulse', 200);
          const cloneWrap = el.cloneNode(true);
          cloneWrap.style.visibility = '';
          cloneWrap.style.transform = '';
          await this._animateCardFlipFlight(drawEl, el, cloneWrap.outerHTML, {
            durationMs: 240, arcY: -44, startScale: 0.58, endScale: 1.0, spinDeg: -8 + k * 4, flipFromBack: true,
          }, sid);
          if (sid !== this.sessionId) return;
          el.style.visibility = '';
          this._pulseEl(el, 'anim-hand-draw-in', 220);
          SFX.playCardFlip();
          if (k < count - 1) await this._sleep(40, sid);
        }
      } finally {
        handEls.forEach(el => { if (el) el.style.visibility = ''; });
      }
    }

    // ---------- Opponent AI Turn (Symmetric 10-Card Deck + Animations!) ----------
    async _runEnemyTurn(sid) {
      this.phase = 'enemy';
      this.enemyStormCount = 0;
      this.enemySlots.forEach(u => u && u.clearTempBuffs());
      const aiLevel = (this.meta && this.meta.aiLevel) || 1;

      const fate = CE.rollFateEnergyDie();
      this.enemyEnergy = fate.total + this.enemyBonusEnergyNextTurn;
      this.enemyBonusEnergyNextTurn = 0;

      // Flush leftover enemy hand, then draw 4
      if (this.enemyHand.length > 0) {
        this.enemyDiscardPile.push(...this.enemyHand);
        this.enemyHand = [];
      }
      const drawRes = this._drawCardsFor('enemy', 4);
      this._ensurePlayableFighterInHand('enemy');
      this._renderBoardAndHand();
      if (drawRes.reshuffled) {
        await this._animateReshuffle('enemy', sid);
        if (sid !== this.sessionId) return;
      }
      this._setCallout(`OPPONENT • TURN ${this.roundNum}`, `${this.meta.deckLabel} Drawing…`, `Fate d6=${fate.die} → ⚡${this.enemyEnergy} Energy`, 'init');
      await this._animateEnemyDraw(drawRes.drawn, sid);
      if (sid !== this.sessionId) return;

      let pitchUsed = false;
      let actions = 0;
      while (sid === this.sessionId && actions < 6) {
        actions++;
        const dec = CE.decideEnemyTurn({
          hand: this.enemyHand,
          energy: this.enemyEnergy,
          friendlySlots: this.enemySlots,
          enemySlots: this.playerSlots,
          aiLevel,
          stormCount: this.enemyStormCount,
          pitchUsed,
        });
        if (dec.action === 'end') break;

        if (dec.action === 'pitch') {
          pitchUsed = true;
          const pCard = this.enemyHand.splice(dec.handIdx, 1)[0];
          if (pCard) {
            this.enemyDiscardPile.push(pCard);
            this.enemyEnergy += 1;
            const eFan = this.container.querySelector('#enemyHandFan');
            const eDisc = this.container.querySelector('#enemyDiscardBadge');
            if (eFan && eDisc) {
              await this._animateElementFlight(eFan, eDisc, `<div class="flying-card-back-inner is-enemy-back">印</div>`, {
                durationMs: 200, arcY: 16, endScale: 0.56, spinDeg: 18,
              }, sid);
              if (sid !== this.sessionId) return;
            }
            const dr = this._drawCardsFor('enemy', 1);
            this._renderBoardAndHand();
            this._log(`  FOE pitched ${pCard.name} (+1⚡, Draw +${dr.drawn})`, 'info');
            if (dr.reshuffled) await this._animateReshuffle('enemy', sid);
            if (dr.drawn > 0) await this._animateEnemyDraw(dr.drawn, sid);
            if (sid !== this.sessionId) return;
          }
          continue;
        }

        if (dec.action === 'equip') {
          const itemCard = this.enemyHand[dec.handIdx];
          const targetEnt = this.enemySlots[dec.slotIdx];
          if (!itemCard || !targetEnt || targetEnt.hp <= 0) continue;
          const cost = CE.getEffectiveCost(itemCard, this.enemySlots);
          if (cost > this.enemyEnergy) break;
          this.enemyEnergy -= cost;
          this.enemyHand.splice(dec.handIdx, 1);
          this.enemyDiscardPile.push(itemCard);
          this.enemyStormCount++;

          const eFan = this.container.querySelector('#enemyHandFan');
          const targetEl = this.container.querySelector(`#enemySlot${dec.slotIdx}`);
          const tempItemEl = CR.createCardElement(itemCard, { variant: 'hand', playable: true });
          if (eFan && targetEl) {
            await this._animateCardFlipFlight(eFan, targetEl, tempItemEl.outerHTML, {
              durationMs: 260, arcY: 20, startScale: 0.56, endScale: 0.96, flipFromBack: true,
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
          const cardEl = this._getSlotCardEl('enemy', dec.slotIdx);
          if (cardEl && upRes) {
            this._pulseEl(cardEl, 'anim-card-upgrade', 420);
            this._spawnRingVfx(cardEl, '#C79A24', 68);
            this._spawnVfxBurst(cardEl, '#D9AE42', 14);
            CR.triggerSlotHighlight(cardEl, { name: `${itemCard.icon || '⚙'} ${itemCard.name}`, toast: upRes.detail, tone: 'gold' });
          }
          SFX.playRarityChime(3);
          this._log(`  FOE EQUIP S${dec.slotIdx + 1}: ${itemCard.name} → ${targetEnt.name} (${upRes ? upRes.detail : 'Upgraded'})`, 'attack');
          this._setCallout('FOE UPGRADED!', `${itemCard.icon || '⚙'} ${itemCard.name} → ${targetEnt.name}`, upRes ? upRes.detail : '', 'ability');
          if (eqReshuffled) await this._animateReshuffle('enemy', sid);
          if (drawn > 0) await this._animateEnemyDraw(drawn, sid);
          const zaps = CE.triggerStormConduits(this.enemySlots, this.playerSlots);
          if (zaps.length) {
            await this._animateStormZaps(zaps, 'enemy', sid);
            if (sid !== this.sessionId) return;
            await this._resolvePendingKOs(sid);
            if (sid !== this.sessionId || this._checkMatchEnd(sid)) return;
          }
          if (sid !== this.sessionId) return;
          await this._sleep(220, sid);
          continue;
        }

        if (dec.action === 'play') {
          const card = this.enemyHand[dec.handIdx];
          if (!card) break;
          const cost = CE.getEffectiveCost(card, this.enemySlots);
          if (cost > this.enemyEnergy) break;
          this.enemyEnergy -= cost;
          this.enemyHand.splice(dec.handIdx, 1);
          this.enemyStormCount++;
          const isComboCast = dec.forceComboCast || dec.slotIdx < 0 || (this.enemySlots[dec.slotIdx] && this.enemySlots[dec.slotIdx].hp > 0);
          const deployIdx = isComboCast ? -1 : dec.slotIdx;
          const ent = CD.cardToEntity(card, 0);

          const eFan = this.container.querySelector('#enemyHandFan');
          const targetEl = isComboCast
            ? (this.container.querySelector('#calloutPill') || this.container.querySelector('#playmat'))
            : this.container.querySelector(`#enemySlot${deployIdx}`);
          const tempCardEl = CR.createCardElement(card, { variant: 'hand', playable: true });
          const frontHtml = tempCardEl.outerHTML;
          if (!isComboCast) {
            this.enemySlots[deployIdx] = ent;
          } else {
            this.enemyDiscardPile.push(card);
          }

          if (eFan && targetEl) {
            await this._animateCardFlipFlight(eFan, targetEl, frontHtml, {
              durationMs: 270, arcY: 22, startScale: 0.56, endScale: isComboCast ? 1.08 : 1.0, flipFromBack: true,
            }, sid);
            if (sid !== this.sessionId) return;
          }

          let playReshuffled = false;
          const playEv = CE.applyPlaySlot({
            actor: ent, card, actorSlotIdx: isComboCast ? 1 : deployIdx, isSupportCast: isComboCast,
            friendlySlots: this.enemySlots, enemySlots: this.playerSlots,
            drawFn: (k) => { const r = this._drawCardsFor('enemy', k); playReshuffled = playReshuffled || r.reshuffled; return r.drawn; },
            grantEnergyFn: (e) => { this.enemyEnergy += e; },
          });

          this._renderBoardAndHand();
          const originEl = isComboCast ? (this.container.querySelector('#calloutPill') || this._getSlotCardEl('enemy', 1)) : this._getSlotCardEl('enemy', deployIdx);
          if (!isComboCast && originEl) {
            this._pulseEl(originEl, 'anim-card-deploy', 320);
            this._spawnRingVfx(originEl, (CE.ARCHETYPES[card.archetype] || {}).color || '#C43E2F', 60);
          }
          await this._animatePlaySlotVfx(playEv, 'enemy', isComboCast ? 1 : deployIdx, originEl, sid);
          if (sid !== this.sessionId) return;

          this._log(`  FOE ${isComboCast ? 'CAST' : `S${deployIdx + 1}`}: ${card.name} — ${playEv.detail}`, 'attack');

          if (!isComboCast && ent.hasSlot('trg_mirror')) {
            const mEv = CE.triggerMirrorEcho(ent, this.playerSlots, 'enemy');
            if (mEv) {
              const mEl = this._getSlotCardEl('enemy', deployIdx);
              if (mEl) CR.updateBattleCardHUD(mEl, ent);
              await this._animateMirrorEcho(mEv, 'enemy', deployIdx, sid);
            }
          }

          // Storm Conduit zaps from enemy board
          const zaps = CE.triggerStormConduits(this.enemySlots, this.playerSlots);
          if (zaps.length) {
            await this._animateStormZaps(zaps, 'enemy', sid);
            if (sid !== this.sessionId) return;
          }

          if (playReshuffled) await this._animateReshuffle('enemy', sid);
          if (playEv.drawnCount > 0) await this._animateEnemyDraw(playEv.drawnCount, sid);

          await this._resolvePendingKOs(sid);
          if (sid !== this.sessionId) return;
          if (this._checkMatchEnd(sid)) return;
          await this._sleep(160, sid);
        }
      }

      // Sweep unused enemy hand cards to enemy discard
      if (this.enemyHand.length > 0) {
        this.enemyDiscardPile.push(...this.enemyHand);
        this.enemyHand = [];
        this._renderBoardAndHand();
      }
    }

    // ---------- Player Turn (Full Hand Agency: Play, Pitch 1×, Pin 1, Combo Cast) ----------
    async _beginPlayerTurn(sid) {
      if (sid !== this.sessionId) return;
      this.phase = 'player';
      this.actionBusy = true;
      this.selectedHandKey = null;
      this.selectedAttackerSlot = null;
      this._dragAttackerSlot = null;
      this._unattackedWarnedTurn = -1;
      this.pitchUsedTurn = false;
      this.stormCount = 0;
      this.turnOrderMap = {};
      this.activeTurnKey = null;
      this.playerSlots.forEach(u => {
        if (u && u.hp > 0) {
          u.clearTempBuffs();
          u.hasAttacked = false;
          u.bonusStrikeUsed = false;
        }
      });
      this._syncModeHUD();

      let fate = { die: 6, bonus: 0, total: 3 };
      let prevHandLen = 0;
      let drawRes = { drawn: 0, reshuffled: false };
      let completed = false;
      try {
        this._showPhaseBanner(`TURN ${this.roundNum}`, 'Your Turn', 'turn', 580, sid);

        // Start-of-player-turn status ticks (Poison, Wildfire, Immortal Drain) on surviving allies
        let anyTick = false;
        for (let i = 0; i < 3; i++) {
          const ally = this.playerSlots[i];
          if (!ally || ally.hp <= 0) continue;
          const evs = CE.triggerTurnStart(ally, 'player', this.enemySlots);
          for (const ev of evs) {
            anyTick = true;
            const aEl = this._getSlotCardEl('player', i);
            if (aEl) CR.updateBattleCardHUD(aEl, ally);
            if (ev.kind === 'poison') {
              this._pulseEl(aEl, 'anim-poison-tick', 340);
              this._spawnVfxBurst(aEl, '#2E7A56', 12);
              this._spawnFloatNumber(aEl, `−${ev.amount} ☠`, 'poison');
              SFX.playPoison();
            } else if (ev.kind === 'wildfire') {
              ev.hitSlots.forEach(hs => {
                const fEl = this._getSlotCardEl('enemy', hs.slotIdx);
                if (fEl) {
                  CR.updateBattleCardHUD(fEl, this.enemySlots[hs.slotIdx]);
                  this._spawnFloatNumber(fEl, '+2 🔥', 'crit');
                }
              });
              if (aEl) CR.triggerSlotHighlight(aEl, { slotId: ev.slotId, name: ev.name, toast: ev.toast, tone: 'crit' });
            } else if (ev.kind === 'overheal') {
              this._pulseEl(aEl, 'anim-heal-pulse', 360);
              this._spawnRingVfx(aEl, '#2E7A56', 54);
              this._spawnFloatNumber(aEl, ev.toast, 'heal');
              if (aEl) CR.triggerSlotHighlight(aEl, { slotId: ev.slotId, name: ev.name, toast: ev.toast, tone: 'heal' });
              SFX.playHeal();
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
        const bonus = this.bonusEnergyNextTurn;
        this.bonusEnergyNextTurn = 0;
        this.maxEnergy = fate.total + bonus;
        this.energy = this.maxEnergy;

        // Clear pin marker if card no longer exists
        if (this.pinnedHandKey && !this.handKeys.includes(this.pinnedHandKey)) this.pinnedHandKey = null;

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
          formula: bonus > 0 ? `FATE d6 (+${bonus})` : 'FATE d6',
          totalText: `⚡${this.energy}`,
          tone: fate.bonus > 0 || bonus > 0 ? 'crit' : 'init', sid,
        });
        if (sid !== this.sessionId) return;

        const eOrb = this.container.querySelector('#energyOrb');
        if (eOrb) {
          this._pulseEl(eOrb, 'anim-energy-gain', 380);
          this._spawnOrbFloat(bonus > 0 ? `+⚡${this.energy} (TEMPEST!)` : `+⚡${this.energy}`, fate.bonus > 0 || bonus > 0 ? 'crit' : 'gain');
          if (fate.bonus > 0 || bonus > 0) this._spawnVfxBurst(eOrb, '#D9AE42', 12);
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

      const boardFullNow = this.playerSlots.every(u => u && u.hp > 0);
      const hasReady = this.playerSlots.some(u => u && u.hp > 0 && !u.hasAttacked);
      const turnSub = boardFullNow
        ? 'Board full — tap glowing allies to Attack or Combo Cast!'
        : hasReady
          ? 'Play a card, or tap a glowing ally to Attack!'
          : fate.bonus > 0
            ? 'Rolled 5–6 (+1⚡ bonus)! Play a fighter to S1–S3.'
            : prevHandLen > 0
              ? `Kept 📌 card + drew ${drawRes.drawn}.`
              : 'Play a fighter, or tap a glowing ally to Attack!';
      this._setCallout(
        `TURN ${this.roundNum}`,
        `Fate d6=${fate.die} → ⚡${this.energy} Energy`,
        turnSub,
        fate.bonus > 0 ? 'crit' : ''
      );
      this._log(`— Turn ${this.roundNum}: Fate d6=${fate.die} → ⚡${this.energy}, Hand=${this.hand.length} —`, 'info');
      this._recordTelemetry();
      this._updateTurnGuidance();

      if (this.autoPlay) {
        this._runAutoPlayerTurn();
      } else if (this.roundNum === 1 && !this.app.state.tutorialSeen) {
        this._startTutorial(false);
      }
    }

    _pickSmartAutoTarget(playerSlotIdx) {
      const attacker = this.playerSlots[playerSlotIdx];
      if (!attacker || attacker.hp <= 0) return -1;
      let bestIdx = -1;
      let bestScore = -9999;
      for (let i = 0; i < 3; i++) {
        const foe = this.enemySlots[i];
        if (!foe || foe.hp <= 0) continue;
        const p = CE.previewAttackDamage(attacker, foe, this.stormCount);
        let sc = p.estDmg;
        if (p.estDmg >= foe.hp) sc += 60;
        if (p.weakMult > 1) sc += 35;
        if (p.vulnMult > 1) sc += 20;
        if (i === playerSlotIdx) sc += 10;
        sc -= foe.hp * 0.15;
        if (sc > bestScore) { bestScore = sc; bestIdx = i; }
      }
      return bestIdx;
    }

    async _runAutoPlayerTurn() {
      if (this._autoLoopRunning || !this.battleStarted || !this.autoPlay) return;
      const sid = this.sessionId;
      this._autoLoopRunning = true;
      try {
        await this._sleep(260, sid);
        while (sid === this.sessionId && this.phase === 'player' && this.autoPlay && this.battleStarted) {
          if (this.actionBusy) { await this._sleep(70, sid); continue; }
          const dec = CE.decideEnemyTurn({
            hand: this.hand,
            energy: this.energy,
            friendlySlots: this.playerSlots,
            enemySlots: this.enemySlots,
            aiLevel: 2,
            stormCount: this.stormCount,
            pitchUsed: this.pitchUsedTurn,
          });
          if (dec.action === 'pitch') {
            await this._pitchHandCard(dec.handIdx);
            await this._sleep(160, sid);
          } else if (dec.action === 'equip') {
            await this._equipItemToSlot(dec.handIdx, dec.slotIdx);
            await this._sleep(190, sid);
          } else if (dec.action === 'play') {
            await this._playHandCardToSlot(dec.handIdx, dec.slotIdx, { forceComboCast: dec.forceComboCast });
            await this._sleep(190, sid);
          } else {
            break;
          }
        }
        // Auto-attack with each ready player fighter using smart targeting
        for (let i = 0; i < 3; i++) {
          if (sid !== this.sessionId || this.phase !== 'player' || !this.autoPlay || !this.battleStarted) break;
          while (this.actionBusy && sid === this.sessionId) { await this._sleep(60, sid); }
          const u = this.playerSlots[i];
          if (!u || u.hp <= 0 || u.hasAttacked) continue;
          const tIdx = this._pickSmartAutoTarget(i);
          if (tIdx < 0) break;
          this.actionBusy = true;
          try {
            await this._executeSingleFighterAttack('player', i, tIdx, sid, { allowManualBonus: false });
          } finally {
            if (sid === this.sessionId) {
              this.actionBusy = false;
              this._syncModeHUD();
            }
          }
          if (sid !== this.sessionId || this._checkMatchEnd(sid)) return;
          await this._sleep(180, sid);
        }
        if (sid === this.sessionId && this.phase === 'player' && this.autoPlay && this.battleStarted) {
          await this._sleep(180, sid);
          this.endPlayerTurn();
        }
      } finally {
        if (sid === this.sessionId) this._autoLoopRunning = false;
      }
    }

    async _pitchHandCard(handIdx, opts = {}) {
      if (this.phase !== 'player' || this.actionBusy || this.pitchUsedTurn) return;
      const card = this.hand[handIdx];
      if (!card) return;
      const sid = this.sessionId;
      this.actionBusy = true;
      const cbPre = this.container.querySelector('#clashBtn');
      if (cbPre) cbPre.disabled = true;

      try {
        const fan = this.container.querySelector('#handFan');
        const handEl = fan ? fan.querySelectorAll('.variant-hand')[handIdx] : null;
        const discEl = this.container.querySelector('#discardPileBadge');
        const fromSource = opts.fromRect || handEl;
        const ghostHtml = handEl ? (() => { const c = handEl.cloneNode(true); c.style.transform = ''; c.style.visibility = ''; return c.outerHTML; })() : `<div class="flying-card-back-inner">印</div>`;

        if (handEl) handEl.style.visibility = 'hidden';
        if (fromSource && discEl) {
          await this._animateCardFlipFlight(fromSource, discEl, ghostHtml, {
            durationMs: 250, arcY: -36, startScale: 1.0, endScale: 0.50, spinDeg: 22, flipToBack: true,
          }, sid);
          if (sid !== this.sessionId) return;
          this._pulseEl(discEl, 'anim-pile-pulse', 240);
        }

        const key = this.handKeys[handIdx];
        if (this.pinnedHandKey === key) this.pinnedHandKey = null;
        this.hand.splice(handIdx, 1);
        this.handKeys.splice(handIdx, 1);
        this.discardPile.push(card);
        this.pitchUsedTurn = true;
        this.energy += 1;
        this.telemetry.pitchesUsed++;

        const prevLen = this.hand.length;
        const dr = this._drawCardsFor('player', 1);
        this._renderBoardAndHand();

        const eOrb = this.container.querySelector('#energyOrb');
        if (eOrb) {
          this._pulseEl(eOrb, 'anim-energy-gain', 360);
          this._spawnOrbFloat('+1⚡ PITCH!', 'crit');
        }
        SFX.playCardFlip();

        if (dr.reshuffled) {
          await this._animateReshuffle('player', sid);
          if (sid !== this.sessionId) return;
        }
        if (dr.drawn > 0) {
          await this._animateCardDraw(prevLen, dr.drawn, sid);
          if (sid !== this.sessionId) return;
        }

        this._log(`♻ Pitched ${card.name} → +1⚡ Energy & Drew +${dr.drawn}!`, 'info');
        this._setCallout('PITCHED!', `${card.name} → +1⚡ & +${dr.drawn} Draw`, 'Continue or Clash.', 'init');
        if (this._tutorialStep === 2) this._advanceTutorial('pitch');
      } finally {
        this.selectedHandKey = null;
        this.actionBusy = false;
        this._syncModeHUD();
        this._updateTurnGuidance();
      }
    }

    async _playHandCardToSlot(handIdx, slotIdx = -1, opts = {}) {
      if (this.phase !== 'player' || this.actionBusy) return;
      const card = this.hand[handIdx];
      if (!card) return;
      if (card.cardType === 'item') return this._equipItemToSlot(handIdx, slotIdx, opts);
      const cost = CE.getEffectiveCost(card, this.playerSlots);
      if (cost > this.energy) {
        const eOrb = this.container.querySelector('#energyOrb');
        if (eOrb) this._pulseEl(eOrb, 'anim-pile-shake', 300);
        this._spawnOrbFloat(`Need ⚡${cost}`, 'spend');
        this._setCallout('LOW ENERGY', `Need ⚡${cost} Energy`, this.pitchUsedTurn ? 'Hit End Turn →' : 'Pitch to DISC for +1⚡', 'fumble');
        return;
      }

      const sid = this.sessionId;
      this.actionBusy = true;
      const clashBtnPre = this.container.querySelector('#clashBtn');
      if (clashBtnPre) clashBtnPre.disabled = true;
      let stageEl = null;

      try {
        const mat = this.container.querySelector('#playmat');
        const emptyIdx = this.playerSlots.findIndex(u => !u || u.hp <= 0);
        const deployIdx = opts.forceComboCast ? -1 : ((slotIdx >= 0 && (!this.playerSlots[slotIdx] || this.playerSlots[slotIdx].hp <= 0)) ? slotIdx : emptyIdx);
        const isComboCast = deployIdx < 0;

        const fan = this.container.querySelector('#handFan');
        const handEl = fan ? fan.querySelectorAll('.variant-hand')[handIdx] : null;
        const centerStageEl = this.container.querySelector('#calloutPill') || mat;
        const targetSlotEl = isComboCast ? centerStageEl : this.container.querySelector(`#playerSlot${deployIdx}`);
        const discEl = this.container.querySelector('#discardPileBadge');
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
            durationMs: isComboCast ? 245 : 275,
            arcY: -54, endScale: isComboCast ? 1.16 : 1.06,
            pitchX: isComboCast ? -12 : -18,
            spinDeg: isComboCast ? -4 : (deployIdx - 1) * 5,
            sizeW: handW, sizeH: handH,
          }, sid);
          if (sid !== this.sessionId) return;
        }

        let stageRect = null;
        if (isComboCast && mat && centerStageEl) {
          const matR = mat.getBoundingClientRect();
          const cR = centerStageEl.getBoundingClientRect();
          stageEl = document.createElement('div');
          stageEl.className = 'combo-cast-stage-card';
          stageEl.style.width = `${Math.max(40, handW)}px`;
          stageEl.style.height = `${Math.max(50, handH)}px`;
          stageEl.style.left = `${cR.left - matR.left + (cR.width - handW) / 2}px`;
          stageEl.style.top = `${cR.top - matR.top + (cR.height - handH) / 2}px`;
          stageEl.style.setProperty('--stage-glow', arch.color);
          stageEl.innerHTML = ghostHtml;
          mat.appendChild(stageEl);
          stageRect = stageEl.getBoundingClientRect();
        }

        // Real deck cycling: deployed fighters STAY on board; only Combo Casts enter Discard!
        const key = this.handKeys[handIdx];
        if (this.pinnedHandKey === key) this.pinnedHandKey = null;
        this.energy -= cost;
        this.hand.splice(handIdx, 1);
        this.handKeys.splice(handIdx, 1);
        this.stormCount++;
        if (isComboCast) {
          this.discardPile.push(card);
          this.telemetry.comboCastsUsed++;
        }

        const flair = (this.app.state.flair && this.app.state.flair[card.id]) || 0;
        const eqId = this.app.state.equippedItems && this.app.state.equippedItems[card.id];
        const eqItem = eqId ? CD.CARD_BY_ID[eqId] : null;
        const incomingEnt = CD.cardToEntity(card, flair, eqItem);
        if (!isComboCast) this.playerSlots[deployIdx] = incomingEnt;

        const prevHandLen = this.hand.length;
        let drewReshuffled = false;
        const playEv = CE.applyPlaySlot({
          actor: incomingEnt,
          card,
          actorSlotIdx: isComboCast ? 1 : deployIdx,
          isSupportCast: isComboCast,
          friendlySlots: this.playerSlots,
          enemySlots: this.enemySlots,
          drawFn: (k) => { const r = this._drawCardsFor('player', k); drewReshuffled = drewReshuffled || r.reshuffled; return r.drawn; },
          grantEnergyFn: (e) => { this.energy += e; },
        });

        SFX.playRarityChime(this.stormCount >= 3 ? 5 : isComboCast ? 4 : card.rarityTier >= 4 ? 3 : 2);
        this._renderBoardAndHand();

        const originEl = isComboCast ? (stageEl || this.container.querySelector('#calloutPill') || this._getSlotCardEl('player', 1)) : this._getSlotCardEl('player', deployIdx);
        if (!isComboCast && originEl) {
          const slotWrap = this.container.querySelector(`#playerSlot${deployIdx}`);
          if (slotWrap) this._pulseEl(slotWrap, 'is-slot-landed', 360);
          this._pulseEl(originEl, 'anim-card-deploy', 340);
          this._spawnRingVfx(originEl, arch.color, 66);
          this._spawnVfxBurst(originEl, arch.color, 14);
          CR.triggerSlotHighlight(originEl, { slotId: playEv.slotId, name: playEv.name, toast: playEv.detail, tone: playEv.tone });
        } else if (isComboCast && originEl) {
          this._spawnRingVfx(originEl, arch.color, 84);
          this._spawnVfxBurst(originEl, arch.color, 18);
          this._showPhaseBanner(`${playEv.name.toUpperCase()}!`, `${card.name} · ${playEv.detail}`, 'surge', 520, sid);
        }

        await this._animatePlaySlotVfx(playEv, 'player', isComboCast ? 1 : deployIdx, originEl, sid);
        if (sid !== this.sessionId) return;

        // Player Mirror Echo on deploy
        if (!isComboCast && incomingEnt.hasSlot('trg_mirror')) {
          const mEv = CE.triggerMirrorEcho(incomingEnt, this.enemySlots, 'player');
          if (mEv) {
            const mEl = this._getSlotCardEl('player', deployIdx);
            if (mEl) CR.updateBattleCardHUD(mEl, incomingEnt);
            await this._animateMirrorEcho(mEv, 'player', deployIdx, sid);
          }
          if (sid !== this.sessionId) return;
        }

        // Storm Conduit zaps from ANY card played!
        const zaps = CE.triggerStormConduits(this.playerSlots, this.enemySlots);
        if (zaps.length) {
          await this._animateStormZaps(zaps, 'player', sid);
          if (sid !== this.sessionId) return;
        }

        // Energy gain orb float (Mana Surge / Blood Ritual)
        if (playEv.energyGain > 0 && eOrb) {
          this._pulseEl(eOrb, 'anim-energy-gain', 380);
          this._spawnOrbFloat(`+⚡${playEv.energyGain}!`, 'crit');
        }

        // Flip Combo Cast face-down to Discard Pile
        if (isComboCast && discEl) {
          const flipFrom = stageEl ? stageEl.getBoundingClientRect() : (stageRect || centerStageEl);
          if (stageEl) { stageEl.remove(); stageEl = null; }
          this._animateCardFlipFlight(flipFrom, discEl, ghostHtml, {
            durationMs: 265, arcY: -26, startScale: 1.0, endScale: 0.50, spinDeg: 24, flipToBack: true,
          }, sid).then(() => {
            if (sid === this.sessionId && discEl) this._pulseEl(discEl, 'anim-pile-pulse', 220);
          });
        }

        // Draw cards triggered by Arcane Insight / Mana Surge
        if (drewReshuffled) {
          await this._animateReshuffle('player', sid);
          if (sid !== this.sessionId) return;
        }
        if (playEv.drawnCount > 0) {
          await this._animateCardDraw(prevHandLen, playEv.drawnCount, sid);
          if (sid !== this.sessionId) return;
        }

        await this._resolvePendingKOs(sid);
        if (sid !== this.sessionId) return;

        this._recordTelemetry();
        this._log(`✦ ${isComboCast ? 'CAST' : `S${deployIdx + 1}`}: ${card.name} — ${playEv.detail}`, 'win');
        this._setCallout(
          this.stormCount >= 3 ? `STORM ×${this.stormCount}!` : isComboCast ? 'COMBO CAST!' : playEv.name.toUpperCase(),
          `${card.name}${isComboCast ? '' : ` → S${deployIdx + 1}`}: ${playEv.detail}`,
          !isComboCast && incomingEnt.hp > 0 && !incomingEnt.hasAttacked && this.enemySlots.some(u => u && u.hp > 0)
            ? 'Tap your glowing ally to Attack, or play more cards!'
            : (this.energy > 0 ? 'Play another card or hit End Turn →' : 'Attack with ready allies or hit End Turn →'),
          this.stormCount >= 3 ? 'crit' : 'ability'
        );

        if (this._checkMatchEnd(sid)) return;
        if (this._tutorialStep === 0) this._advanceTutorial('deploy');
        else if (this._tutorialStep === 1) this._advanceTutorial('second-play');
      } finally {
        if (stageEl) { stageEl.remove(); stageEl = null; }
        this.selectedHandKey = null;
        this.actionBusy = false;
        this._syncModeHUD();
        this._updateTurnGuidance();
      }
    }

    async _equipItemToSlot(handIdx, targetSlotIdx = -1, opts = {}) {
      if (this.phase !== 'player' || this.actionBusy) return;
      const itemCard = this.hand[handIdx];
      if (!itemCard || itemCard.cardType !== 'item') return;
      const cost = CE.getEffectiveCost(itemCard, this.playerSlots);
      if (cost > this.energy) {
        const eOrb = this.container.querySelector('#energyOrb');
        if (eOrb) this._pulseEl(eOrb, 'anim-pile-shake', 300);
        this._spawnOrbFloat(`Need ⚡${cost}`, 'spend');
        this._setCallout('LOW ENERGY', `Need ⚡${cost} Energy`, this.pitchUsedTurn ? 'Hit End Turn →' : 'Pitch to DISC for +1⚡', 'fumble');
        return;
      }

      // Pick best living ally with <3 items if no slot specified
      let tIdx = targetSlotIdx;
      const validAlly = (i) => i >= 0 && i < 3 && this.playerSlots[i] && this.playerSlots[i].hp > 0 && (this.playerSlots[i].attachedItems || []).length < 3;
      if (!validAlly(tIdx)) {
        const up = itemCard.upgrade || {};
        let bestScore = -999;
        tIdx = -1;
        for (let i = 0; i < 3; i++) {
          if (!validAlly(i)) continue;
          const u = this.playerSlots[i];
          let sc = u.effectiveAtk * 0.5 + u.rarityTier * 6;
          if (up.grantSlotId && u.kit.length < 4 && !u.hasSlot(up.grantSlotId)) sc += 30;
          if (u.archetype === itemCard.archetype) sc += 18;
          if (sc > bestScore) { bestScore = sc; tIdx = i; }
        }
      }
      if (tIdx < 0) {
        this._setCallout('NO ALLY', 'Deploy a fighter first', '', 'fumble');
        return;
      }

      const sid = this.sessionId;
      this.actionBusy = true;
      const cbPre = this.container.querySelector('#clashBtn');
      if (cbPre) cbPre.disabled = true;

      try {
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
            durationMs: 260, arcY: -50, endScale: 0.88, pitchX: -14, spinDeg: (tIdx - 1) * 6,
            sizeW: handW, sizeH: handH,
          }, sid);
          if (sid !== this.sessionId) return;
        }

        const key = this.handKeys[handIdx];
        if (this.pinnedHandKey === key) this.pinnedHandKey = null;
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
          this._pulseEl(cardEl, 'anim-card-upgrade', 460);
          this._spawnRingVfx(cardEl, '#C79A24', 76);
          this._spawnVfxBurst(cardEl, '#D9AE42', 18);
          CR.triggerSlotHighlight(cardEl, { name: `${itemCard.icon || '⚙'} ${itemCard.name}`, toast: upRes.detail, tone: 'gold' });
          if (upRes.statDeltas.atk) this._spawnFloatNumber(cardEl, `+${upRes.statDeltas.atk} ATK`, 'crit');
          if (upRes.shieldAdded) this._spawnFloatNumber(cardEl, `+${upRes.shieldAdded} ⛨`, 'shield');
          if (upRes.healed) this._spawnFloatNumber(cardEl, `+${upRes.healed} HP`, 'heal');
          if (upRes.grantedSlot) this._spawnFloatNumber(cardEl, `+${upRes.grantedSlot.name.split(' ')[0]}!`, 'gold');
        }

        // Storm Conduit zaps from playing an Item card!
        const zaps = CE.triggerStormConduits(this.playerSlots, this.enemySlots);
        if (zaps.length) {
          await this._animateStormZaps(zaps, 'player', sid);
          if (sid !== this.sessionId) return;
        }

        if (drewReshuffled) {
          await this._animateReshuffle('player', sid);
          if (sid !== this.sessionId) return;
        }
        if (drawn > 0) {
          await this._animateCardDraw(prevHandLen, drawn, sid);
          if (sid !== this.sessionId) return;
        }

        await this._resolvePendingKOs(sid);
        if (sid !== this.sessionId) return;

        this._recordTelemetry();
        this._log(`⚙ UPGRADE S${tIdx + 1}: ${itemCard.name} → ${targetEnt.name} (${upRes ? upRes.detail : 'Upgraded'})`, 'win');
        this._setCallout(
          'UPGRADED! ⚙',
          `${itemCard.icon || '⚙'} ${itemCard.name} → ${targetEnt.name}`,
          upRes ? upRes.detail : '',
          'crit'
        );
        if (this._checkMatchEnd(sid)) return;
        if (this._tutorialStep === 1) this._advanceTutorial('equip');
      } finally {
        this.selectedHandKey = null;
        this.actionBusy = false;
        this._syncModeHUD();
        this._updateTurnGuidance();
      }
    }

    async _animatePlaySlotVfx(ev, side, slotIdx, originEl, sid) {
      const foeSide = side === 'player' ? 'enemy' : 'player';
      // Ally buffs/shields/heals
      for (const h of (ev.allySlotsHit || [])) {
        const aEl = this._getSlotCardEl(side, h.slotIdx);
        if (!aEl) continue;
        CR.updateBattleCardHUD(aEl, (side === 'player' ? this.playerSlots : this.enemySlots)[h.slotIdx]);
        if (h.kind === 'shield') {
          this._spawnRingVfx(aEl, '#2B5B9E', h.doubled ? 80 : 58);
          this._pulseEl(aEl, 'anim-shield-up', 380);
          this._spawnFloatNumber(aEl, h.doubled ? `×2! +${h.amount}⛨` : `+${h.amount}⛨`, 'shield');
        } else if (h.kind === 'heal') {
          this._pulseEl(aEl, 'anim-heal-pulse', 380);
          this._spawnFloatNumber(aEl, `+${h.amount} HP`, 'heal');
        } else if (h.kind === 'atk') {
          this._pulseEl(aEl, 'anim-stat-buff', 360);
          this._spawnFloatNumber(aEl, `+${h.amount} ATK`, 'heal');
        } else if (h.kind === 'hpCost') {
          this._pulseEl(aEl, 'anim-hit-shake', 220);
          this._spawnFloatNumber(aEl, `−${h.amount} HP`, 'poison');
        }
      }

      // Poison deltas (Catalyst ×2 / Noxious Fumes)
      if (ev.poisonDeltas && ev.poisonDeltas.length) {
        const jobs = ev.poisonDeltas.map(async (pd) => {
          const fEl = this._getSlotCardEl(foeSide, pd.slotIdx);
          if (!fEl) return;
          if (originEl) await this._launchProjectile(originEl, fEl, { color: '#2E7A56', coreColor: '#BDF0CE', radius: pd.doubled ? 10 : 7, durationMs: 220 }, sid);
          if (sid !== this.sessionId) return;
          CR.updateBattleCardHUD(fEl, (foeSide === 'enemy' ? this.enemySlots : this.playerSlots)[pd.slotIdx]);
          this._spawnVfxBurst(fEl, '#2E7A56', pd.doubled ? 22 : 12);
          this._spawnRingVfx(fEl, '#2E7A56', pd.doubled ? 78 : 54);
          this._pulseEl(fEl, 'anim-poison-tick', 340);
          this._spawnFloatNumber(fEl, pd.doubled ? `×2! ☠${pd.total}` : `+${pd.add} ☠`, 'poison');
        });
        await Promise.all(jobs);
        if (sid !== this.sessionId) return;
        SFX.playPoison();
      }

      // Burn deltas
      if (ev.burnDeltas && ev.burnDeltas.length) {
        ev.burnDeltas.forEach(bd => {
          const fEl = this._getSlotCardEl(foeSide, bd.slotIdx);
          if (!fEl) return;
          CR.updateBattleCardHUD(fEl, (foeSide === 'enemy' ? this.enemySlots : this.playerSlots)[bd.slotIdx]);
          this._spawnVfxBurst(fEl, '#C43E2F', 14);
          this._spawnFloatNumber(fEl, `+${bd.add} 🔥`, 'crit');
        });
      }

      // Vulnerable Mark
      if (ev.vulnSlotIdx >= 0) {
        const fEl = this._getSlotCardEl(foeSide, ev.vulnSlotIdx);
        if (fEl) {
          this._spawnRingVfx(fEl, '#C43E2F', 64);
          this._spawnFloatNumber(fEl, 'VULN ×1.4!', 'crit');
          CR.updateBattleCardHUD(fEl, (foeSide === 'enemy' ? this.enemySlots : this.playerSlots)[ev.vulnSlotIdx]);
        }
      }

      // Instant hits (Sky Dive, Pyre Ignite, Combust!)
      if (ev.instantHits && ev.instantHits.length) {
        const jobs = ev.instantHits.map(async (ih) => {
          const fEl = this._getSlotCardEl(foeSide, ih.targetSlotIdx);
          if (!fEl) return;
          if (originEl) await this._launchProjectile(originEl, fEl, { color: ih.isMagic ? '#C43E2F' : '#1D6F63', coreColor: '#FFD670', radius: 9, durationMs: 220 }, sid);
          if (sid !== this.sessionId) return;
          this._spawnSlashVfx(...this._elCenterInMat(fEl), 0.3, ih.isMagic, '#C43E2F');
          this._spawnVfxBurst(fEl, '#C43E2F', 18);
          this._pulseEl(fEl, 'anim-hit-shake', 260);
          this._spawnFloatNumber(fEl, `−${ih.dmg}`, 'crit');
          CR.updateBattleCardHUD(fEl, (foeSide === 'enemy' ? this.enemySlots : this.playerSlots)[ih.targetSlotIdx]);
        });
        await Promise.all(jobs);
        if (sid !== this.sessionId) return;
        SFX.playHit(true, true);
      }
    }

    async _animateStormZaps(zaps, side, sid) {
      const foeSide = side === 'player' ? 'enemy' : 'player';
      const jobs = zaps.map(async (z) => {
        const sEl = this._getSlotCardEl(side, z.srcSlotIdx);
        const tEl = this._getSlotCardEl(foeSide, z.targetSlotIdx);
        if (sEl && tEl) {
          await this._launchProjectile(sEl, tEl, { color: '#6E427A', coreColor: '#F3E5FF', radius: 7, durationMs: 185 }, sid);
          if (sid !== this.sessionId) return;
          this._spawnVfxBurst(tEl, '#6E427A', 10);
          this._pulseEl(tEl, 'anim-hit-shake', 200);
          this._spawnFloatNumber(tEl, `⚡ −${z.dmg}`, 'crit');
          CR.updateBattleCardHUD(tEl, (foeSide === 'enemy' ? this.enemySlots : this.playerSlots)[z.targetSlotIdx]);
        }
      });
      await Promise.all(jobs);
    }

    async _animateMirrorEcho(ev, side, slotIdx, sid) {
      const el = this._getSlotCardEl(side, slotIdx);
      const foeSide = side === 'player' ? 'enemy' : 'player';
      if (ev.succeeded && ev.copiedFromSlotIdx >= 0 && el) {
        const srcEl = this._getSlotCardEl(foeSide, ev.copiedFromSlotIdx);
        if (srcEl) {
          await this._launchProjectile(srcEl, el, { color: '#7A4FA3', coreColor: '#F3E5FF', radius: 7, durationMs: 260 }, sid);
          if (sid !== this.sessionId) return;
        }
        this._spawnRingVfx(el, '#7A4FA3', 64);
        SFX.playRarityChime(3);
      }
      if (el) CR.triggerSlotHighlight(el, { slotId: ev.slotId, name: ev.name, toast: ev.toast, tone: ev.tone, succeeded: ev.succeeded });
      this._log(`  ✦ ${ev.actor.name}: ${ev.summary}`, 'trait');
      await this._sleep(180, sid);
    }

    // ---------- End-of-Turn Hand Flush (Keep 1 📌 Pinned Card!) ----------
    async _flushUnpinnedPlayerHand(sid) {
      const fan = this.container.querySelector('#handFan');
      const discEl = this.container.querySelector('#discardPileBadge');
      const keptCards = [];
      const keptKeys = [];
      const flushedIndices = [];

      this.hand.forEach((c, idx) => {
        const k = this.handKeys[idx];
        if (this.pinnedHandKey && k === this.pinnedHandKey) {
          keptCards.push(c);
          keptKeys.push(k);
        } else {
          flushedIndices.push({ idx, card: c });
        }
      });

      if (flushedIndices.length && fan && discEl) {
        const handEls = Array.from(fan.querySelectorAll('.variant-hand'));
        const jobs = flushedIndices.map(async ({ idx }, n) => {
          if (n > 0 && !(await this._sleep(n * 40, sid))) return;
          const el = handEls[idx];
          if (!el) return;
          const clone = el.cloneNode(true);
          clone.style.transform = '';
          clone.style.visibility = '';
          el.style.visibility = 'hidden';
          await this._animateCardFlipFlight(el, discEl, clone.outerHTML, {
            durationMs: 215, arcY: -22, startScale: 1.0, endScale: 0.48, spinDeg: 18 + n * 4, flipToBack: true,
          }, sid);
        });
        await Promise.all(jobs);
        if (sid !== this.sessionId) return;
        this._pulseEl(discEl, 'anim-pile-pulse', 200);
      }

      flushedIndices.forEach(({ card }) => this.discardPile.push(card));
      this.hand = keptCards;
      this.handKeys = keptKeys;
      this._renderBoardAndHand();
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

    // ---------- Board & Hand Renderer (Persistent DOM + FLIP Reflow + Drag-to-Place/Pitch) ----------
    _renderBoardAndHand() {
      const waveSub = this.container.querySelector('#stageWaveSub');
      const arch = this.meta ? (CE.ARCHETYPES[this.meta.archetype] || CE.ARCHETYPES.tempo) : CE.ARCHETYPES.tempo;
      if (waveSub) waveSub.textContent = `${arch.icon} ${(this.meta && this.meta.deckLabel) || '10v10'} · Turn ${this.roundNum} · First to 3★`;

      // Prize Stars
      const starStr = (n) => '★'.repeat(Math.min(3, n)) + '☆'.repeat(Math.max(0, 3 - n));
      const pSt = this.container.querySelector('#playerStars');
      const eSt = this.container.querySelector('#enemyStars');
      if (pSt) pSt.textContent = starStr(this.playerPrizes);
      if (eSt) eSt.textContent = starStr(this.enemyPrizes);

      // Enemy Deck Strip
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

      // Center Bar Badges
      const eVal = this.container.querySelector('#energyVal');
      if (eVal) eVal.textContent = `${this.energy}/${this.maxEnergy}`;
      const eOrb = this.container.querySelector('#energyOrb');
      if (eOrb) eOrb.classList.toggle('is-empty', this.energy <= 0);
      const comboChip = this.container.querySelector('#comboChip');
      if (comboChip) {
        comboChip.hidden = this.stormCount < 2;
        comboChip.textContent = this.stormCount >= 3 ? `⚡ STORM ×${this.stormCount}!` : `STORM ×${this.stormCount}`;
      }
      const syncOrderBadge = (slotEl, side, i) => {
        const key = `${side}:${i}`;
        const ord = this.turnOrderMap[key];
        let b = slotEl.querySelector('.turn-order-badge');
        if (!ord) { if (b) b.remove(); return; }
        if (!b) {
          b = document.createElement('span');
          b.className = 'turn-order-badge';
          slotEl.appendChild(b);
        }
        b.textContent = `#${ord}`;
        b.classList.toggle('is-acting', this.activeTurnKey === key);
      };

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

      const hasLivingEnemyNow = this.enemySlots.some(u => u && u.hp > 0);
      const activeAtkIdx = (this._dragAttackerSlot !== null && this._dragAttackerSlot !== undefined)
        ? this._dragAttackerSlot
        : this.selectedAttackerSlot;
      const activeAtkEnt = (this.phase === 'player' && !this.autoPlay && activeAtkIdx !== null && this.playerSlots[activeAtkIdx] && this.playerSlots[activeAtkIdx].hp > 0)
        ? this.playerSlots[activeAtkIdx]
        : null;

      const syncReadyBadge = (slotEl, state) => {
        let rb = slotEl.querySelector(':scope > .ally-ready-badge');
        if (!state) { if (rb) rb.remove(); return; }
        if (!rb) {
          rb = document.createElement('span');
          slotEl.appendChild(rb);
        }
        rb.className = `ally-ready-badge ${state === 'acted' ? 'is-acted' : ''}`;
        rb.textContent = state === 'acted' ? '✓ DONE' : '⚔ READY';
      };

      const syncTargetBadge = (slotEl, enemyEnt) => {
        let tb = slotEl.querySelector(':scope > .target-dmg-badge');
        if (!activeAtkEnt || !enemyEnt || enemyEnt.hp <= 0) {
          slotEl.classList.remove('is-attack-target');
          if (tb) tb.remove();
          return;
        }
        slotEl.classList.add('is-attack-target');
        const est = CE.previewAttackDamage(activeAtkEnt, enemyEnt, this.stormCount);
        const tag = est.weakMult > 1 ? ' WEAK!' : est.vulnMult > 1 ? ' VULN!' : est.execMult > 1 ? ' EXEC!' : '';
        if (!tb) {
          tb = document.createElement('span');
          slotEl.appendChild(tb);
        }
        tb.className = `target-dmg-badge ${est.isSuper ? 'is-super' : ''}`;
        tb.textContent = `${est.prefix} ${est.amtLabel}${tag}`;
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

      const bindBoardPreview = (cardEl, ent, side, slotIdx) => {
        cardEl._previewData = { card: this._resolveCardForEntity(ent), entity: ent, side, slotIdx };
        if (cardEl.dataset.previewBound === '1') return;
        cardEl.dataset.previewBound = '1';
        const show = () => {
          const d = cardEl._previewData;
          if (!d) return;
          if (window.innerWidth >= 1024 && this.sideTab !== 'preview') {
            this.sideTab = 'preview';
            this._syncSidePanelTab();
          }
          this._renderCardPreview(d.card, d.entity, d.side);
          if (this._dragAttackerSlot === null) this._setHoverTargetArrow(d.side, d.slotIdx);
        };
        cardEl.addEventListener('pointerenter', show);
        cardEl.addEventListener('pointerleave', () => {
          if (this._dragAttackerSlot === null) this._clearHoverTargetArrow();
        });
        cardEl.addEventListener('click', (e) => {
          if (e.target && e.target.closest('button')) return;
          const d = cardEl._previewData;
          if (!d) return;
          // Manual attack: clicking an enemy while an ally is selected strikes immediately!
          if (d.side === 'enemy' && this.phase === 'player' && !this.actionBusy && !this.autoPlay && this.selectedAttackerSlot !== null) {
            e.stopPropagation();
            this._executeManualAttack(this.selectedAttackerSlot, d.slotIdx);
            return;
          }
          show();
          if (d.side === 'enemy' && this.phase === 'player' && !this.actionBusy && !this.autoPlay) {
            const hasReady = this.playerSlots.some(u => u && u.hp > 0 && !u.hasAttacked);
            if (hasReady) {
              this._setCallout('TAP AN ALLY FIRST', 'Tap a glowing ⚔ READY ally, then tap this enemy!', 'Or drag an ally onto any enemy.', 'init');
            }
            if (window.innerWidth < 1024 && !this.selectedHandKey && d.card) {
              SFX.playClick();
              this.app.openInspectModal(d.card);
            }
            return;
          }
          if (d.side === 'player' && this.phase === 'player' && !this.autoPlay && d.entity && d.entity.hasAttacked) {
            this._setCallout('ALREADY ACTED', `${d.entity.name} already attacked this turn.`, 'Tap another ready ally or hit End Turn →', '');
          }
          if (window.innerWidth < 1024 && !this.selectedHandKey && d.card) {
            const isReadyAlly = d.side === 'player' && this.phase === 'player' && !this.autoPlay && d.entity && !d.entity.hasAttacked && this.enemySlots.some(u => u && u.hp > 0);
            if (!isReadyAlly) {
              SFX.playClick();
              this.app.openInspectModal(d.card);
            }
          }
        });
      };

      // Enemy 3-Slot Row (Persistent DOM by entityUid)
      for (let i = 0; i < 3; i++) {
        const slot = this.container.querySelector(`#enemySlot${i}`);
        if (!slot) continue;
        if (slot.dataset.attackSlotBound !== '1') {
          slot.dataset.attackSlotBound = '1';
          slot.addEventListener('click', (e) => {
            if (e.target && e.target.closest('button')) return;
            if (this.phase === 'player' && !this.actionBusy && !this.autoPlay && this.selectedAttackerSlot !== null) {
              const targetEnt = this.enemySlots[i];
              if (targetEnt && targetEnt.hp > 0) {
                e.stopPropagation();
                this._executeManualAttack(this.selectedAttackerSlot, i);
              }
            }
          });
        }
        const ent = this.enemySlots[i];
        const existingCard = slot.querySelector('.tcg-card-wrap');
        if (ent && ent.hp > 0) {
          const intent = CE.previewEnemyIntent(ent, i, this.playerSlots, this.enemyStormCount);
          const sameEnt = existingCard && existingCard.dataset.entityUid === ent.uid;
          if (sameEnt) {
            CR.updateBattleCardHUD(existingCard, ent);
            bindBoardPreview(existingCard, ent, 'enemy', i);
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
                if (prevText) this._pulseEl(pill, 'anim-intent-shift', 260);
              }
            } else if (pill) pill.remove();
            syncOrderBadge(slot, 'enemy', i);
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
            bindBoardPreview(cEl, ent, 'enemy', i);
            slot.appendChild(cEl);
            syncOrderBadge(slot, 'enemy', i);
            syncLaneTag(slot, i, true);
          }
          syncTargetBadge(slot, ent);
        } else {
          syncLaneTag(slot, i, false);
          syncTargetBadge(slot, null);
          if (!slot.querySelector('.empty-board-slot')) {
            slot.innerHTML = `<div class="empty-board-slot is-enemy"><span>S${i + 1}</span></div>`;
          }
        }
      }

      // Player 3-Slot Row (Persistent DOM by entityUid)
      for (let i = 0; i < 3; i++) {
        const slot = this.container.querySelector(`#playerSlot${i}`);
        if (!slot) continue;
        const ent = this.playerSlots[i];
        const existingCard = slot.querySelector('.tcg-card-wrap');
        if (ent && ent.hp > 0) {
          let cEl = existingCard;
          if (existingCard && existingCard.dataset.entityUid === ent.uid) {
            CR.updateBattleCardHUD(existingCard, ent);
            bindBoardPreview(existingCard, ent, 'player', i);
          } else {
            slot.innerHTML = '';
            cEl = CR.createEntityCardElement(ent, 'slot');
            CR.updateBattleCardHUD(cEl, ent);
            bindBoardPreview(cEl, ent, 'player', i);
            slot.appendChild(cEl);
          }
          this._attachAllyAttackDrag(cEl, i);
          syncOrderBadge(slot, 'player', i);
          syncLaneTag(slot, i, true);
          const isReady = this.phase === 'player' && !this.autoPlay && !ent.hasAttacked && hasLivingEnemyNow;
          const isActed = this.phase === 'player' && ent.hasAttacked;
          slot.classList.toggle('is-ready-attacker', isReady);
          slot.classList.toggle('is-acted-ally', isActed);
          slot.classList.toggle('is-selected-attacker', this.phase === 'player' && !this.autoPlay && this.selectedAttackerSlot === i);
          syncReadyBadge(slot, isReady ? 'ready' : isActed ? 'acted' : '');
        } else {
          slot.classList.remove('is-ready-attacker', 'is-acted-ally', 'is-selected-attacker');
          syncReadyBadge(slot, '');
          syncLaneTag(slot, i, false);
          if (!slot.querySelector('.empty-board-slot')) {
            slot.innerHTML = `<div class="empty-board-slot"><span>S${i + 1}</span></div>`;
          }
        }
      }

      // Player Draw/Discard + FLIP-Reflow Hand Fan
      const dc = this.container.querySelector('#drawCount');
      if (dc) dc.textContent = String(this.drawPile.length);
      const dBadge = this.container.querySelector('#drawPileBadge');
      if (dBadge) dBadge.dataset.depth = depthOf(this.drawPile.length);
      const disc = this.container.querySelector('#discardCount');
      if (disc) disc.textContent = String(this.discardPile.length);
      const discBadge = this.container.querySelector('#discardPileBadge');
      if (discBadge) discBadge.dataset.depth = depthOf(this.discardPile.length);

      this._cleanupActiveDrag();
      if (this.phase !== 'player' || (this.selectedHandKey && !this.handKeys.includes(this.selectedHandKey))) {
        this.selectedHandKey = null;
      }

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
          const bCost = CE.getBaseCost(card);
          const eCost = CE.getEffectiveCost(card, this.playerSlots);
          const hasAllyTarget = !isItem || this.playerSlots.some(u => u && u.hp > 0 && (u.attachedItems || []).length < 3);
          const playable = this.phase === 'player' && eCost <= this.energy && hasAllyTarget;
          const blockedReason = !playable && this.phase === 'player'
            ? (eCost > this.energy ? 'energy' : !hasAllyTarget ? 'no-ally' : '')
            : '';
          const canPitch = this.phase === 'player' && !this.pitchUsedTurn;
          const handKey = this.handKeys[idx] || `hc_tmp_${idx}`;
          const isPinned = this.pinnedHandKey === handKey;
          const isSelected = this.selectedHandKey === handKey;
          const eqId = !isItem && this.app.state.equippedItems && this.app.state.equippedItems[card.id];
          const eqItem = eqId ? CD.CARD_BY_ID[eqId] : null;

          const cardEl = CR.createCardElement(card, {
            variant: 'hand',
            flair: (this.app.state.flair && this.app.state.flair[card.id]) || 0,
            baseCost: bCost,
            effectiveCost: eCost,
            discounted: eCost < bCost,
            playable,
            boardFull,
            blockedReason,
            pinned: isPinned,
            selected: isSelected,
            equippedItem: eqItem,
            tilt: false,
            onPinToggle: this.phase === 'player' ? () => {
              SFX.playClick();
              this.pinnedHandKey = (this.pinnedHandKey === handKey) ? null : handKey;
              if (this._tutorialStep === 2) this._advanceTutorial('pin');
              this._renderBoardAndHand();
              this._setCallout(
                this.pinnedHandKey ? 'PINNED 📌' : 'UNPINNED',
                this.pinnedHandKey ? `Holding ${card.name} for next turn!` : `${card.name} will flush to DISC.`,
                this.pinnedHandKey ? 'Kept for next turn.' : 'Discards at turn end.',
                this.pinnedHandKey ? 'init' : ''
              );
            } : null,
          });
          if (playable || canPitch) cardEl.classList.add('is-playable');
          if (!isItem && boardFull && playable) cardEl.classList.add('is-combo-cast-ready');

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
            this._renderCardPreview(card, null, isItem ? 'item' : 'hand');
          });

          if (playable || canPitch) {
            cardEl.addEventListener('pointerenter', () => {
              if (this.phase !== 'player' || this.actionBusy || !playable) return;
              if (isItem) {
                for (let s = 0; s < 3; s++) {
                  const u = this.playerSlots[s];
                  if (u && u.hp > 0 && (u.attachedItems || []).length < 3) {
                    const allyEl = this._getSlotCardEl('player', s);
                    if (allyEl) allyEl.classList.add('is-equip-target');
                  }
                }
                return;
              }
              const eIdx = this.playerSlots.findIndex(u => !u || u.hp <= 0);
              if (eIdx >= 0) {
                const slotEmpty = this.container.querySelector(`#playerSlot${eIdx} .empty-board-slot`);
                if (slotEmpty) slotEmpty.classList.add('is-drop-preview');
                this._showDeployMatchups(card);
              } else {
                const mat = this.container.querySelector('#playmat');
                if (mat) mat.classList.add('is-combo-preview');
              }
            });
            cardEl.addEventListener('pointerleave', () => {
              this.container.querySelectorAll('.is-drop-preview, .is-equip-target').forEach(el => el.classList.remove('is-drop-preview', 'is-equip-target'));
              this._clearDeployMatchups();
              const mat = this.container.querySelector('#playmat');
              if (mat) mat.classList.remove('is-combo-preview');
            });
            this._attachHandDrag(cardEl, idx, card, playable, handKey);
          } else {
            // Even completely unplayable cards respond to tap with an explicit reason!
            cardEl.addEventListener('click', (e) => {
              if (e.target.closest('.hand-pin-btn')) return;
              if (this.phase !== 'player' || this.actionBusy) return;
              this._selectHandCard(handKey, true);
            });
          }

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
              ], { duration: 220, easing: 'cubic-bezier(.22,1,.36,1)' });
            }
          });
        }
      }

      // Live refresh or smart default preview for desktop Card Details side-panel
      if (this._previewTarget) {
        if (this._previewTarget.entity) {
          const uid = this._previewTarget.entity.uid;
          const liveEnt = [...this.playerSlots, ...this.enemySlots].find(u => u && u.uid === uid && u.hp > 0);
          if (liveEnt) {
            this._renderCardPreview(this._resolveCardForEntity(liveEnt), liveEnt, this._previewTarget.side);
          } else {
            this._previewTarget = null;
          }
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

      this._renderHandActionBar();
      this._syncModeHUD();
      this._updateTurnGuidance();
    }

    _attachHandDrag(cardEl, idx, card, playable, handKey = '') {
      const isItem = card.cardType === 'item';
      let active = false, dragging = false, startX = 0, startY = 0, lastX = 0, pointerId = null;
      let ghost = null, halo = null, gw = 98, gh = 123, matR = null;

      const clearPreviews = () => {
        if (!this.container) return;
        this.container.querySelectorAll('.is-drag-over, .is-drop-preview, .is-pitch-ready, .is-pitch-hot, .is-equip-target, .is-equip-over').forEach(el => {
          el.classList.remove('is-drag-over', 'is-drop-preview', 'is-pitch-ready', 'is-pitch-hot', 'is-equip-target', 'is-equip-over');
        });
        this._clearDeployMatchups();
        const mat = this.container.querySelector('#playmat');
        if (mat) mat.classList.remove('is-combo-preview');
        if (halo) { halo.remove(); halo = null; }
      };

      const startDrag = (e) => {
        const mat = this.container.querySelector('#playmat');
        if (!mat) return;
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

        const discBadge = this.container.querySelector('#discardPileBadge');
        if (discBadge && !this.pitchUsedTurn) discBadge.classList.add('is-pitch-ready');

        if (playable) {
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
            halo.textContent = `⚙ DROP ON ALLY`;
            mat.appendChild(halo);
          } else {
            const boardFull = this.playerSlots.every(u => u && u.hp > 0);
            if (!boardFull) {
              for (let i = 0; i < 3; i++) {
                if (!this.playerSlots[i] || this.playerSlots[i].hp <= 0) {
                  const es = this.container.querySelector(`#playerSlot${i} .empty-board-slot`);
                  if (es) es.classList.add('is-drop-preview');
                }
              }
              this._showDeployMatchups(card);
            }
            const playSlot = (card.kit || []).map(id => CE.KIT_SLOTS[id]).find(s => s && s.kind === 'PLAY');
            halo = document.createElement('div');
            halo.className = 'combo-drop-halo';
            halo.textContent = `✦ ${boardFull ? 'COMBO CAST' : 'DROP TO CAST'}: ${playSlot ? playSlot.name : card.name}`;
            mat.appendChild(halo);
          }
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
              // User is horizontally scrolling the hand fan — yield cleanly!
              forceAbortDrag();
              return;
            }
            if (dy < -18 && Math.abs(dy) > Math.abs(dx) * 1.35) {
              startDrag(e);
            } else {
              return;
            }
          } else if (Math.hypot(dx, dy) > 10) {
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

        // Hit-test Discard Pile (Pitch)
        const discBadge = this.container.querySelector('#discardPileBadge');
        if (discBadge && !this.pitchUsedTurn) {
          const dr = discBadge.getBoundingClientRect();
          const overDisc = e.clientX >= dr.left - 14 && e.clientX <= dr.right + 14 && e.clientY >= dr.top - 16 && e.clientY <= dr.bottom + 16;
          discBadge.classList.toggle('is-pitch-hot', overDisc);
        }

        if (isItem) {
          this.container.querySelectorAll('.player-slot .is-equip-over').forEach(el => el.classList.remove('is-equip-over'));
          let hitAlly = -1;
          if (playable) {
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
          }
          return;
        }

        // Hit-test empty slots or center Combo Cast halo
        this.container.querySelectorAll('.player-slot .empty-board-slot.is-drag-over').forEach(el => el.classList.remove('is-drag-over'));
        let hitSlot = -1;
        if (playable) {
          for (let i = 0; i < 3; i++) {
            if (this.playerSlots[i] && this.playerSlots[i].hp > 0) continue;
            const slotEl = this.container.querySelector(`#playerSlot${i}`);
            if (!slotEl) continue;
            const r = slotEl.getBoundingClientRect();
            if (e.clientX >= r.left - 8 && e.clientX <= r.right + 8 && e.clientY >= r.top - 12 && e.clientY <= r.bottom + 12) {
              const ei = slotEl.querySelector('.empty-board-slot');
              if (ei) ei.classList.add('is-drag-over');
              hitSlot = i;
              break;
            }
          }
          if (halo) {
            const centerBar = this.container.querySelector('.sts-center-bar');
            const cR = centerBar ? centerBar.getBoundingClientRect() : null;
            const overCenter = hitSlot < 0 && !!cR && e.clientY <= cR.bottom + 10;
            halo.classList.toggle('is-hot', overCenter);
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
            const hk = handKey || cardEl.dataset.handKey;
            const useTwoTap = e.pointerType === 'touch' || window.innerWidth < 1024;
            if (!playable) {
              this._selectHandCard(hk, true);
              return;
            }
            if (useTwoTap && this.selectedHandKey !== hk) {
              this._selectHandCard(hk, false);
              return;
            }
            this.selectedHandKey = null;
            this._renderHandActionBar();
            if (isItem) {
              this._equipItemToSlot(idx, -1);
            } else {
              const emptyIdx = this.playerSlots.findIndex(u => !u || u.hp <= 0);
              this._playHandCardToSlot(idx, emptyIdx);
            }
          }
          return;
        }

        const discBadge = this.container.querySelector('#discardPileBadge');
        const dr = discBadge ? discBadge.getBoundingClientRect() : null;
        const droppedOnDisc = !canceled && !this.pitchUsedTurn && dr && e.clientX >= dr.left - 14 && e.clientX <= dr.right + 14 && e.clientY >= dr.top - 16 && e.clientY <= dr.bottom + 16;

        let hitSlot = -1;
        if (playable && !canceled && !droppedOnDisc) {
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
            if (e.clientX >= r.left - 8 && e.clientX <= r.right + 8 && e.clientY >= r.top - 12 && e.clientY <= r.bottom + 12) {
              hitSlot = i;
              break;
            }
          }
        }

        const fan = this.container.querySelector('#handFan');
        const fanR = fan ? fan.getBoundingClientRect() : null;
        const centerBar = this.container.querySelector('.sts-center-bar');
        const cR = centerBar ? centerBar.getBoundingClientRect() : null;
        const boardFull = this.playerSlots.every(u => u && u.hp > 0);
        const droppedOnCenter = !isItem && playable && !canceled && !droppedOnDisc && hitSlot < 0 && !!cR && e.clientY <= cR.bottom + 10;
        const aboveFan = playable && !canceled && !droppedOnDisc && hitSlot < 0 && !!fanR && e.clientY < fanR.top - 12;

        clearPreviews();

        if (droppedOnDisc && this.phase === 'player' && !this.actionBusy) {
          const gRect = ghost ? ghost.getBoundingClientRect() : null;
          if (ghost) { ghost.remove(); ghost = null; }
          this._pitchHandCard(idx, { fromRect: gRect });
        } else if (isItem && !canceled && this.phase === 'player' && !this.actionBusy && playable && (hitSlot >= 0 || aboveFan)) {
          const gRect = ghost ? ghost.getBoundingClientRect() : null;
          if (ghost) { ghost.remove(); ghost = null; }
          this._equipItemToSlot(idx, hitSlot, { fromRect: gRect });
        } else if (!isItem && !canceled && this.phase === 'player' && !this.actionBusy && (hitSlot >= 0 || droppedOnCenter || aboveFan)) {
          const gRect = ghost ? ghost.getBoundingClientRect() : null;
          if (ghost) { ghost.remove(); ghost = null; }
          const emptyIdx = this.playerSlots.findIndex(u => !u || u.hp <= 0);
          this._playHandCardToSlot(idx, hitSlot >= 0 ? hitSlot : emptyIdx, {
            fromRect: gRect,
            forceComboCast: droppedOnCenter || boardFull,
          });
        } else if (ghost) {
          const gRef = ghost; ghost = null;
          const targetR = cardEl.getBoundingClientRect();
          const curR = gRef.getBoundingClientRect();
          const bDx = (targetR.left + targetR.width / 2) - (curR.left + curR.width / 2);
          const bDy = (targetR.top + targetR.height / 2) - (curR.top + curR.height / 2);
          const angle = parseFloat(cardEl.dataset.fanAngle || '0') || 0;
          const anim = gRef.animate([
            { transform: gRef.style.transform || 'scale(1.06)' },
            { transform: `translate3d(${bDx.toFixed(1)}px, ${bDy.toFixed(1)}px, 0) rotate(${angle.toFixed(1)}deg) scale(1)` },
          ], { duration: 180, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' });
          await Promise.race([anim.finished.catch(() => {}), new Promise(r => setTimeout(r, 260))]);
          gRef.remove();
          cardEl.style.visibility = '';
        } else {
          cardEl.style.visibility = '';
        }
        dragging = false;
      };

      const onUp = (e) => finish(e, false);
      const onCancel = (e) => finish(e, true);

      cardEl.addEventListener('pointerdown', (e) => {
        if (this.phase !== 'player' || this.actionBusy) return;
        if (e.target.closest('.hand-pin-btn')) return;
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

    // ---------- Drag-or-Tap Ready Ally to Attack Any Enemy ----------
    _attachAllyAttackDrag(cardEl, slotIdx) {
      if (!cardEl) return;
      cardEl._slotIdx = slotIdx;
      if (cardEl.dataset.attackBound === '1') return;
      cardEl.dataset.attackBound = '1';

      let active = false, dragging = false, pointerId = null, startX = 0, startY = 0;
      let hitEnemyIdx = -1;

      const clearDragUi = () => {
        this._dragAttackerSlot = null;
        this.activeArrow = null;
        if (this.container) {
          this.container.querySelectorAll('.enemy-slot.is-drag-target-hot').forEach(el => el.classList.remove('is-drag-target-hot'));
        }
        if (!this.vfxRaf) this._tickVfx();
      };

      const onMove = (e) => {
        if (!active || e.pointerId !== pointerId) return;
        const sIdx = cardEl._slotIdx;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (!dragging) {
          if (Math.hypot(dx, dy) < 12) return;
          dragging = true;
          this._dragAttackerSlot = sIdx;
          this.selectedAttackerSlot = null;
          this.selectedHandKey = null;
          this._clearHoverTargetArrow();
          this._renderBoardAndHand();
        }
        const mat = this.container && this.container.querySelector('#playmat');
        if (!mat) return;
        const matR = mat.getBoundingClientRect();
        const fromEl = this._getSlotCardEl('player', sIdx);
        if (!fromEl) return;
        const [ax, ay] = this._elCenterInMat(fromEl);

        let bx = e.clientX - matR.left;
        let by = e.clientY - matR.top;
        hitEnemyIdx = -1;
        this.container.querySelectorAll('.enemy-slot.is-drag-target-hot').forEach(el => el.classList.remove('is-drag-target-hot'));
        for (let i = 0; i < 3; i++) {
          const foe = this.enemySlots[i];
          if (!foe || foe.hp <= 0) continue;
          const slotEl = this.container.querySelector(`#enemySlot${i}`);
          if (!slotEl) continue;
          const r = slotEl.getBoundingClientRect();
          if (e.clientX >= r.left - 8 && e.clientX <= r.right + 8 && e.clientY >= r.top - 10 && e.clientY <= r.bottom + 10) {
            hitEnemyIdx = i;
            slotEl.classList.add('is-drag-target-hot');
            const fEl = this._getSlotCardEl('enemy', i);
            if (fEl) [bx, by] = this._elCenterInMat(fEl);
            break;
          }
        }
        const att = this.playerSlots[sIdx];
        const foe = hitEnemyIdx >= 0 ? this.enemySlots[hitEnemyIdx] : null;
        let color = '#2E7A56';
        let label = '';
        if (att && foe) {
          const p = CE.previewAttackDamage(att, foe, this.stormCount);
          color = p.isSuper ? '#D9AE42' : '#C43E2F';
          label = `${p.prefix} ${p.amtLabel}${p.weakMult > 1 ? ' WEAK!' : p.vulnMult > 1 ? ' VULN!' : p.execMult > 1 ? ' EXEC!' : ''}`;
        }
        this.activeArrow = { ax, ay, bx, by, color, label };
        this._resizeCanvas();
        if (!this.vfxRaf) this._tickVfx();
      };

      const cleanup = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
      };

      const finish = (e, canceled) => {
        if (!active || e.pointerId !== pointerId) return;
        active = false;
        cleanup();
        const sIdx = cardEl._slotIdx;
        const wasDrag = dragging;
        const targetIdx = hitEnemyIdx;
        dragging = false;
        hitEnemyIdx = -1;
        clearDragUi();
        if (!wasDrag || canceled) return;
        if (targetIdx >= 0 && this.phase === 'player' && !this.actionBusy && !this.autoPlay) {
          this._executeManualAttack(sIdx, targetIdx);
        } else {
          this._renderBoardAndHand();
        }
      };

      const onUp = (e) => finish(e, false);
      const onCancel = (e) => finish(e, true);

      cardEl.addEventListener('pointerdown', (e) => {
        if (this.phase !== 'player' || this.actionBusy || this.autoPlay) return;
        if (this.selectedHandKey) return; // Let click handler equip Gear onto this ally
        if (e.target && e.target.closest('button')) return;
        if (e.button !== undefined && e.button !== 0) return;
        const sIdx = cardEl._slotIdx;
        const ent = this.playerSlots[sIdx];
        if (!ent || ent.hp <= 0 || ent.hasAttacked) return;
        if (!this.enemySlots.some(u => u && u.hp > 0)) return;
        active = true;
        dragging = false;
        hitEnemyIdx = -1;
        pointerId = e.pointerId;
        startX = e.clientX;
        startY = e.clientY;
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onCancel);
      });

      cardEl.addEventListener('click', (e) => {
        if (e.target && e.target.closest('button')) return;
        if (this.phase !== 'player' || this.actionBusy || this.autoPlay) return;
        if (this.selectedHandKey) return; // Gear equip takes priority
        const sIdx = cardEl._slotIdx;
        const ent = this.playerSlots[sIdx];
        if (!ent || ent.hp <= 0 || ent.hasAttacked) return;
        if (!this.enemySlots.some(u => u && u.hp > 0)) return;
        e.stopPropagation();
        this._selectAttackerSlot(sIdx);
      });
    }

    // ---------- Single-Fighter Attack Execution (Shared by Manual, Auto & Enemy) ----------
    async _executeSingleFighterAttack(side, slotIdx, targetSlotIdx, sid, { allowManualBonus = false } = {}) {
      const friendly = side === 'player' ? this.playerSlots : this.enemySlots;
      const foes = side === 'player' ? this.enemySlots : this.playerSlots;
      const foeSide = side === 'player' ? 'enemy' : 'player';
      const attacker = friendly[slotIdx];
      if (!attacker || attacker.hp <= 0) return;

      const matEl = this.container.querySelector('#playmat');
      if (matEl) matEl.classList.add('has-active-turn');
      const actingCard = this._getSlotCardEl(side, slotIdx);
      if (actingCard) actingCard.classList.add('is-turn-active');

      attacker.hasAttacked = true;
      let strikesLeft = 1;
      let curTargetIdx = targetSlotIdx;

      while (strikesLeft > 0 && attacker.hp > 0 && sid === this.sessionId) {
        strikesLeft--;
        if (curTargetIdx < 0 || !foes[curTargetIdx] || foes[curTargetIdx].hp <= 0) {
          curTargetIdx = CE.pickTargetSlot(slotIdx, foes);
        }
        if (curTargetIdx < 0) break;
        const defender = foes[curTargetIdx];
        const atkEl = this._getSlotCardEl(side, slotIdx);
        const defEl = this._getSlotCardEl(foeSide, curTargetIdx);

        const stormNow = side === 'player' ? this.stormCount : this.enemyStormCount;
        const res = CE.resolveAttack(attacker, defender, side, foeSide, {
          stormCount: stormNow, friendlySlots: friendly, enemySlots: foes, bonusUsed: attacker.bonusStrikeUsed,
        });

        if (res.bonusEnergyEarned > 0) {
          if (side === 'player') this.bonusEnergyNextTurn += res.bonusEnergyEarned;
          else this.enemyBonusEnergyNextTurn += res.bonusEnergyEarned;
        }

        await this._showDice({
          mode: '2d6', d1: res.roll.d1, d2: res.roll.d2,
          formula: `${res.loadedBonus > 0 ? '2d6+2' : '2d6'} ${res.evalRoll.label} ×${res.evalRoll.mult}`,
          totalText: String(res.effectiveTotal),
          tone: res.evalRoll.tone, sid,
        });
        if (sid !== this.sessionId) return;

        const hitsLbl = res.hitsDetail.length > 1 ? ` (${res.hitsDetail.length} hits)` : '';
        this._setCallout(
          `${side === 'player' ? 'ALLY' : 'FOE'} • 2d6`,
          `${attacker.name} → ${defender.name}: ${res.totalDamage} DMG${hitsLbl}`,
          `${res.atkSlot.name} · 2d6=${res.effectiveTotal} ${res.evalRoll.label} (×${res.evalRoll.mult})${res.weakMult > 1 ? ' · WEAK ×1.5' : ''}${res.vulnMult > 1 ? ' · VULN ×1.4' : ''}${res.execMult > 1 ? ` · EXEC ×${res.execMult}` : ''}`,
          res.evalRoll.tone === 'crit' ? 'crit' : res.weakMult > 1 || res.vulnMult > 1 || res.execMult > 1 ? 'super' : ''
        );
        this._log(`[R${this.roundNum}] ${attacker.name} → ${defender.name} (${res.atkSlot.name}${hitsLbl}, 2d6=${res.effectiveTotal}) ${res.totalDamage} dmg`, res.evalRoll.isCrit ? 'win' : 'attack');

        if (res.evalRoll.isFumble && atkEl) {
          this._pulseEl(atkEl, 'anim-fumble', 300);
          this._spawnFloatNumber(atkEl, 'FUMBLE ×0.5', 'poison');
        } else if (res.evalRoll.isCrit && atkEl) {
          this._pulseEl(atkEl, 'anim-crit-charge', 220);
          this._spawnRingVfx(atkEl, '#D9AE42', 64);
          if (!(await this._sleep(110, sid))) return;
        }

        const archColor = (CE.ARCHETYPES[attacker.archetype] || {}).color || '#C43E2F';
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
          this._launchProjectile(defEl, atkEl, { color: '#2E7A56', coreColor: '#D4F5DF', radius: 6, durationMs: 190 }, sid);
          this._pulseEl(atkEl, 'anim-heal-pulse', 320);
          const drainTxt = res.healTotal > 0 && res.shieldFromOverhealTotal > 0
            ? `+${res.healTotal}HP +${res.shieldFromOverhealTotal}⛨`
            : res.shieldFromOverhealTotal > 0
              ? `+${res.shieldFromOverhealTotal} ⛨`
              : `+${res.healTotal} HP`;
          this._spawnFloatNumber(atkEl, drainTxt, res.healTotal > 0 ? 'heal' : 'shield');
        }
        if (res.reflectedTotal > 0 && atkEl && defEl) {
          await this._launchProjectile(defEl, atkEl, { color: '#2B5B9E', coreColor: '#E6F0FF', radius: 7, durationMs: 185 }, sid);
          if (sid !== this.sessionId) return;
          this._pulseEl(atkEl, 'anim-hit-shake', 220);
          this._spawnFloatNumber(atkEl, `REFLECT −${res.reflectedTotal}`, 'shield');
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
        if (res.fortressCannonHit && atkEl) {
          const cEl = this._getSlotCardEl(foeSide, res.fortressCannonHit.targetSlotIdx);
          if (cEl) {
            await this._launchProjectile(atkEl, cEl, { color: '#2B5B9E', coreColor: '#FFF8DC', radius: 11, durationMs: 240 }, sid);
            if (sid !== this.sessionId) return;
            this._spawnRingVfx(cEl, '#2B5B9E', 82);
            this._pulseEl(cEl, 'anim-hit-shake', 260);
            this._spawnFloatNumber(cEl, `CANNON −${res.fortressCannonHit.dmg}!`, 'shield');
            CR.updateBattleCardHUD(cEl, foes[res.fortressCannonHit.targetSlotIdx]);
          }
        }

        if (atkEl) CR.updateBattleCardHUD(atkEl, attacker);
        if (defEl) CR.updateBattleCardHUD(defEl, defender);

        for (const abEv of res.abilityEvents) {
          const evEl = abEv.side === side ? atkEl : defEl;
          if (evEl) CR.triggerSlotHighlight(evEl, { slotId: abEv.slotId, name: abEv.name, toast: abEv.toast, tone: abEv.tone });
          this._log(`  ✦ ${abEv.actor.name}: ${abEv.summary}`, 'trait');
        }
        if (res.abilityEvents.length && !(await this._sleep(180, sid))) return;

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
        if (sid !== this.sessionId || this._checkMatchEnd(sid)) return;

        const triggeredBonus = (res.bonusStrikeFromUlt || res.windstepEv) && !attacker.bonusStrikeUsed && attacker.hp > 0;
        if (triggeredBonus) {
          attacker.bonusStrikeUsed = true;
          if (allowManualBonus) {
            // Manual Mode: let player pick their own bonus target!
            attacker.hasAttacked = false;
            if (atkEl) {
              this._spawnRingVfx(atkEl, '#D9AE42', 62);
              this._pulseEl(atkEl, 'anim-windstep', 320);
              CR.triggerSlotHighlight(atkEl, { slotId: res.windstepEv ? 'trg_windstep' : 'ult_crit_blender', name: res.windstepEv ? 'Windstep' : 'Blade Tempest', toast: 'FREE ATTACK!', tone: 'gold' });
            }
            this._setCallout('FREE ATTACK! ✦', `${attacker.name} can attack again!`, 'Tap it and pick any enemy target.', 'crit');
            break;
          }
          strikesLeft++;
          curTargetIdx = -1;
          if (atkEl) {
            this._spawnRingVfx(atkEl, '#D9AE42', 62);
            this._pulseEl(atkEl, 'anim-windstep', 320);
            if (res.windstepEv) CR.triggerSlotHighlight(atkEl, { slotId: 'trg_windstep', name: 'Windstep', toast: 'BONUS STRIKE!', tone: 'spd' });
          }
          if (!(await this._sleep(190, sid))) return;
        }
      }

      if (actingCard) actingCard.classList.remove('is-turn-active');
      if (matEl) matEl.classList.remove('has-active-turn');
    }

    async _executeManualAttack(playerSlotIdx, enemySlotIdx) {
      if (this.phase !== 'player' || this.actionBusy || this.autoPlay) return;
      const attacker = this.playerSlots[playerSlotIdx];
      const defender = this.enemySlots[enemySlotIdx];
      if (!attacker || attacker.hp <= 0 || attacker.hasAttacked) return;
      if (!defender || defender.hp <= 0) return;

      const sid = this.sessionId;
      this.actionBusy = true;
      this.selectedAttackerSlot = null;
      this._dragAttackerSlot = null;
      this.selectedHandKey = null;
      this._clearHoverTargetArrow();
      this._syncModeHUD();
      this._renderHandActionBar();

      try {
        await this._executeSingleFighterAttack('player', playerSlotIdx, enemySlotIdx, sid, { allowManualBonus: true });
        if (sid !== this.sessionId || this._checkMatchEnd(sid)) return;
        this._recordTelemetry();
        this._renderBoardAndHand();
        if (this._tutorialStep === 1) this._advanceTutorial('attack');
      } finally {
        if (sid === this.sessionId) {
          this.actionBusy = false;
          this._syncModeHUD();
          this._updateTurnGuidance();
        }
      }
    }

    // ---------- End Player Turn → Enemy Attack Phase & Round-End Ticks ----------
    async endPlayerTurn() {
      if (this.actionBusy || this.phase !== 'player') return;
      this._cleanupActiveDrag();
      this._clearHoverTargetArrow();
      this.selectedHandKey = null;
      this.selectedAttackerSlot = null;
      this._dragAttackerSlot = null;
      this._renderHandActionBar();
      const sid = this.sessionId;
      this.phase = 'clash';
      this._syncModeHUD();

      // Sweep unpinned player hand cards to Discard before enemy attacks!
      await this._flushUnpinnedPlayerHand(sid);
      if (sid !== this.sessionId) return;

      const queue = [];
      for (let i = 0; i < 3; i++) {
        if (this.enemySlots[i] && this.enemySlots[i].hp > 0) queue.push({ side: 'enemy', slotIdx: i, spd: this.enemySlots[i].spd });
      }
      queue.sort((a, b) => b.spd - a.spd || a.slotIdx - b.slotIdx);

      const matEl = this.container.querySelector('#playmat');
      if (queue.length > 0 && this.playerSlots.some(u => u && u.hp > 0)) {
        this.turnOrderMap = {};
        queue.forEach((act, idx) => { this.turnOrderMap[`enemy:${act.slotIdx}`] = idx + 1; });
        this.activeTurnKey = null;
        this._renderBoardAndHand();
        this.container.querySelectorAll('.turn-order-badge').forEach(b => {
          const ord = parseInt((b.textContent || '').replace('#', ''), 10) || 1;
          b.style.animationDelay = `${(ord - 1) * 40}ms`;
          this._pulseEl(b, 'anim-badge-pop', 320 + ord * 40);
        });
        this._showPhaseBanner('ENEMY ATTACKS! ⚔', `${queue.length} ${queue.length === 1 ? 'Foe' : 'Foes'}`, 'clash', 520, sid);
        if (!(await this._sleep(260, sid))) return;

        for (const act of queue) {
          if (sid !== this.sessionId) return;
          const attacker = this.enemySlots[act.slotIdx];
          if (!attacker || attacker.hp <= 0) continue;

          this.activeTurnKey = `enemy:${act.slotIdx}`;
          this.container.querySelectorAll('.turn-order-badge').forEach(b => b.classList.remove('is-acting'));
          const curBadge = this.container.querySelector(`#enemySlot${act.slotIdx} .turn-order-badge`);
          if (curBadge) curBadge.classList.add('is-acting');

          // Start-of-enemy-turn ticks (Poison can KO before attack!)
          for (const ev of CE.triggerTurnStart(attacker, 'enemy', this.playerSlots)) {
            const aEl = this._getSlotCardEl('enemy', act.slotIdx);
            if (aEl) CR.updateBattleCardHUD(aEl, attacker);
            if (ev.kind === 'poison') {
              this._pulseEl(aEl, 'anim-poison-tick', 340);
              this._spawnVfxBurst(aEl, '#2E7A56', 12);
              this._spawnFloatNumber(aEl, `−${ev.amount} ☠`, 'poison');
              SFX.playPoison();
            } else if (ev.kind === 'wildfire') {
              ev.hitSlots.forEach(hs => {
                const fEl = this._getSlotCardEl('player', hs.slotIdx);
                if (fEl) {
                  CR.updateBattleCardHUD(fEl, this.playerSlots[hs.slotIdx]);
                  this._spawnFloatNumber(fEl, '+2 🔥', 'crit');
                }
              });
              if (aEl) CR.triggerSlotHighlight(aEl, { slotId: ev.slotId, name: ev.name, toast: ev.toast, tone: 'crit' });
            } else if (ev.kind === 'overheal') {
              this._pulseEl(aEl, 'anim-heal-pulse', 360);
              this._spawnRingVfx(aEl, '#2E7A56', 54);
              this._spawnFloatNumber(aEl, ev.toast, 'heal');
              if (aEl) CR.triggerSlotHighlight(aEl, { slotId: ev.slotId, name: ev.name, toast: ev.toast, tone: 'heal' });
              SFX.playHeal();
            }
            if (!(await this._sleep(210, sid))) return;
          }
          if (attacker.hp <= 0) {
            await this._resolvePendingKOs(sid);
            if (sid !== this.sessionId || this._checkMatchEnd(sid)) return;
            continue;
          }

          const targetIdx = CE.pickTargetSlot(act.slotIdx, this.playerSlots);
          if (targetIdx < 0) break;
          await this._executeSingleFighterAttack('enemy', act.slotIdx, targetIdx, sid, { allowManualBonus: false });
          if (sid !== this.sessionId || this._checkMatchEnd(sid)) return;
        }
      }

      if (matEl) matEl.classList.remove('has-active-turn');
      this.container.querySelectorAll('.is-turn-active').forEach(c => c.classList.remove('is-turn-active'));
      this.turnOrderMap = {};
      this.activeTurnKey = null;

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
        if (!(await this._sleep(260, sid))) return;
        await this._resolvePendingKOs(sid);
        if (sid !== this.sessionId || this._checkMatchEnd(sid)) return;
      }

      this._recordTelemetry();
      this._renderBoardAndHand();
      if (this._checkMatchEnd(sid)) return;

      this.roundNum++;
      await this._beginRound(sid);
    }

    // Backwards-compatible alias
    resolveClashPhase() {
      return this.endPlayerTurn();
    }

    _finishEncounter(playerVictory, sid) {
      if (sid !== this.sessionId) return;
      this.phase = 'ended';
      this.battleStarted = false;
      this.autoPlay = false;
      this._autoLoopRunning = false;
      this.actionBusy = false;
      this.activeArrow = null;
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
          durationMs: 320, arcY: side === 'player' ? -44 : 26, startScale: 1.0, endScale: 0.48, spinDeg: 26, flipToBack: true,
        }, sid);
        if (sid === this.sessionId) this._pulseEl(discEl, 'anim-pile-shake', 260);
      } else {
        cardEl.classList.add('anim-card-ko');
        await this._sleep(280, sid);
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
      if (!(await this._sleep(190, sid))) { if (windupChip) windupChip.remove(); return; }

      for (let h = 0; h < Math.max(1, hits); h++) {
        if (isMagic) {
          this._pulseEl(atkEl, 'anim-cast-lean', 260);
          this._spawnRingVfx(atkEl, color, 48);
          this.activeArrow = null;
          await this._launchProjectile(atkEl, defEl, { color, coreColor: isCrit ? '#FFF2B2' : '#FFFFFF', radius: isCrit ? 11 : 8, durationMs: 210 }, sid);
          if (sid !== this.sessionId) { if (windupChip) windupChip.remove(); return; }
        } else {
          if (h === 0) {
            const windMs = Math.max(45, 85 / this.speedMult);
            atkEl.style.transition = `transform ${windMs}ms cubic-bezier(.4,0,.2,1)`;
            atkEl.style.transform = `translate(${-ux * 14}px, ${-uy * 14}px) rotate(${(-tiltDeg * 0.45).toFixed(1)}deg) scale(1.06)`;
            if (!(await this._sleep(windMs, sid))) { if (windupChip) windupChip.remove(); return; }
          }
          const lungeMs = Math.max(80, (hits > 1 ? 120 : 180) / this.speedMult);
          atkEl.style.transition = `transform ${lungeMs}ms cubic-bezier(.22,1,.36,1)`;
          atkEl.style.transform = `translate(${(dx * 0.78).toFixed(1)}px, ${(dy * 0.78).toFixed(1)}px) rotate(${tiltDeg.toFixed(1)}deg) scale(1.10)`;
          if (!(await this._sleep(lungeMs, sid))) { if (windupChip) windupChip.remove(); return; }
          this.activeArrow = null;
        }

        const defMs = Math.max(70, 140 / this.speedMult);
        defEl.style.transition = `transform ${defMs}ms ease-out`;
        defEl.style.transform = `translate(${(ux * (isCrit ? 22 : 14)).toFixed(1)}px, ${(uy * (isCrit ? 22 : 14)).toFixed(1)}px) rotate(${isCrit ? 7 : 3}deg)`;
        this._spawnSlashVfx(bx, by, Math.atan2(dy, dx) + h * 0.5, isMagic, isCrit ? '#D9AE42' : color);
        this._spawnRingVfx(defEl, isCrit ? '#D9AE42' : color, isCrit ? 78 : 54);
        this._spawnVfxBurst(defEl, isCrit ? '#D9AE42' : color, isCrit ? 20 : 11);
        if (isCrit && h === 0) this._pulseEl(mat, 'anim-mat-shake', 240);
        SFX.playHit(isMagic, isCrit);

        if (h < hits - 1) {
          atkEl.style.transform = `translate(${(dx * 0.35).toFixed(1)}px, ${(dy * 0.35).toFixed(1)}px) rotate(${(-tiltDeg * 0.4).toFixed(1)}deg) scale(1.04)`;
          defEl.style.transform = '';
          if (!(await this._sleep(70, sid))) { if (windupChip) windupChip.remove(); return; }
        } else {
          await this._sleep(Math.max(60, 120 / this.speedMult), sid);
        }
      }

      if (windupChip) windupChip.remove();
      atkEl.style.transition = `transform ${Math.max(120, 220 / this.speedMult)}ms cubic-bezier(.34,1.35,.64,1)`;
      atkEl.style.transform = '';
      defEl.style.transform = '';
      await this._sleep(Math.max(90, 160 / this.speedMult), sid);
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
          if (!(await this._sleep(42, sid))) return;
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
