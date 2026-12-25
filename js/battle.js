/* =================================================================
   Pocket Arena — Slay the Spire × Pokémon Pocket 3-Slot Battler
   Features:
   - 10-card draw/discard deck, Energy (3 + Fate d6), Resonance −1E
   - Play to empty slot OR Fuse onto occupied slot (+ATK/+HP + Combo)
   - Combo Surge (3+ cards/turn = +1 Energy & +20% Board ATK)
   - Telegraphed Enemy Intents (⚔ ~DMG → S1..S3)
   - Procedural card-to-card flying attack animations with curved
     SVG/Canvas targeting arrows, target reticle, recoil & ink slashes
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
      this.logOpen = false;
      this.sessionId = 0;
      this.phase = 'idle'; // 'player' | 'clash' | 'ended'

      this.enemySlots = [null, null, null];
      this.playerSlots = [null, null, null];
      this.waves = [];
      this.waveIdx = 0;

      this.drawPile = [];
      this.hand = [];
      this.discardPile = [];
      this.energy = 3;
      this.maxEnergy = 3;
      this.fateDie = 6;
      this.cardsPlayedTurn = 0;
      this.surgeFiredTurn = false;
      this.affinitiesPlayedTurn = {};
      this.selectedHandIdx = -1;
      this.roundNum = 1;
      this.playerKOs = 0;

      this.vfxParticles = [];
      this.activeArrow = null;
      this.vfxSlashes = [];
      this.vfxRaf = null;
    }

    get speedMult() { return SPEEDS[this.speedIdx].mult; }

    abort() {
      this.sessionId++;
      this.phase = 'idle';
      this.activeArrow = null;
      this.vfxSlashes = [];
      if (this.vfxRaf) { cancelAnimationFrame(this.vfxRaf); this.vfxRaf = null; }
    }

    async _sleep(ms, sid) {
      const scaled = Math.max(25, ms / this.speedMult);
      await new Promise(r => setTimeout(r, scaled));
      return sid === this.sessionId;
    }

    _allMatchups() {
      const s = this.app.state;
      const campaign = CD.CAMPAIGN_STAGES.map(st => ({
        kind: 'campaign', id: st.id,
        label: `Stage ${st.num}: ${st.title}`,
        sub: (s.clearedStages || []).includes(st.id)
          ? `Cleared ✓ · ${st.waves.length}w`
          : (st.num <= (s.unlockedStage || 1) ? `+${st.rewardDust} Dust · ${st.waves.length}w` : 'Locked'),
        locked: st.num > (s.unlockedStage || 1),
        data: st,
      }));
      const classic = CD.CLASSIC_MATCHUPS.map(m => ({
        kind: 'classic', id: m.id,
        label: m.title, sub: 'Classic 3-Slot Arena', locked: false, data: m,
      }));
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
              <button class="btn btn-sm ${this.autoPlay ? 'btn-gold' : 'btn-ghost'}" id="autoToggleBtn" type="button">${this.autoPlay ? 'Auto: ON' : 'Auto'}</button>
              <button class="btn btn-ghost btn-sm" id="battleSpeedBtn">${SPEEDS[this.speedIdx].label}</button>
              <button class="btn btn-ghost btn-sm" id="battleLogToggle">${this.logOpen ? 'Hide Log' : 'Log'}</button>
              <button class="btn btn-ghost btn-sm" id="battleRestartBtn" type="button">↻</button>
            </div>
          </div>

          <div class="battle-layout ${this.logOpen ? 'has-log' : ''}">
            <div class="playmat sts-playmat" id="playmat">
              <canvas class="playmat-vfx" id="vfxCanvas"></canvas>
              <span class="mat-corner tl"></span><span class="mat-corner tr"></span>
              <span class="mat-corner bl"></span><span class="mat-corner br"></span>

              <!-- Enemy 3-Slot Row -->
              <div class="board-row enemy-row" id="enemyRow">
                ${[0, 1, 2].map(i => `<div class="board-slot enemy-slot" id="enemySlot${i}" data-slot="${i}"></div>`).join('')}
              </div>

              <!-- Center Clash / Energy / Dice / Action Bar -->
              <div class="clash-wrap">
                <div class="sts-center-bar">
                  <div class="sts-energy-group">
                    <div class="energy-orb" id="energyOrb" title="Energy per turn: 3 (+1 if Fate d6 is 5–6)">
                      <span class="e-bolt">⚡</span><strong id="energyVal">3/3</strong>
                    </div>
                    <span class="combo-chip" id="comboChip" hidden>COMBO ×0</span>
                  </div>

                  <div class="callout-pill sts-callout" id="calloutPill">
                    <div class="callout-top-row">
                      <span class="roll-type-tag" id="rollTypeTag">TURN 1</span>
                      <span class="callout-main" id="calloutMain">Play Cards or Fuse</span>
                    </div>
                    <span class="callout-sub" id="calloutSub">Click a card in hand to deploy · Click an occupied slot to Fuse (+ATK/+HP)</span>
                  </div>

                  <div class="sts-right-actions">
                    <div class="dice-tray compact-dice" id="diceTray">
                      <div class="die-slot" id="diceVisualSlot">${Art.renderDieFaceSVG(6, 28)}${Art.renderDieFaceSVG(5, 28)}</div>
                      <div class="dice-readout"><span class="dice-formula" id="diceFormula">2d6</span><strong class="dice-total" id="diceTotal">—</strong></div>
                    </div>
                    <button class="btn btn-primary clash-btn" id="clashBtn" type="button">Clash! ⚔</button>
                  </div>
                </div>
                <div class="dice-key-bar">
                  <span class="dk-title">2d6 KEY:</span>
                  <span class="dk-item is-fumble"><b>2</b> ×0.5</span>
                  <span class="dk-item"><b>3–5</b> ×0.8</span>
                  <span class="dk-item"><b>6–8</b> ×1.0</span>
                  <span class="dk-item is-strong"><b>9–10</b> ×1.25</span>
                  <span class="dk-item is-crit"><b>11–12</b> ×1.5 CRIT</span>
                  <span class="dk-sep">·</span>
                  <span class="dk-item"><b>Same Affinity</b> −1E</span>
                  <span class="dk-item is-crit"><b>3+ Cards</b> Surge +1E &amp; +20% ATK</span>
                </div>
              </div>

              <!-- Player 3-Slot Row -->
              <div class="board-row player-row" id="playerRow">
                ${[0, 1, 2].map(i => `<div class="board-slot player-slot" id="playerSlot${i}" data-slot="${i}"></div>`).join('')}
              </div>

              <!-- Fanned Hand Tray -->
              <div class="hand-dock" id="handDock">
                <div class="pile-badge" id="drawPileBadge" title="Draw Pile"><span>DRAW</span><strong id="drawCount">0</strong></div>
                <div class="hand-fan" id="handFan"></div>
                <div class="pile-badge is-discard" id="discardPileBadge" title="Discard Pile"><span>DISC</span><strong id="discardCount">0</strong></div>
              </div>
            </div>

            <aside class="combat-log-drawer" id="combatLogDrawer">
              <div class="log-head">
                <span>Battle Log</span>
                <button class="btn-link" id="clearLogBtn" type="button">Clear</button>
              </div>
              <div class="log-body" id="battleLogBody"></div>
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
        SFX.playClick();
        this.autoPlay = !this.autoPlay;
        const b = container.querySelector('#autoToggleBtn');
        b.textContent = this.autoPlay ? 'Auto: ON' : 'Auto';
        b.className = `btn btn-sm ${this.autoPlay ? 'btn-gold' : 'btn-ghost'}`;
        if (this.autoPlay && this.phase === 'player') this._runAutoPlayerTurn();
      });

      container.querySelector('#battleSpeedBtn').addEventListener('click', () => {
        SFX.playClick();
        this.speedIdx = (this.speedIdx + 1) % SPEEDS.length;
        container.querySelector('#battleSpeedBtn').textContent = SPEEDS[this.speedIdx].label;
      });

      container.querySelector('#battleLogToggle').addEventListener('click', () => {
        SFX.playClick();
        this.logOpen = !this.logOpen;
        this.container.querySelector('.battle-layout').classList.toggle('has-log', this.logOpen);
        container.querySelector('#battleLogToggle').textContent = this.logOpen ? 'Hide Log' : 'Log';
      });

      container.querySelector('#clearLogBtn').addEventListener('click', () => {
        const log = container.querySelector('#battleLogBody');
        if (log) log.innerHTML = '';
      });

      container.querySelector('#battleRestartBtn').addEventListener('click', () => {
        SFX.playClick();
        this.startNewEncounter();
      });

      container.querySelector('#clashBtn').addEventListener('click', () => {
        if (this.phase !== 'player') return;
        SFX.playClick();
        this.resolveClashPhase();
      });

      // Click player board slots to deploy or fuse selected hand card
      container.querySelectorAll('.player-slot').forEach(slotEl => {
        slotEl.addEventListener('click', () => {
          if (this.phase !== 'player' || this.selectedHandIdx < 0) return;
          const slotIdx = Number(slotEl.dataset.slot);
          this._playHandCardToSlot(this.selectedHandIdx, slotIdx);
        });
      });

      this._resizeCanvas();
      this.startNewEncounter();
    }

    _resizeCanvas() {
      const mat = this.container.querySelector('#playmat');
      const canvas = this.container.querySelector('#vfxCanvas');
      if (!mat || !canvas) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, mat.clientWidth * dpr);
      canvas.height = Math.max(1, mat.clientHeight * dpr);
      canvas.style.width = `${mat.clientWidth}px`;
      canvas.style.height = `${mat.clientHeight}px`;
    }

    _buildWaves() {
      if (this.mode === 'classic') {
        const match = CD.CLASSIC_MATCHUPS.find(m => m.id === this.selectedClassicId) || CD.CLASSIC_MATCHUPS[0];
        return { waves: match.buildWaves(), meta: match };
      }
      const stage = CD.CAMPAIGN_STAGES.find(st => st.id === this.selectedStageId) || CD.CAMPAIGN_STAGES[0];
      const waves = stage.waves.map(row =>
        row.map(id => (id && CD.CARD_BY_ID[id] ? CD.cardToEntity(CD.CARD_BY_ID[id], 0) : null))
      );
      return { waves, meta: stage };
    }

    _buildPlayerDrawDeck() {
      const s = this.app.state;
      const ids = (s.deck && s.deck.length >= 6) ? s.deck.slice(0, 10) : CD.STARTER_DECK_IDS.slice();
      const cards = ids.map(id => CD.CARD_BY_ID[id]).filter(Boolean);
      return CE.shuffleWithDice(cards);
    }

    startNewEncounter() {
      this.abort();
      const sid = this.sessionId;
      const { waves, meta } = this._buildWaves();
      this.meta = meta;
      this.waves = waves;
      this.waveIdx = 0;
      this.roundNum = 1;
      this.playerKOs = 0;
      this.playerSlots = [null, null, null];
      this.enemySlots = waves[0].map(e => (e ? e.clone() : null));
      this.drawPile = this._buildPlayerDrawDeck();
      this.hand = [];
      this.discardPile = [];
      this.selectedHandIdx = -1;

      const banner = this.container.querySelector('#battleResultBanner');
      if (banner) banner.hidden = true;
      const logBody = this.container.querySelector('#battleLogBody');
      if (logBody) logBody.innerHTML = '';

      this._log(`═══ ${meta.title} (Wave 1/${waves.length}) ═══`, 'heading');

      // Enemy deploy START abilities
      this.enemySlots.forEach((e) => {
        if (e) {
          const ev = CE.triggerDeployAbility(e, this.playerSlots, 'enemy');
          if (ev) this._log(`  ${e.name}: ${ev.summary}`, 'trait');
        }
      });

      this._beginPlayerTurn(sid);
    }

    _drawCards(n) {
      let drawn = 0;
      for (let i = 0; i < n; i++) {
        if (this.hand.length >= 6) break;
        if (this.drawPile.length === 0) {
          if (this.discardPile.length === 0) break;
          this.drawPile = CE.shuffleWithDice(this.discardPile);
          this.discardPile = [];
          this._log('Shuffled discard pile back into draw deck (dice).', 'info');
        }
        const c = this.drawPile.pop();
        if (c) { this.hand.push(c); drawn++; }
      }
      return drawn;
    }

    async _beginPlayerTurn(sid) {
      if (sid !== this.sessionId) return;
      this.phase = 'player';
      this.cardsPlayedTurn = 0;
      this.surgeFiredTurn = false;
      this.affinitiesPlayedTurn = {};
      this.selectedHandIdx = -1;

      // Clear temp ATK buffs from previous turn
      this.playerSlots.forEach(u => u && u.clearTempBuffs());
      this.enemySlots.forEach(u => u && u.clearTempBuffs());

      // Fate Energy Die (1d6: 5–6 gives +1 Bonus Energy)
      const fate = CE.rollFateEnergyDie();
      this.fateDie = fate.die;
      this.maxEnergy = fate.total;
      this.energy = fate.total;

      const drawCount = this.roundNum === 1 ? 4 : Math.max(2, 4 - this.hand.length);
      this._drawCards(Math.max(1, drawCount));

      this._renderBoardAndHand();
      await this._showDice({
        mode: '1d6', d1: fate.die,
        formula: 'FATE d6', totalText: `⚡${fate.total}`,
        tone: fate.bonus > 0 ? 'crit' : 'init', sid,
      });
      if (sid !== this.sessionId) return;

      this._setCallout(
        `TURN ${this.roundNum}`,
        fate.bonus > 0 ? `Lucky Fate d6=${fate.die}! ⚡4 Energy` : `Fate d6=${fate.die} → ⚡3 Energy`,
        'Tap a card in hand to deploy or Fuse · Same Affinity costs −1 Energy!',
        fate.bonus > 0 ? 'crit' : ''
      );
      this._log(`— Turn ${this.roundNum}: Fate d6=${fate.die} → ${this.energy} Energy, Hand=${this.hand.length} —`, 'info');

      if (this.autoPlay) this._runAutoPlayerTurn();
    }

    async _runAutoPlayerTurn() {
      const sid = this.sessionId;
      await this._sleep(360, sid);
      while (sid === this.sessionId && this.phase === 'player' && this.autoPlay) {
        let playedAny = false;
        for (let i = 0; i < this.hand.length; i++) {
          const card = this.hand[i];
          const cost = CE.getEffectiveCost(card, this.playerSlots);
          if (cost <= this.energy) {
            const emptyIdx = this.playerSlots.findIndex(u => !u || u.hp <= 0);
            const targetIdx = emptyIdx >= 0 ? emptyIdx : (this.playerSlots[1] ? 1 : 0);
            await this._playHandCardToSlot(i, targetIdx);
            playedAny = true;
            await this._sleep(340, sid);
            break;
          }
        }
        if (!playedAny) break;
      }
      if (sid === this.sessionId && this.phase === 'player' && this.autoPlay) {
        await this._sleep(260, sid);
        this.resolveClashPhase();
      }
    }

    async _playHandCardToSlot(handIdx, slotIdx) {
      if (this.phase !== 'player') return;
      const card = this.hand[handIdx];
      if (!card) return;
      const cost = CE.getEffectiveCost(card, this.playerSlots);
      if (cost > this.energy) {
        this._setCallout('LOW ENERGY', `Need ⚡${cost} Energy`, 'Click Clash! ⚔ to attack with your current board!', 'fumble');
        return;
      }

      const sid = this.sessionId;
      this.energy -= cost;
      this.hand.splice(handIdx, 1);
      this.discardPile.push(card);
      this.selectedHandIdx = -1;
      this.cardsPlayedTurn++;

      const flair = (this.app.state.flair && this.app.state.flair[card.id]) || 0;
      const incomingEnt = CD.cardToEntity(card, flair);
      const existing = this.playerSlots[slotIdx];
      let actor;
      let isFuse = false;

      if (existing && existing.hp > 0) {
        const gained = existing.fuseWith(incomingEnt);
        actor = existing;
        isFuse = true;
        this._log(`✦ FUSED ${card.name} → ${existing.name} (+${gained.atkGain} ATK, +${gained.hpGain} HP)!`, 'win');
      } else {
        this.playerSlots[slotIdx] = incomingEnt;
        actor = incomingEnt;
        const depEv = CE.triggerDeployAbility(actor, this.enemySlots, 'player');
        if (depEv) this._log(`  ✦ ${actor.name}'s ${depEv.abilityName}: ${depEv.summary}`, 'trait');
      }

      // On-Play Affinity Combo Effect
      const comboEv = CE.applyOnPlayEffect({
        actor,
        effectAffinity: card.affinity,
        actorSlotIdx: slotIdx,
        friendlySlots: this.playerSlots,
        enemySlots: this.enemySlots,
        drawFn: (k) => this._drawCards(k),
      });

      // Track Affinity Resonance (2+ cards of same affinity in 1 turn)
      this.affinitiesPlayedTurn[card.affinity] = (this.affinitiesPlayedTurn[card.affinity] || 0) + 1;
      let resTriggered = false;
      if (this.affinitiesPlayedTurn[card.affinity] === 2) {
        resTriggered = true;
        this.playerSlots.forEach(u => {
          if (u && u.hp > 0 && u.affinity === card.affinity) {
            u.tempAtkBuff += 6;
            u.addShield(12);
          }
        });
        this._log(`★ ${card.affinity.toUpperCase()} RESONANCE! +6 ATK & +12 Shield to matching allies!`, 'win');
      }

      // Track Combo Surge (3+ cards in 1 turn)
      let surgeTriggered = false;
      if (this.cardsPlayedTurn >= 3 && !this.surgeFiredTurn) {
        this.surgeFiredTurn = true;
        surgeTriggered = true;
        this.energy += 1;
        this.playerSlots.forEach(u => {
          if (u && u.hp > 0) u.tempAtkBuff += Math.max(4, Math.round(u.atk * 0.20));
        });
        this._log(`★ COMBO SURGE (3+ cards)! +1 Energy & +20% ATK to board!`, 'win');
      }

      SFX.playRarityChime(surgeTriggered ? 5 : isFuse || resTriggered ? 4 : card.rarityTier >= 4 ? 3 : 2);
      this._renderBoardAndHand();

      // Visual toast & VFX on the affected slot!
      const slotCardEl = this._getSlotCardEl('player', slotIdx);
      if (slotCardEl) {
        CR.triggerAbilityHighlight(slotCardEl, {
          name: surgeTriggered ? 'COMBO SURGE!' : isFuse ? `FUSED ×${actor.fuseRank}` : comboEv.name,
          toast: surgeTriggered ? '+1⚡ & +20% ATK!' : comboEv.detail,
          tone: surgeTriggered ? 'gold' : comboEv.tone,
          succeeded: true,
        });
        this._spawnVfxBurst(slotCardEl, (CD.AFFINITIES[card.affinity] || {}).color || '#D9AE42', isFuse ? 18 : 12);
      }

      if (comboEv.instantHit) {
        const foeEl = this._getSlotCardEl('enemy', comboEv.instantHit.targetSlotIdx);
        if (foeEl) {
          this._spawnFloatNumber(foeEl, `−${comboEv.instantHit.dmg}`, 'crit');
          this._spawnVfxBurst(foeEl, '#C43E2F', 14);
        }
        this._cleanupDeadSlots();
        this._renderBoardAndHand();
      }

      this._setCallout(
        surgeTriggered ? 'COMBO SURGE!' : isFuse ? `FUSED ×${actor.fuseRank}` : comboEv.name,
        `${card.name} → S${slotIdx + 1}: ${comboEv.detail}${resTriggered ? ' · +RESONANCE!' : ''}`,
        surgeTriggered ? 'All allies +20% ATK & +1 Energy! Play again or Clash!' : resTriggered ? 'Same Affinity Resonance: +6 ATK & +12 Shield!' : 'Play another card or hit Clash! ⚔ to attack.',
        surgeTriggered || resTriggered ? 'crit' : 'ability'
      );

      if (this._checkWaveClear(sid)) return;
    }

    _cleanupDeadSlots() {
      for (let i = 0; i < 3; i++) {
        if (this.enemySlots[i] && this.enemySlots[i].hp <= 0) this.enemySlots[i] = null;
        if (this.playerSlots[i] && this.playerSlots[i].hp <= 0) {
          this.playerKOs++;
          this.playerSlots[i] = null;
        }
      }
    }

    _checkWaveClear(sid) {
      const aliveEnemies = this.enemySlots.filter(u => u && u.hp > 0).length;
      if (aliveEnemies > 0) return false;

      if (this.waveIdx < this.waves.length - 1) {
        this.waveIdx++;
        this.enemySlots = this.waves[this.waveIdx].map(e => (e ? e.clone() : null));
        this.enemySlots.forEach(e => e && CE.triggerDeployAbility(e, this.playerSlots, 'enemy'));
        this._log(`═══ WAVE ${this.waveIdx + 1}/${this.waves.length} INCOMING! ═══`, 'heading');
        this._setCallout(`WAVE ${this.waveIdx + 1}`, 'Reinforcements Arrive!', 'Your board & hand carry forward — play your combo!', 'init');
        this._renderBoardAndHand();
        return false;
      }
      this._finishEncounter(true, sid);
      return true;
    }

    _renderBoardAndHand() {
      const waveSub = this.container.querySelector('#stageWaveSub');
      if (waveSub) waveSub.textContent = `Wave ${this.waveIdx + 1}/${this.waves.length} · Turn ${this.roundNum} · Lost ${this.playerKOs}/3`;

      // Energy & Combo badges
      const eVal = this.container.querySelector('#energyVal');
      if (eVal) eVal.textContent = `${this.energy}/${this.maxEnergy}`;
      const eOrb = this.container.querySelector('#energyOrb');
      if (eOrb) eOrb.classList.toggle('is-empty', this.energy <= 0);
      const comboChip = this.container.querySelector('#comboChip');
      if (comboChip) {
        comboChip.hidden = this.cardsPlayedTurn < 2;
        comboChip.textContent = this.surgeFiredTurn ? `SURGE ×${this.cardsPlayedTurn}!` : `COMBO ×${this.cardsPlayedTurn}`;
      }

      // Enemy 3-Slot Row + Telegraphed Intents
      for (let i = 0; i < 3; i++) {
        const slot = this.container.querySelector(`#enemySlot${i}`);
        if (!slot) continue;
        slot.innerHTML = '';
        const ent = this.enemySlots[i];
        if (ent && ent.hp > 0) {
          const intent = CE.previewEnemyIntent(ent, i, this.playerSlots);
          if (intent) {
            const pill = document.createElement('div');
            pill.className = `intent-pill ${intent.isSuper ? 'is-super' : ''}`;
            pill.textContent = intent.label;
            slot.appendChild(pill);
          }
          const cEl = CR.createEntityCardElement(ent, 'slot');
          CR.updateBattleCardHUD(cEl, ent);
          slot.appendChild(cEl);
        } else {
          slot.innerHTML = `<div class="empty-board-slot is-enemy"><span>S${i + 1}</span></div>`;
        }
      }

      // Player 3-Slot Row
      const hasSel = this.selectedHandIdx >= 0 && this.phase === 'player';
      for (let i = 0; i < 3; i++) {
        const slot = this.container.querySelector(`#playerSlot${i}`);
        if (!slot) continue;
        slot.innerHTML = '';
        slot.classList.toggle('is-drop-ready', hasSel);
        const ent = this.playerSlots[i];
        if (ent && ent.hp > 0) {
          const cEl = CR.createEntityCardElement(ent, 'slot');
          CR.updateBattleCardHUD(cEl, ent);
          slot.appendChild(cEl);
          if (hasSel) {
            const tag = document.createElement('div');
            tag.className = 'fuse-prompt';
            tag.textContent = '✦ FUSE';
            slot.appendChild(tag);
          }
        } else {
          slot.innerHTML = `<div class="empty-board-slot ${hasSel ? 'is-glow' : ''}"><span>${hasSel ? '+ DEPLOY' : `S${i + 1}`}</span></div>`;
        }
      }

      // Draw & Discard Counters + Fanned Hand
      const dc = this.container.querySelector('#drawCount');
      if (dc) dc.textContent = String(this.drawPile.length);
      const disc = this.container.querySelector('#discardCount');
      if (disc) disc.textContent = String(this.discardPile.length);

      const fan = this.container.querySelector('#handFan');
      if (fan) {
        fan.innerHTML = '';
        const mid = (this.hand.length - 1) / 2;
        this.hand.forEach((card, idx) => {
          const bCost = CE.getBaseCost(card.rarityTier);
          const eCost = CE.getEffectiveCost(card, this.playerSlots);
          const playable = this.phase === 'player' && eCost <= this.energy;
          const cardEl = CR.createCardElement(card, {
            variant: 'hand',
            flair: (this.app.state.flair && this.app.state.flair[card.id]) || 0,
            baseCost: bCost,
            effectiveCost: eCost,
            discounted: eCost < bCost,
            playable,
            selected: idx === this.selectedHandIdx,
            tilt: false,
            onClick: () => {
              if (this.phase !== 'player' || !playable) return;
              // 1-tap instant play to first empty slot, or select to choose Fuse slot!
              const emptyIdx = this.playerSlots.findIndex(u => !u || u.hp <= 0);
              if (this.selectedHandIdx === idx) {
                const target = emptyIdx >= 0 ? emptyIdx : (this.playerSlots[1] ? 1 : 0);
                this._playHandCardToSlot(idx, target);
              } else if (emptyIdx >= 0) {
                this._playHandCardToSlot(idx, emptyIdx);
              } else {
                SFX.playClick();
                this.selectedHandIdx = idx;
                this._renderBoardAndHand();
                this._setCallout('FUSE CARD', `Tap a board slot to Fuse ${card.name}!`, 'Fuse grants +35% ATK, +30% HP & triggers its On-Play Combo!', 'ability');
              }
            },
          });
          const angle = (idx - mid) * 3.2;
          const lift = Math.abs(idx - mid) * 3;
          cardEl.style.transform = `rotate(${angle.toFixed(1)}deg) translateY(${lift}px)`;
          fan.appendChild(cardEl);
        });
      }

      const clashBtn = this.container.querySelector('#clashBtn');
      if (clashBtn) {
        clashBtn.disabled = this.phase !== 'player';
        clashBtn.textContent = this.phase === 'clash' ? 'Clashing…' : 'Clash! ⚔';
      }
    }

    _getSlotCardEl(side, idx) {
      return this.container.querySelector(`#${side}Slot${idx} .tcg-card-wrap`);
    }

    // ---------- Procedural Card-to-Card Attack Animation + Targeting Arrow ----------
    async _animateProceduralAttack(atkEl, defEl, { isMagic, isCrit, color }, sid) {
      if (!atkEl || !defEl) return;
      const mat = this.container.querySelector('#playmat');
      if (!mat) return;
      this._resizeCanvas();
      const matR = mat.getBoundingClientRect();
      const aR = atkEl.getBoundingClientRect();
      const dR = defEl.getBoundingClientRect();

      const ax = aR.left - matR.left + aR.width / 2;
      const ay = aR.top - matR.top + aR.height / 2;
      const bx = dR.left - matR.left + dR.width / 2;
      const by = dR.top - matR.top + dR.height / 2;
      const dx = bx - ax;
      const dy = by - ay;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const ux = dx / dist;
      const uy = dy / dist;
      const tiltDeg = Math.max(-18, Math.min(18, (dx / 180) * 12));

      // 1. Targeting Lock: draw curved arrow & reticle
      atkEl.classList.add('is-attacking-card');
      defEl.classList.add('is-targeted-card');
      this.activeArrow = { ax, ay, bx, by, color, progress: 0 };
      if (!this.vfxRaf) this._tickVfx();
      if (!(await this._sleep(260, sid))) return;

      // 2. Physical Card-to-Card Lunge along exact vector
      const lungeMs = Math.max(120, 230 / this.speedMult);
      atkEl.style.transition = `transform ${lungeMs}ms cubic-bezier(.22,1,.36,1)`;
      atkEl.style.transform = `translate(${dx * 0.78}px, ${dy * 0.78}px) rotate(${tiltDeg}deg) scale(1.09)`;
      if (!(await this._sleep(lungeMs, sid))) return;

      // 3. Collision Impact: recoil + ink slash / arcane ring + particles
      this.activeArrow = null;
      const defMs = Math.max(100, 180 / this.speedMult);
      defEl.style.transition = `transform ${defMs}ms ease-out`;
      defEl.style.transform = `translate(${ux * 16}px, ${uy * 16}px) rotate(${isCrit ? 6 : 3}deg)`;

      this._spawnSlashVfx(bx, by, Math.atan2(dy, dx), isMagic, isCrit ? '#D9AE42' : color);
      this._spawnVfxBurst(defEl, isCrit ? '#D9AE42' : color, isCrit ? 20 : 12);
      SFX.playHit(isMagic, isCrit);

      await this._sleep(Math.max(90, 160 / this.speedMult), sid);

      // 4. Elastic Return
      atkEl.style.transition = `transform ${Math.max(160, 280 / this.speedMult)}ms cubic-bezier(.34,1.35,.64,1)`;
      atkEl.style.transform = '';
      defEl.style.transform = '';
      await this._sleep(Math.max(120, 220 / this.speedMult), sid);
      atkEl.classList.remove('is-attacking-card');
      defEl.classList.remove('is-targeted-card');
      atkEl.style.transition = '';
      defEl.style.transition = '';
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
      const num = document.createElement('div');
      num.className = `float-callout is-${tone}`;
      num.textContent = text;
      targetEl.appendChild(num);
      setTimeout(() => num.remove(), Math.max(280, 820 / this.speedMult));
    }

    _spawnVfxBurst(targetEl, color = '#C43E2F', count = 12) {
      const mat = this.container.querySelector('#playmat');
      const canvas = this.container.querySelector('#vfxCanvas');
      if (!mat || !canvas || !targetEl) return;
      const matR = mat.getBoundingClientRect();
      const tR = targetEl.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cx = (tR.left - matR.left + tR.width / 2) * dpr;
      const cy = (tR.top - matR.top + tR.height / 2) * dpr;
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        const spd = (2.4 + Math.random() * 4.8) * dpr;
        this.vfxParticles.push({ x: cx, y: cy, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, r: (2.8 + Math.random() * 4) * dpr, color, life: 1 });
      }
      if (!this.vfxRaf) this._tickVfx();
    }

    _tickVfx() {
      const canvas = this.container.querySelector('#vfxCanvas');
      if (!canvas) { this.vfxRaf = null; return; }
      const ctx = canvas.getContext('2d');
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Draw curved targeting arrow + reticle
      if (this.activeArrow) {
        const a = this.activeArrow;
        a.progress = Math.min(1, a.progress + 0.14);
        const mx = (a.ax + a.bx) / 2 + (a.by - a.ay) * 0.12;
        const my = (a.ay + a.by) / 2 - (a.bx - a.ax) * 0.12;

        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.lineCap = 'round';
        // Subtle cream backing stroke so the targeting arrow pops cleanly
        ctx.strokeStyle = 'rgba(251, 249, 244, 0.85)';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(a.ax, a.ay);
        ctx.quadraticCurveTo(mx, my, a.bx, a.by);
        ctx.stroke();

        ctx.strokeStyle = a.color || '#C43E2F';
        ctx.lineWidth = 4;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(a.ax, a.ay);
        ctx.quadraticCurveTo(mx, my, a.bx, a.by);
        ctx.stroke();
        ctx.setLineDash([]);

        // Arrowhead triangle at target along quadratic curve tangent (bx - mx, by - my)
        const ang = Math.atan2(a.by - my, a.bx - mx);
        const headLen = 14;
        ctx.fillStyle = a.color || '#C43E2F';
        ctx.strokeStyle = 'rgba(251, 249, 244, 0.9)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(a.bx, a.by);
        ctx.lineTo(a.bx - headLen * Math.cos(ang - 0.5), a.by - headLen * Math.sin(ang - 0.5));
        ctx.lineTo(a.bx - headLen * Math.cos(ang + 0.5), a.by - headLen * Math.sin(ang + 0.5));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Pulsing reticle ring on target
        const r = 24 + Math.sin(Date.now() * 0.02) * 4;
        ctx.strokeStyle = a.color || '#C43E2F';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(a.bx, a.by, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Draw directional woodblock ink slash / arcane ring
      this.vfxSlashes = this.vfxSlashes.filter(s => s.life > 0.04);
      for (const s of this.vfxSlashes) {
        s.life -= 0.07;
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.globalAlpha = Math.max(0, s.life);
        if (s.isMagic) {
          ctx.strokeStyle = s.color;
          ctx.lineWidth = 4 * s.dpr * s.life;
          ctx.beginPath();
          ctx.arc(0, 0, (1 - s.life) * 58 * s.dpr + 10 * s.dpr, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.rotate(s.angle - 0.55);
          ctx.strokeStyle = '#1A1714';
          ctx.lineWidth = 10 * s.dpr * s.life;
          ctx.beginPath();
          ctx.arc(0, 0, 42 * s.dpr, -1.1, 0.9);
          ctx.stroke();
          ctx.strokeStyle = s.color;
          ctx.lineWidth = 5 * s.dpr * s.life;
          ctx.beginPath();
          ctx.arc(0, 0, 42 * s.dpr, -1.0, 0.85);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Draw particles
      this.vfxParticles = this.vfxParticles.filter(p => p.life > 0.02);
      for (const p of this.vfxParticles) {
        p.x += p.vx; p.y += p.vy;
        p.vx *= 0.92; p.vy *= 0.92;
        p.life -= 0.05;
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#1A1714';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * p.life, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      if (this.activeArrow || this.vfxSlashes.length > 0 || this.vfxParticles.length > 0) {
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
      const draw = (a, b) => {
        if (mode === '1d6') slot.innerHTML = Art.renderDieFaceSVG(a, 28);
        else slot.innerHTML = Art.renderDieFaceSVG(a, 28) + Art.renderDieFaceSVG(b, 28);
      };
      if (this.speedMult < 4) {
        tray.classList.add('is-rolling');
        SFX.playDiceRoll();
        for (let i = 0; i < 3; i++) {
          draw(CE.rollDie(6), CE.rollDie(6));
          if (!(await this._sleep(48, sid))) return;
        }
        tray.classList.remove('is-rolling');
      }
      draw(d1, d2);
      form.textContent = formula;
      tot.textContent = totalText;
      tray.dataset.tone = tone;
      if (tone === 'crit') SFX.playDiceCrit();
    }

    async resolveClashPhase() {
      const sid = this.sessionId;
      this.phase = 'clash';
      this.selectedHandIdx = -1;
      this._renderBoardAndHand();

      // Build turn order queue sorted by SPD + Initiative d6
      const queue = [];
      for (let i = 0; i < 3; i++) {
        if (this.playerSlots[i] && this.playerSlots[i].hp > 0) queue.push({ side: 'player', slotIdx: i, init: this.playerSlots[i].spd + CE.rollDie(6) });
        if (this.enemySlots[i] && this.enemySlots[i].hp > 0) queue.push({ side: 'enemy', slotIdx: i, init: this.enemySlots[i].spd + CE.rollDie(6) });
      }
      queue.sort((a, b) => b.init - a.init);

      for (const act of queue) {
        if (sid !== this.sessionId) return;
        const friendly = act.side === 'player' ? this.playerSlots : this.enemySlots;
        const foes = act.side === 'player' ? this.enemySlots : this.playerSlots;
        const foeSide = act.side === 'player' ? 'enemy' : 'player';
        const attacker = friendly[act.slotIdx];
        if (!attacker || attacker.hp <= 0) continue;

        // Start-of-turn ticks (Poison / Mend)
        for (const ev of CE.triggerTurnStart(attacker, act.side)) {
          const aEl = this._getSlotCardEl(act.side, act.slotIdx);
          if (aEl) CR.updateBattleCardHUD(aEl, attacker);
          if (ev.kind === 'poison') {
            this._spawnFloatNumber(aEl, `−${ev.amount} PSN`, 'poison');
            SFX.playPoison();
          } else {
            this._spawnFloatNumber(aEl, `+${ev.amount}`, 'heal');
            if (aEl) CR.triggerAbilityHighlight(aEl, { name: ev.abilityName, toast: ev.toast, tone: 'heal' });
            SFX.playHeal();
          }
          if (!(await this._sleep(260, sid))) return;
        }
        if (attacker.hp <= 0) {
          this._cleanupDeadSlots();
          this._renderBoardAndHand();
          if (this.playerKOs >= 3) { this._finishEncounter(false, sid); return; }
          continue;
        }

        let strikesLeft = 1;
        let bonusUsed = false;
        while (strikesLeft > 0 && attacker.hp > 0 && sid === this.sessionId) {
          strikesLeft--;
          const targetIdx = CE.pickTargetSlot(act.slotIdx, foes);
          if (targetIdx < 0) break;
          const defender = foes[targetIdx];
          const atkEl = this._getSlotCardEl(act.side, act.slotIdx);
          const defEl = this._getSlotCardEl(foeSide, targetIdx);

          const res = CE.resolveAttack(attacker, defender, act.side, foeSide);
          await this._showDice({
            mode: '2d6', d1: res.roll.d1, d2: res.roll.d2,
            formula: `2d6 ${res.evalRoll.label}`, totalText: String(res.roll.total),
            tone: res.evalRoll.tone, sid,
          });
          if (sid !== this.sessionId) return;

          const parts = [`2d6=${res.roll.total} (${res.roll.d1}+${res.roll.d2}) ${res.evalRoll.label} ×${res.evalRoll.mult}`, `Base ${res.baseDmg}`];
          if (res.weakMult > 1) parts.push('WEAK ×1.5');
          if (res.dragonBonus > 0) parts.push(`+${res.dragonBonus} fire`);
          if (res.ironGuardCut > 0) parts.push(`−${res.ironGuardCut} guard`);
          if (res.shieldAbsorbed > 0) parts.push(`${res.shieldAbsorbed} shielded`);

          this._setCallout(
            `${act.side === 'player' ? 'ALLY' : 'FOE'} • 2d6`,
            `${attacker.name} → ${defender.name}: ${res.finalDamage} DMG`,
            parts.join(' · '),
            res.evalRoll.tone === 'crit' ? 'crit' : res.weakMult > 1 ? 'super' : ''
          );
          this._log(`[R${this.roundNum}] ${attacker.name} → ${defender.name} (${res.move.name}, 2d6=${res.roll.total}) ${res.finalDamage} dmg`, res.evalRoll.isCrit ? 'win' : 'attack');

          const color = (CD.AFFINITIES[attacker.affinity] || {}).color || '#C43E2F';
          await this._animateProceduralAttack(atkEl, defEl, { isMagic: res.move.isMagic, isCrit: res.evalRoll.isCrit, color }, sid);
          if (sid !== this.sessionId) return;

          this._spawnFloatNumber(defEl, `${res.evalRoll.isCrit ? '★ ' : ''}−${res.finalDamage}`, res.evalRoll.isCrit ? 'crit' : 'dmg');
          if (res.healAmt > 0) this._spawnFloatNumber(atkEl, `+${res.healAmt}`, 'heal');
          if (res.reflectedDamage + res.recoilDamage > 0) this._spawnFloatNumber(atkEl, `−${res.reflectedDamage + res.recoilDamage}`, 'poison');

          if (atkEl) CR.updateBattleCardHUD(atkEl, attacker);
          if (defEl) CR.updateBattleCardHUD(defEl, defender);

          for (const abEv of res.abilityEvents) {
            const evEl = abEv.side === act.side ? atkEl : defEl;
            if (evEl) CR.triggerAbilityHighlight(evEl, { name: abEv.abilityName, toast: abEv.toast, tone: abEv.tone, succeeded: abEv.succeeded });
            this._log(`  ✦ ${abEv.actor.name}'s ${abEv.abilityName}: ${abEv.summary}`, 'trait');
            if (!(await this._sleep(260, sid))) return;
          }

          if (defender.hp <= 0 || attacker.hp <= 0) {
            if (defender.hp <= 0) this._log(`✕ ${defender.name} defeated!`, foeSide === 'enemy' ? 'win' : 'damage');
            if (attacker.hp <= 0) this._log(`✕ ${attacker.name} fell!`, act.side === 'enemy' ? 'win' : 'damage');
            this._cleanupDeadSlots();
            this._renderBoardAndHand();
            if (this.playerKOs >= 3) { this._finishEncounter(false, sid); return; }
            break;
          }

          const bonusEv = CE.checkBonusTurn(attacker, act.side, bonusUsed);
          if (bonusEv && bonusEv.succeeded) {
            bonusUsed = true;
            strikesLeft++;
            if (atkEl) CR.triggerAbilityHighlight(atkEl, { name: 'Windstep', toast: 'BONUS STRIKE!', tone: 'spd' });
            this._log(`  ✦ ${attacker.name}'s Windstep (d6=${bonusEv.die}) grants a bonus strike!`, 'win');
            if (!(await this._sleep(280, sid))) return;
          }
        }

        if (this._checkWaveClear(sid)) return;
      }

      // Check player loss (3 KOs — Pokémon Pocket rule, or empty board & empty deck)
      const boardAlive = this.playerSlots.filter(u => u && u.hp > 0).length;
      const deckAlive = this.hand.length + this.drawPile.length + this.discardPile.length;
      if (this.playerKOs >= 3 || (boardAlive === 0 && deckAlive === 0)) {
        this._finishEncounter(false, sid);
        return;
      }

      this.roundNum++;
      this._beginPlayerTurn(sid);
    }

    _finishEncounter(playerVictory, sid) {
      if (sid !== this.sessionId) return;
      this.phase = 'ended';
      this.activeArrow = null;
      this._renderBoardAndHand();
      if (playerVictory) SFX.playVictory();
      else SFX.playDefeat();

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
        rewardLine = firstClear ? `First Clear: +${dust} Dust${packs ? ` & +${packs} Free Pack${packs > 1 ? 's' : ''}` : ''}!` : `Replay Bonus: +${dust} Dust`;
      } else if (!playerVictory) {
        this.app.state.stardust += 25;
        this.app.saveState();
        this.app.updateHeaderHUD();
        rewardLine = '3 KOs — Consolation: +25 Dust. Fuse wounded allies or tune your 10-card deck!';
      } else {
        rewardLine = 'Classic Arena Victory!';
      }

      banner.hidden = false;
      banner.className = `battle-result-banner ${playerVictory ? 'is-win' : 'is-loss'}`;
      banner.innerHTML = `
        <div><h3>${playerVictory ? 'Victory!' : 'Defeated'}</h3><p>${rewardLine}</p></div>
        <div class="result-btns">
          <button class="btn btn-primary" id="resRematchBtn">Play Again</button>
          <button class="btn btn-gold" id="resPacksBtn">Open Packs</button>
        </div>
      `;
      banner.querySelector('#resRematchBtn').addEventListener('click', () => this.startNewEncounter());
      banner.querySelector('#resPacksBtn').addEventListener('click', () => this.app.switchTab('packs'));
    }

    _setCallout(rollTag, main, sub, tone = '') {
      const pill = this.container.querySelector('#calloutPill');
      const tag = this.container.querySelector('#rollTypeTag');
      const m = this.container.querySelector('#calloutMain');
      const sb = this.container.querySelector('#calloutSub');
      if (!pill || !tag || !m || !sb) return;
      tag.textContent = rollTag;
      tag.dataset.tone = tone;
      m.textContent = main;
      sb.textContent = sub;
      pill.dataset.tone = tone;
    }

    _log(msg, cls = '') {
      const body = this.container.querySelector('#battleLogBody');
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
