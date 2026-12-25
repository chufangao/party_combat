/* =================================================================
   Pocket Arena — Slay the Spire × Pokémon Pocket 3-Slot Battler
   Features:
   - 10-card draw/discard deck, Energy (3 + Fate d6), Resonance −1E
   - Play to empty slot OR cast as Combo Cast when board is full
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
      this.vfxProjectiles = [];
      this.vfxRings = [];
      this.vfxRaf = null;
      this.actionBusy = false;
      this.turnOrderMap = {};
      this.activeTurnKey = null;
    }

    get speedMult() { return SPEEDS[this.speedIdx].mult; }

    abort() {
      this.sessionId++;
      this.phase = 'idle';
      this.actionBusy = false;
      this.activeArrow = null;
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
        this.container.querySelectorAll('.flying-card-ghost, .flying-card-back, .playmat-phase-banner, .move-windup-chip, .orb-float-callout').forEach(el => el.remove());
      }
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
                      <span class="callout-main" id="calloutMain">Deploy or Cast Combos</span>
                    </div>
                    <span class="callout-sub" id="calloutSub">Tap a card in hand to deploy — or cast as a Combo when board is full!</span>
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

      // Click an empty player slot to deploy (Combo Cast happens directly from hand when full)
      container.querySelectorAll('.player-slot').forEach(slotEl => {
        slotEl.addEventListener('click', () => {
          if (this.phase !== 'player' || this.actionBusy || this.selectedHandIdx < 0) return;
          const slotIdx = Number(slotEl.dataset.slot);
          if (!this.playerSlots[slotIdx] || this.playerSlots[slotIdx].hp <= 0) {
            this._playHandCardToSlot(this.selectedHandIdx, slotIdx);
          }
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

    async startNewEncounter() {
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
      this.turnOrderMap = {};
      this.activeTurnKey = null;

      const banner = this.container.querySelector('#battleResultBanner');
      if (banner) banner.hidden = true;
      const logBody = this.container.querySelector('#battleLogBody');
      if (logBody) logBody.innerHTML = '';

      this._log(`═══ ${meta.title} (Wave 1/${waves.length}) ═══`, 'heading');
      this._renderBoardAndHand();

      // Wave arrival banner + staggered enemy drop-in
      this._showPhaseBanner(`WAVE 1 / ${waves.length}`, meta.title, 'wave', 680, sid);
      await this._animateWaveEntry(sid);
      if (sid !== this.sessionId) return;

      // Enemy deploy START abilities (with visual rings / beams)
      for (let i = 0; i < 3; i++) {
        const e = this.enemySlots[i];
        if (!e) continue;
        const ev = CE.triggerDeployAbility(e, this.playerSlots, 'enemy');
        if (ev) {
          this._log(`  ${e.name}: ${ev.summary}`, 'trait');
          await this._animateDeployAbility(ev, 'enemy', i, sid);
          if (sid !== this.sessionId) return;
        }
      }

      this._beginPlayerTurn(sid);
    }

    async _animateWaveEntry(sid) {
      let idx = 0;
      for (let i = 0; i < 3; i++) {
        if (!this.enemySlots[i]) continue;
        const el = this._getSlotCardEl('enemy', i);
        if (el) {
          el.style.animationDelay = `${idx * 65}ms`;
          this._pulseEl(el, 'anim-card-enter-enemy', 440 + idx * 70);
          this._spawnRingVfx(el, '#8A8370', 56);
          idx++;
        }
      }
      await this._sleep(Math.max(180, 320 + idx * 55), sid);
    }

    async _animateDeployAbility(ev, side, slotIdx, sid) {
      const el = this._getSlotCardEl(side, slotIdx);
      if (!el) return;
      CR.updateBattleCardHUD(el, ev.actor);
      if (ev.abilityId === 'titan_shell') {
        this._spawnRingVfx(el, '#2B5B9E', 66);
        this._pulseEl(el, 'anim-shield-up', 420);
        this._spawnFloatNumber(el, ev.toast, 'shield');
        SFX.playClick();
      } else if (ev.abilityId === 'divine_aegis') {
        this._spawnRingVfx(el, '#D9AE42', 70);
        this._pulseEl(el, 'anim-stat-buff', 440);
        this._spawnFloatNumber(el, ev.toast, 'heal');
        SFX.playRarityChime(3);
      } else if (ev.abilityId === 'mirror_mask') {
        const foeSide = side === 'player' ? 'enemy' : 'player';
        if (ev.succeeded && ev.copiedFromSlotIdx >= 0) {
          const srcEl = this._getSlotCardEl(foeSide, ev.copiedFromSlotIdx);
          if (srcEl) {
            await this._launchProjectile(srcEl, el, { color: '#7A4FA3', coreColor: '#F3E5FF', radius: 7, durationMs: 280 }, sid);
            if (sid !== this.sessionId) return;
          }
          this._spawnRingVfx(el, '#7A4FA3', 64);
          this._pulseEl(el, 'anim-stat-buff', 420);
          SFX.playRarityChime(2);
        }
      }
      CR.triggerAbilityHighlight(el, { name: ev.abilityName, toast: ev.toast, tone: ev.tone, succeeded: ev.succeeded });
      await this._sleep(260, sid);
    }

    _drawCards(n) {
      let drawn = 0;
      let reshuffled = false;
      for (let i = 0; i < n; i++) {
        if (this.hand.length >= 6) break;
        if (this.drawPile.length === 0) {
          if (this.discardPile.length === 0) break;
          this.drawPile = CE.shuffleWithDice(this.discardPile);
          this.discardPile = [];
          reshuffled = true;
          this._log('Shuffled discard pile back into draw deck (dice).', 'info');
        }
        const c = this.drawPile.pop();
        if (c) { this.hand.push(c); drawn++; }
      }
      return { drawn, reshuffled };
    }

    async _animateReshuffle(sid) {
      const discEl = this.container.querySelector('#discardPileBadge');
      const drawEl = this.container.querySelector('#drawPileBadge');
      if (!discEl || !drawEl) return;
      this._spawnFloatNumber(drawEl, 'SHUFFLED', 'shield');
      const jobs = [];
      for (let i = 0; i < 3; i++) {
        jobs.push((async () => {
          if (i > 0 && !(await this._sleep(i * 65, sid))) return;
          const backHtml = `<div class="flying-card-back-inner">印</div>`;
          await this._animateElementFlight(discEl, drawEl, backHtml, { durationMs: 280, arcY: -46, endScale: 0.72, spinDeg: (i - 1) * 14 }, sid);
        })());
      }
      await Promise.all(jobs);
      this._pulseEl(drawEl, 'anim-pile-shake', 320);
      SFX.playDiceRoll();
    }

    async _animateCardDraw(startHandIdx, count, sid) {
      if (count <= 0) return;
      const drawEl = this.container.querySelector('#drawPileBadge');
      const fan = this.container.querySelector('#handFan');
      if (!drawEl || !fan) return;
      const handEls = Array.from(fan.querySelectorAll('.variant-hand'));
      for (let k = 0; k < count; k++) {
        const el = handEls[startHandIdx + k];
        if (!el) continue;
        el.style.opacity = '0';
      }
      for (let k = 0; k < count; k++) {
        const el = handEls[startHandIdx + k];
        if (!el) continue;
        this._pulseEl(drawEl, 'anim-pile-pulse', 220);
        const backHtml = `<div class="flying-card-back-inner">印</div>`;
        await this._animateElementFlight(drawEl, el, backHtml, { durationMs: 185, arcY: -36, endScale: 1.0, spinDeg: -6 + k * 3, flipIn: true }, sid);
        if (sid !== this.sessionId) return;
        el.style.opacity = '';
        this._pulseEl(el, 'anim-hand-draw-in', 260);
        SFX.playCardFlip();
        if (k < count - 1) await this._sleep(55, sid);
      }
    }

    async _beginPlayerTurn(sid) {
      if (sid !== this.sessionId) return;
      this.phase = 'player';
      this.actionBusy = false;
      this.cardsPlayedTurn = 0;
      this.surgeFiredTurn = false;
      this.affinitiesPlayedTurn = {};
      this.selectedHandIdx = -1;
      this.turnOrderMap = {};
      this.activeTurnKey = null;

      // Clear temp ATK buffs from previous turn
      this.playerSlots.forEach(u => u && u.clearTempBuffs());
      this.enemySlots.forEach(u => u && u.clearTempBuffs());

      // Brief TURN banner
      this._showPhaseBanner(`TURN ${this.roundNum}`, 'Draw & Play Your Combo', 'turn', 620, sid);

      // Fate Energy Die (1d6: 5–6 gives +1 Bonus Energy)
      const fate = CE.rollFateEnergyDie();
      this.fateDie = fate.die;
      this.maxEnergy = fate.total;
      this.energy = fate.total;

      const prevHandLen = this.hand.length;
      const drawCount = this.roundNum === 1 ? 4 : Math.max(2, 4 - this.hand.length);
      const drawRes = this._drawCards(Math.max(1, drawCount));

      this._renderBoardAndHand();
      if (drawRes.reshuffled) {
        await this._animateReshuffle(sid);
        if (sid !== this.sessionId) return;
      }

      await this._showDice({
        mode: '1d6', d1: fate.die,
        formula: 'FATE d6', totalText: `⚡${fate.total}`,
        tone: fate.bonus > 0 ? 'crit' : 'init', sid,
      });
      if (sid !== this.sessionId) return;

      // Pulse Energy Orb + floating +⚡ delta
      const eOrb = this.container.querySelector('#energyOrb');
      if (eOrb) {
        this._pulseEl(eOrb, 'anim-energy-gain', 420);
        this._spawnOrbFloat(fate.bonus > 0 ? `★ +⚡${fate.total}!` : `+⚡${fate.total}`, fate.bonus > 0 ? 'crit' : 'gain');
        if (fate.bonus > 0) this._spawnVfxBurst(eOrb, '#D9AE42', 14);
      }

      // Staggered card-back flight into hand
      await this._animateCardDraw(prevHandLen, drawRes.drawn, sid);
      if (sid !== this.sessionId) return;

      this._setCallout(
        `TURN ${this.roundNum}`,
        fate.bonus > 0 ? `Lucky Fate d6=${fate.die}! ⚡4 Energy` : `Fate d6=${fate.die} → ⚡3 Energy`,
        'Tap a card in hand to deploy — or Combo Cast when board is full!',
        fate.bonus > 0 ? 'crit' : ''
      );
      this._log(`— Turn ${this.roundNum}: Fate d6=${fate.die} → ${this.energy} Energy, Hand=${this.hand.length} —`, 'info');

      if (this.autoPlay) this._runAutoPlayerTurn();
    }

    async _runAutoPlayerTurn() {
      const sid = this.sessionId;
      await this._sleep(360, sid);
      while (sid === this.sessionId && this.phase === 'player' && this.autoPlay) {
        if (this.actionBusy) { await this._sleep(80, sid); continue; }
        let playedAny = false;
        for (let i = 0; i < this.hand.length; i++) {
          const card = this.hand[i];
          const cost = CE.getEffectiveCost(card, this.playerSlots);
          if (cost <= this.energy) {
            const emptyIdx = this.playerSlots.findIndex(u => !u || u.hp <= 0);
            await this._playHandCardToSlot(i, emptyIdx);
            playedAny = true;
            await this._sleep(240, sid);
            break;
          }
        }
        if (!playedAny) break;
      }
      if (sid === this.sessionId && this.phase === 'player' && this.autoPlay) {
        await this._sleep(220, sid);
        this.resolveClashPhase();
      }
    }

    async _playHandCardToSlot(handIdx, slotIdx = -1) {
      if (this.phase !== 'player' || this.actionBusy) return;
      const card = this.hand[handIdx];
      if (!card) return;
      const cost = CE.getEffectiveCost(card, this.playerSlots);
      if (cost > this.energy) {
        const eOrb = this.container.querySelector('#energyOrb');
        if (eOrb) this._pulseEl(eOrb, 'anim-pile-shake', 320);
        this._spawnOrbFloat(`Need ⚡${cost}`, 'spend');
        this._setCallout('LOW ENERGY', `Need ⚡${cost} Energy`, 'Click Clash! ⚔ to attack with your current board!', 'fumble');
        return;
      }

      const sid = this.sessionId;
      this.actionBusy = true;
      const clashBtnPre = this.container.querySelector('#clashBtn');
      if (clashBtnPre) clashBtnPre.disabled = true;

      try {
        const emptyIdx = this.playerSlots.findIndex(u => !u || u.hp <= 0);
        const deployIdx = (slotIdx >= 0 && (!this.playerSlots[slotIdx] || this.playerSlots[slotIdx].hp <= 0)) ? slotIdx : emptyIdx;
        const isSupportCast = deployIdx < 0;

        // Capture pre-render elements for zero-distortion flying card choreography
        const fan = this.container.querySelector('#handFan');
        const handEl = fan ? fan.querySelectorAll('.variant-hand')[handIdx] : null;
        const centerStageEl = this.container.querySelector('#calloutPill') || this.container.querySelector('#playmat');
        const targetSlotEl = isSupportCast ? centerStageEl : this.container.querySelector(`#playerSlot${deployIdx}`);
        const discEl = this.container.querySelector('#discardPileBadge');
        const affColor = (CD.AFFINITIES[card.affinity] || {}).color || '#D9AE42';
        const ghostHtml = handEl ? handEl.outerHTML : `<div class="flying-card-back-inner">印</div>`;

        // Pulse Energy spend before flight
        const eOrb = this.container.querySelector('#energyOrb');
        if (eOrb) {
          this._pulseEl(eOrb, 'anim-energy-spend', 320);
          this._spawnOrbFloat(`−⚡${cost}`, 'spend');
        }

        // Fly card clone cleanly (3D drop-in pitch for Deploy, elevated showcase arc for Combo Cast)
        if (handEl && targetSlotEl) {
          handEl.style.opacity = '0.16';
          await this._animateElementFlight(handEl, targetSlotEl, ghostHtml, {
            durationMs: isSupportCast ? 240 : 255,
            arcY: isSupportCast ? -48 : -38,
            endScale: isSupportCast ? 1.16 : 1.04,
            pitchX: isSupportCast ? -10 : -16,
            spinDeg: isSupportCast ? -4 : 0,
          }, sid);
          if (sid !== this.sessionId) return;
        }

        this.energy -= cost;
        this.hand.splice(handIdx, 1);
        this.discardPile.push(card);
        this.selectedHandIdx = -1;
        this.cardsPlayedTurn++;

        const flair = (this.app.state.flair && this.app.state.flair[card.id]) || 0;
        const incomingEnt = CD.cardToEntity(card, flair);
        let depEv = null;
        const prevHandLen = this.hand.length;

        if (!isSupportCast) {
          this.playerSlots[deployIdx] = incomingEnt;
          depEv = CE.triggerDeployAbility(incomingEnt, this.enemySlots, 'player');
          if (depEv) this._log(`  ✦ ${incomingEnt.name}'s ${depEv.abilityName}: ${depEv.summary}`, 'trait');
        } else {
          this._log(`✦ COMBO CAST ${card.name} (${(CE.ON_PLAY_EFFECTS[card.affinity] || {}).name})!`, 'win');
        }

        // On-Play Affinity Combo Effect (Deploy OR Combo Cast)
        let arcaneReshuffled = false;
        const comboEv = CE.applyOnPlayEffect({
          actor: incomingEnt,
          effectAffinity: card.affinity,
          actorSlotIdx: isSupportCast ? 1 : deployIdx,
          isSupportCast,
          friendlySlots: this.playerSlots,
          enemySlots: this.enemySlots,
          drawFn: (k) => {
            const r = this._drawCards(k);
            arcaneReshuffled = arcaneReshuffled || r.reshuffled;
            return r.drawn;
          },
        });

        // Track Affinity Resonance (2+ cards of same affinity in 1 turn)
        this.affinitiesPlayedTurn[card.affinity] = (this.affinitiesPlayedTurn[card.affinity] || 0) + 1;
        let resTriggered = false;
        const resSlots = [];
        if (this.affinitiesPlayedTurn[card.affinity] === 2) {
          resTriggered = true;
          this.playerSlots.forEach((u, idx) => {
            if (u && u.hp > 0 && u.affinity === card.affinity) {
              u.tempAtkBuff += 6;
              u.addShield(12);
              resSlots.push(idx);
            }
          });
          this._log(`★ ${card.affinity.toUpperCase()} RESONANCE! +6 ATK & +12 Shield to matching allies!`, 'win');
        }

        // Track Combo Surge (3+ cards in 1 turn)
        let surgeTriggered = false;
        const surgeSlots = [];
        if (this.cardsPlayedTurn >= 3 && !this.surgeFiredTurn) {
          this.surgeFiredTurn = true;
          surgeTriggered = true;
          this.energy += 1;
          this.playerSlots.forEach((u, idx) => {
            if (u && u.hp > 0) {
              u.tempAtkBuff += Math.max(4, Math.round(u.atk * 0.20));
              surgeSlots.push(idx);
            }
          });
          this._log(`★ COMBO SURGE (3+ cards)! +1 Energy & +20% ATK to board!`, 'win');
        }

        SFX.playRarityChime(surgeTriggered ? 5 : isSupportCast || resTriggered ? 4 : card.rarityTier >= 4 ? 3 : 2);
        this._renderBoardAndHand();

        // Source element for spell projectiles & shockwaves
        const originEl = isSupportCast ? (this.container.querySelector('#calloutPill') || this._getSlotCardEl('player', 1)) : this._getSlotCardEl('player', deployIdx);

        // 1. Deploy Landing Animation OR Combo Cast Flare + Discard Flight
        if (!isSupportCast && originEl) {
          this._pulseEl(originEl, 'anim-card-deploy', 360);
          this._spawnRingVfx(originEl, affColor, 62);
          this._spawnVfxBurst(originEl, affColor, 14);
          CR.triggerAbilityHighlight(originEl, {
            name: surgeTriggered ? 'COMBO SURGE!' : comboEv.name,
            toast: surgeTriggered ? '+1⚡ & +20% ATK!' : comboEv.detail,
            tone: surgeTriggered ? 'gold' : comboEv.tone,
            succeeded: true,
          });
        } else if (isSupportCast && originEl) {
          this._spawnRingVfx(originEl, affColor, 82);
          this._spawnVfxBurst(originEl, affColor, 18);
          this._showPhaseBanner(`${comboEv.name.toUpperCase()}!`, `${card.name} · ${comboEv.detail}`, 'surge', 520, sid);
        }

        // 2. Player START Deploy Ability Animation (Titan Shell / Divine Aegis / Mirror Mask beam)
        if (depEv && !isSupportCast) {
          await this._animateDeployAbility(depEv, 'player', deployIdx, sid);
          if (sid !== this.sessionId) return;
        }

        // 3. On-Play Affinity Combo Effect Animation (all 7 affinities!)
        if (comboEv.affinity === 'martial') {
          if (originEl) this._spawnRingVfx(originEl, '#C43E2F', 88);
          comboEv.allySlotsHit.forEach(h => {
            const aEl = this._getSlotCardEl('player', h.slotIdx);
            if (!aEl) return;
            this._pulseEl(aEl, 'anim-stat-buff', 400);
            this._spawnVfxBurst(aEl, '#D9AE42', 8);
            this._spawnFloatNumber(aEl, `+${h.amount} ATK`, 'heal');
          });
        } else if (comboEv.affinity === 'arcane') {
          if (originEl) this._spawnRingVfx(originEl, '#2B5B9E', 66);
          if (arcaneReshuffled) {
            await this._animateReshuffle(sid);
            if (sid !== this.sessionId) return;
          }
          if (comboEv.drawnCount > 0) {
            if (originEl) this._spawnFloatNumber(originEl, `+${comboEv.drawnCount} DRAW`, 'shield');
            await this._animateCardDraw(prevHandLen, comboEv.drawnCount, sid);
            if (sid !== this.sessionId) return;
          }
        } else if (comboEv.affinity === 'venom' && comboEv.poisonedFoe && comboEv.enemyTargetIdx >= 0) {
          const foeEl = this._getSlotCardEl('enemy', comboEv.enemyTargetIdx);
          if (originEl && foeEl) {
            await this._launchProjectile(originEl, foeEl, { color: '#2E7A56', coreColor: '#BDF0CE', radius: 7, durationMs: 250 }, sid);
            if (sid !== this.sessionId) return;
            this._spawnVfxBurst(foeEl, '#2E7A56', 16);
            this._spawnRingVfx(foeEl, '#2E7A56', 54);
            this._pulseEl(foeEl, 'anim-poison-tick', 360);
            this._spawnFloatNumber(foeEl, '☠ POISON', 'poison');
            SFX.playPoison();
          }
        } else if (comboEv.affinity === 'radiant') {
          const shHit = comboEv.allySlotsHit.find(h => h.kind === 'shield');
          const healHit = comboEv.allySlotsHit.find(h => h.kind === 'heal');
          const tgtEl = shHit ? this._getSlotCardEl('player', shHit.slotIdx) : originEl;
          if (originEl && tgtEl && originEl !== tgtEl) {
            await this._launchProjectile(originEl, tgtEl, { color: '#D9AE42', coreColor: '#FFF8DC', radius: 7, durationMs: 230 }, sid);
            if (sid !== this.sessionId) return;
          }
          if (tgtEl) {
            this._spawnRingVfx(tgtEl, '#2B5B9E', 66);
            this._pulseEl(tgtEl, 'anim-shield-up', 420);
            this._spawnFloatNumber(tgtEl, `+${shHit ? shHit.amount : 18} ⛨`, 'shield');
            if (healHit) setTimeout(() => this._spawnFloatNumber(tgtEl, `+${healHit.amount} HP`, 'heal'), Math.max(70, 140 / this.speedMult));
            SFX.playHeal();
          }
        } else if (comboEv.affinity === 'infernal') {
          comboEv.allySlotsHit.forEach(h => {
            const aEl = this._getSlotCardEl('player', h.slotIdx);
            if (aEl) {
              this._pulseEl(aEl, 'anim-stat-buff', 360);
              this._spawnFloatNumber(aEl, `+${h.amount} ATK`, 'crit');
            }
          });
          if (comboEv.instantHit) {
            const foeEl = this._getSlotCardEl('enemy', comboEv.instantHit.targetSlotIdx);
            if (originEl && foeEl) {
              await this._launchProjectile(originEl, foeEl, { color: '#C43E2F', coreColor: '#FFD670', radius: 9, durationMs: 250 }, sid);
              if (sid !== this.sessionId) return;
              this._spawnSlashVfx(...this._elCenterInMat(foeEl), 0, true, '#C43E2F');
              this._spawnVfxBurst(foeEl, '#C43E2F', 18);
              this._pulseEl(foeEl, 'anim-hit-shake', 280);
              this._spawnFloatNumber(foeEl, `−${comboEv.instantHit.dmg} 🔥`, 'crit');
              SFX.playHit(true, false);
            }
          }
        } else if (comboEv.affinity === 'colossal') {
          comboEv.allySlotsHit.forEach(h => {
            const aEl = this._getSlotCardEl('player', h.slotIdx);
            if (!aEl) return;
            this._spawnRingVfx(aEl, '#2B5B9E', h.slotIdx === deployIdx ? 68 : 54);
            this._pulseEl(aEl, 'anim-shield-up', 400);
            this._spawnFloatNumber(aEl, `+${h.amount} ⛨`, 'shield');
          });
        } else if (comboEv.affinity === 'draconic' && comboEv.instantHit) {
          const foeEl = this._getSlotCardEl('enemy', comboEv.instantHit.targetSlotIdx);
          if (isSupportCast && centerStageEl && foeEl) {
            await this._animateElementFlight(centerStageEl, foeEl, ghostHtml, { durationMs: 230, arcY: -24, endScale: 1.05, spinDeg: 8 }, sid);
            if (sid !== this.sessionId) return;
            this._spawnSlashVfx(...this._elCenterInMat(foeEl), 0.4, false, '#2E7A56');
            this._spawnVfxBurst(foeEl, '#2E7A56', 18);
            this._pulseEl(foeEl, 'anim-hit-shake', 280);
            SFX.playHit(false, false);
            this._spawnFloatNumber(foeEl, `−${comboEv.instantHit.dmg}`, 'crit');
          } else if (originEl && foeEl) {
            await this._animateProceduralAttack(originEl, foeEl, { isMagic: false, isCrit: false, color: '#2E7A56', moveName: 'Sky Dive' }, sid);
            if (sid !== this.sessionId) return;
            this._spawnFloatNumber(foeEl, `−${comboEv.instantHit.dmg}`, 'crit');
          }
        }

        // Flip Combo Cast card face-down onto Discard Pile
        if (isSupportCast && centerStageEl && discEl) {
          this._animateElementFlight(centerStageEl, discEl, `<div class="flying-card-back-inner">印</div>`, {
            durationMs: 240, arcY: -20, endScale: 0.56, spinDeg: 22, flipIn: true,
          }, sid).then(() => {
            if (sid === this.sessionId && discEl) this._pulseEl(discEl, 'anim-pile-pulse', 220);
          });
        } else if (discEl) {
          this._pulseEl(discEl, 'anim-pile-pulse', 200);
        }

        // Check if On-Play Ember Burst or Sky Dive KO'd a foe (animate KO before removing!)
        if (comboEv.instantHit) {
          const fIdx = comboEv.instantHit.targetSlotIdx;
          if (this.enemySlots[fIdx] && this.enemySlots[fIdx].hp <= 0) {
            const deadEl = this._getSlotCardEl('enemy', fIdx);
            await this._animateCardKO(deadEl, 'enemy', fIdx, sid);
            if (sid !== this.sessionId) return;
          }
          this._cleanupDeadSlots();
          this._renderBoardAndHand();
        }

        // 4. Affinity Resonance Tether Arcs!
        if (resTriggered && resSlots.length > 0) {
          for (let i = 0; i < resSlots.length; i++) {
            const aEl = this._getSlotCardEl('player', resSlots[i]);
            if (aEl) {
              this._pulseEl(aEl, 'anim-stat-buff', 420);
              this._spawnFloatNumber(aEl, 'RESONANCE!', 'crit');
            }
            if (i + 1 < resSlots.length) {
              const bEl = this._getSlotCardEl('player', resSlots[i + 1]);
              if (aEl && bEl) this._spawnTetherVfx(aEl, bEl, affColor);
            }
          }
          const chip = this.container.querySelector('#comboChip');
          if (chip) this._pulseEl(chip, 'anim-chip-pop', 380);
        }

        // 5. Combo Surge Banner + Playmat Golden Flash + Energy Refund!
        if (surgeTriggered) {
          const mat = this.container.querySelector('#playmat');
          if (mat) this._pulseEl(mat, 'anim-playmat-surge', 620);
          this._showPhaseBanner('COMBO SURGE!', '+1 Energy & +20% Board ATK', 'surge', 720, sid);
          const orbEl = this.container.querySelector('#energyOrb');
          if (orbEl) {
            this._pulseEl(orbEl, 'anim-energy-gain', 460);
            this._spawnOrbFloat('+1⚡ SURGE!', 'crit');
          }
          surgeSlots.forEach(idx => {
            const aEl = this._getSlotCardEl('player', idx);
            if (aEl) {
              this._spawnRingVfx(aEl, '#D9AE42', 64);
              this._pulseEl(aEl, 'anim-stat-buff', 420);
            }
          });
          const chip = this.container.querySelector('#comboChip');
          if (chip) this._pulseEl(chip, 'anim-chip-pop', 420);
        }

        this._setCallout(
          surgeTriggered ? 'COMBO SURGE!' : isSupportCast ? 'COMBO CAST!' : comboEv.name,
          `${card.name}${isSupportCast ? '' : ` → S${deployIdx + 1}`}: ${comboEv.detail}${resTriggered ? ' · +RESONANCE!' : ''}`,
          surgeTriggered ? 'All allies +20% ATK & +1 Energy! Play again or Clash!' : resTriggered ? 'Same Affinity Resonance: +6 ATK & +12 Shield!' : 'Play another card or hit Clash! ⚔ to attack.',
          surgeTriggered || resTriggered ? 'crit' : 'ability'
        );

        await this._checkWaveClear(sid);
      } finally {
        this.actionBusy = false;
        const cb = this.container && this.container.querySelector('#clashBtn');
        if (cb) cb.disabled = (this.phase !== 'player');
      }
    }

    _cleanupDeadSlots() {
      for (let i = 0; i < 3; i++) {
        if (this.enemySlots[i] && this.enemySlots[i].hp <= 0) this.enemySlots[i] = null;
        if (this.playerSlots[i] && this.playerSlots[i].hp <= 0) {
          this.playerKOs++;
          this.playerSlots[i] = null;
          const waveSub = this.container.querySelector('#stageWaveSub');
          if (waveSub) this._pulseEl(waveSub, 'anim-chip-pop', 420);
        }
      }
    }

    async _checkWaveClear(sid) {
      const aliveEnemies = this.enemySlots.filter(u => u && u.hp > 0).length;
      if (aliveEnemies > 0) return false;

      if (this.waveIdx < this.waves.length - 1) {
        this.waveIdx++;
        this.enemySlots = this.waves[this.waveIdx].map(e => (e ? e.clone() : null));
        this._log(`═══ WAVE ${this.waveIdx + 1}/${this.waves.length} INCOMING! ═══`, 'heading');
        this._setCallout(`WAVE ${this.waveIdx + 1}`, 'Reinforcements Arrive!', 'Your board & hand carry forward — play your combo!', 'init');
        this._renderBoardAndHand();
        this._showPhaseBanner(`WAVE ${this.waveIdx + 1} / ${this.waves.length}`, 'Reinforcements Arrive!', 'wave', 720, sid);
        await this._animateWaveEntry(sid);
        if (sid !== this.sessionId) return true;
        for (let i = 0; i < 3; i++) {
          const e = this.enemySlots[i];
          if (!e) continue;
          const ev = CE.triggerDeployAbility(e, this.playerSlots, 'enemy');
          if (ev) {
            this._log(`  ${e.name}: ${ev.summary}`, 'trait');
            await this._animateDeployAbility(ev, 'enemy', i, sid);
            if (sid !== this.sessionId) return true;
          }
        }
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

      const attachOrderBadge = (slotEl, side, i) => {
        const key = `${side}:${i}`;
        const ord = this.turnOrderMap[key];
        if (!ord) return;
        const b = document.createElement('span');
        b.className = `turn-order-badge ${this.activeTurnKey === key ? 'is-acting' : ''}`;
        b.textContent = `#${ord}`;
        slotEl.appendChild(b);
      };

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
          attachOrderBadge(slot, 'enemy', i);
        } else {
          slot.innerHTML = `<div class="empty-board-slot is-enemy"><span>S${i + 1}</span></div>`;
        }
      }

      // Player 3-Slot Row
      for (let i = 0; i < 3; i++) {
        const slot = this.container.querySelector(`#playerSlot${i}`);
        if (!slot) continue;
        slot.innerHTML = '';
        slot.classList.remove('is-drop-ready');
        const ent = this.playerSlots[i];
        if (ent && ent.hp > 0) {
          const cEl = CR.createEntityCardElement(ent, 'slot');
          CR.updateBattleCardHUD(cEl, ent);
          slot.appendChild(cEl);
          attachOrderBadge(slot, 'player', i);
        } else {
          slot.innerHTML = `<div class="empty-board-slot"><span>S${i + 1}</span></div>`;
        }
      }

      // Draw & Discard Counters + Physical Stack Depth + Fanned Hand
      const depthOf = (n) => n <= 0 ? '0' : n <= 2 ? '1' : n <= 5 ? '2' : '3';
      const dc = this.container.querySelector('#drawCount');
      if (dc) dc.textContent = String(this.drawPile.length);
      const dBadge = this.container.querySelector('#drawPileBadge');
      if (dBadge) dBadge.dataset.depth = depthOf(this.drawPile.length);
      const disc = this.container.querySelector('#discardCount');
      if (disc) disc.textContent = String(this.discardPile.length);
      const discBadge = this.container.querySelector('#discardPileBadge');
      if (discBadge) discBadge.dataset.depth = depthOf(this.discardPile.length);

      const boardFull = this.playerSlots.every(u => u && u.hp > 0);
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
            selected: false,
            tilt: false,
            onClick: () => {
              if (this.phase !== 'player' || this.actionBusy || !playable) return;
              const emptyIdx = this.playerSlots.findIndex(u => !u || u.hp <= 0);
              this._playHandCardToSlot(idx, emptyIdx);
            },
          });
          if (boardFull && playable) {
            cardEl.title = `Combo Cast: ${(CE.ON_PLAY_EFFECTS[card.affinity] || {}).desc || ''}`;
            cardEl.classList.add('is-combo-cast-ready');
          }
          const angle = (idx - mid) * 3.2;
          const lift = Math.abs(idx - mid) * 3;
          cardEl.style.transform = `rotate(${angle.toFixed(1)}deg) translateY(${lift}px)`;
          fan.appendChild(cardEl);
        });
      }

      const clashBtn = this.container.querySelector('#clashBtn');
      if (clashBtn) {
        clashBtn.disabled = this.phase !== 'player' || this.actionBusy;
        clashBtn.textContent = this.phase === 'clash' ? 'Clashing…' : 'Clash! ⚔';
      }
    }

    _getSlotCardEl(side, idx) {
      return this.container.querySelector(`#${side}Slot${idx} .tcg-card-wrap`);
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
      const orb = this.container.querySelector('#energyOrb');
      if (!orb) return;
      const chip = document.createElement('span');
      chip.className = `orb-float-callout is-${tone}`;
      chip.textContent = text;
      orb.appendChild(chip);
      setTimeout(() => chip.remove(), Math.max(280, 780 / this.speedMult));
    }

    _showPhaseBanner(title, sub = '', tone = 'turn', durationMs = 660, sid = this.sessionId) {
      const mat = this.container.querySelector('#playmat');
      if (!mat) return;
      mat.querySelectorAll('.playmat-phase-banner').forEach(b => b.remove());
      const banner = document.createElement('div');
      banner.className = `playmat-phase-banner tone-${tone}`;
      banner.innerHTML = `<strong>${title}</strong>${sub ? `<span>${sub}</span>` : ''}`;
      mat.appendChild(banner);
      const dur = Math.max(240, durationMs / this.speedMult);
      setTimeout(() => {
        if (sid === this.sessionId) banner.classList.add('is-out');
        setTimeout(() => banner.remove(), 220);
      }, dur);
    }

    async _animateElementFlight(fromEl, toEl, contentHtml, { durationMs = 240, arcY = -36, endScale = 1, spinDeg = 0, pitchX = 0, flipIn = false } = {}, sid = this.sessionId) {
      const mat = this.container.querySelector('#playmat');
      if (!mat || !fromEl || !toEl) return sid === this.sessionId;
      const matR = mat.getBoundingClientRect();
      const fR = fromEl.getBoundingClientRect();
      const tR = toEl.getBoundingClientRect();

      const isBack = contentHtml.includes('flying-card-back-inner');
      let w, h;
      if (isBack) {
        const isMob = typeof window !== 'undefined' && window.innerWidth <= 640;
        w = isMob ? 42 : 54;
        h = isMob ? 59 : 76;
      } else {
        // Measure unrotated card box so cloned art never stretches or squeezes
        w = fromEl.offsetWidth || fR.width;
        h = fromEl.offsetHeight || fR.height;
      }

      const ghost = document.createElement('div');
      ghost.className = isBack ? 'flying-card-back' : 'flying-card-ghost';
      ghost.style.width = `${Math.max(36, w)}px`;
      ghost.style.height = `${Math.max(48, h)}px`;
      ghost.style.left = `${fR.left - matR.left + (fR.width - w) / 2}px`;
      ghost.style.top = `${fR.top - matR.top + (fR.height - h) / 2}px`;
      ghost.innerHTML = contentHtml;
      mat.appendChild(ghost);

      const dx = (tR.left + tR.width / 2) - (fR.left + fR.width / 2);
      const dy = (tR.top + tR.height / 2) - (fR.top + fR.height / 2);
      const dur = Math.max(70, durationMs / this.speedMult);

      const startRotY = flipIn ? 180 : 0;
      const midRotY = flipIn ? 75 : 0;
      const endRotY = 0;

      const anim = ghost.animate([
        { transform: `perspective(800px) translate(0px, 0px) rotate(0deg) rotateX(${pitchX}deg) rotateY(${startRotY}deg) scale(1)`, opacity: 0.96 },
        { transform: `perspective(800px) translate(${dx * 0.5}px, ${dy * 0.5 + arcY}px) rotate(${spinDeg * 0.55}deg) rotateX(${pitchX * 0.4}deg) rotateY(${midRotY}deg) scale(${Math.max(0.85, (1 + endScale) / 2 + 0.06)})`, opacity: 1, offset: 0.52 },
        { transform: `perspective(800px) translate(${dx}px, ${dy}px) rotate(${spinDeg}deg) rotateX(0deg) rotateY(${endRotY}deg) scale(${endScale})`, opacity: 0.92 },
      ], { duration: dur, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' });

      // Hard timeout fallback so Web Animations can never deadlock
      await Promise.race([
        anim.finished.catch(() => {}),
        new Promise(r => setTimeout(r, Math.max(90, dur + 120))),
      ]);
      ghost.remove();
      return sid === this.sessionId;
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

    _spawnTetherVfx(elA, elB, color = '#D9AE42') {
      const mat = this.container.querySelector('#playmat');
      if (!mat || !elA || !elB) return;
      this._resizeCanvas();
      const [ax, ay] = this._elCenterInMat(elA);
      const [bx, by] = this._elCenterInMat(elB);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      this.vfxRings.push({ kind: 'tether', ax: ax * dpr, ay: ay * dpr, bx: bx * dpr, by: by * dpr, color, life: 1, dpr });
      if (!this.vfxRaf) this._tickVfx();
    }

    _launchProjectile(fromEl, toEl, { color = '#C43E2F', coreColor = '#FFF8DC', radius = 8, durationMs = 260 } = {}, sid = this.sessionId) {
      return new Promise((resolve) => {
        const mat = this.container.querySelector('#playmat');
        if (!mat || !fromEl || !toEl) { resolve(sid === this.sessionId); return; }
        this._resizeCanvas();
        const [ax, ay] = this._elCenterInMat(fromEl);
        const [bx, by] = this._elCenterInMat(toEl);
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const frames = Math.max(5, Math.round((durationMs / this.speedMult) / 16));
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve(sid === this.sessionId);
        };
        const timer = setTimeout(finish, Math.max(120, (durationMs / this.speedMult) + 180));
        this.vfxProjectiles.push({
          ax: ax * dpr, ay: ay * dpr,
          bx: bx * dpr, by: by * dpr,
          color, coreColor, radius: radius * dpr,
          t: 0, speed: 1 / frames, dpr,
          trail: [],
          onDone: finish,
        });
        if (!this.vfxRaf) this._tickVfx();
      });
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
        const x = (i / 38) * w + ((i % 3) - 1) * 14 * dpr;
        this.vfxParticles.push({
          petal: true,
          x,
          y: -12 * dpr - (i % 5) * 18 * dpr,
          vx: (((i * 37) % 11) - 5) * 0.45 * dpr,
          vy: (2.2 + ((i * 19) % 7) * 0.45) * dpr,
          r: (5 + (i % 3) * 1.8) * dpr,
          rot: i * 0.5,
          vrot: (i % 2 === 0 ? 0.14 : -0.14),
          color: palette[i % palette.length],
          life: 1.4,
        });
      }
      if (!this.vfxRaf) this._tickVfx();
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

    async _animateCardKO(cardEl, side, slotIdx, sid) {
      if (!cardEl) return;
      this._spawnFloatNumber(cardEl, '✕ KO!', 'crit');
      this._spawnVfxBurst(cardEl, side === 'enemy' ? '#1C1B18' : '#C43E2F', 18);
      this._spawnRingVfx(cardEl, side === 'enemy' ? '#D9AE42' : '#C43E2F', 70);
      const discEl = this.container.querySelector('#discardPileBadge');
      if (side === 'player' && discEl) {
        const cloneHtml = cardEl.outerHTML;
        cardEl.style.opacity = '0';
        await this._animateElementFlight(cardEl, discEl, cloneHtml, {
          durationMs: 320, arcY: -40, endScale: 0.48, spinDeg: 28, flipIn: true,
        }, sid);
        if (sid === this.sessionId) this._pulseEl(discEl, 'anim-pile-shake', 280);
      } else {
        cardEl.classList.add('anim-card-ko');
        await this._sleep(320, sid);
      }
    }

    // ---------- Procedural Card-to-Card Attack Animation (Anticipation + Rigid-Body Lunge / 3D Cast) ----------
    async _animateProceduralAttack(atkEl, defEl, { isMagic, isCrit, color, moveName }, sid) {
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

      // 1. Targeting Lock: curved dashed arrow, reticle, and move windup chip
      atkEl.classList.add('is-attacking-card');
      defEl.classList.add('is-targeted-card');
      const windupChip = moveName ? this._spawnMoveChip(atkEl, moveName, isMagic) : null;
      this.activeArrow = { ax, ay, bx, by, color, progress: 0 };
      if (!this.vfxRaf) this._tickVfx();
      if (!(await this._sleep(220, sid))) { if (windupChip) windupChip.remove(); return; }

      if (isMagic) {
        // 2a. Magic Cast: attacker levitates in 3D & fires glowing curved spell projectile!
        this._pulseEl(atkEl, 'anim-cast-lean', 320);
        this._spawnRingVfx(atkEl, color, 50);
        this.activeArrow = null;
        await this._launchProjectile(atkEl, defEl, { color, coreColor: isCrit ? '#FFF2B2' : '#FFFFFF', radius: isCrit ? 11 : 8, durationMs: 250 }, sid);
        if (sid !== this.sessionId) { if (windupChip) windupChip.remove(); return; }
      } else {
        // 2b. Physical Strike: anticipation pullback → rigid-body slam → 55ms hit-stop!
        const windMs = Math.max(55, 105 / this.speedMult);
        atkEl.style.transition = `transform ${windMs}ms cubic-bezier(.4,0,.2,1)`;
        atkEl.style.transform = `translate(${-ux * 14}px, ${-uy * 14}px) rotate(${(-tiltDeg * 0.45).toFixed(1)}deg) scale(1.06)`;
        if (!(await this._sleep(windMs, sid))) { if (windupChip) windupChip.remove(); return; }

        const lungeMs = Math.max(105, 200 / this.speedMult);
        atkEl.style.transition = `transform ${lungeMs}ms cubic-bezier(.22,1,.36,1)`;
        atkEl.style.transform = `translate(${dx * 0.80}px, ${dy * 0.80}px) rotate(${tiltDeg.toFixed(1)}deg) scale(1.10)`;
        if (!(await this._sleep(lungeMs, sid))) { if (windupChip) windupChip.remove(); return; }
        this.activeArrow = null;
        if (!(await this._sleep(Math.max(25, 55 / this.speedMult), sid))) { if (windupChip) windupChip.remove(); return; }
      }

      // 3. Collision Impact: recoil + ink slash / arcane detonation + crit shake
      const defMs = Math.max(100, 180 / this.speedMult);
      defEl.style.transition = `transform ${defMs}ms ease-out`;
      defEl.style.transform = `translate(${ux * (isCrit ? 22 : 16)}px, ${uy * (isCrit ? 22 : 16)}px) rotate(${isCrit ? 7 : 3}deg)`;

      this._spawnSlashVfx(bx, by, Math.atan2(dy, dx), isMagic, isCrit ? '#D9AE42' : color);
      this._spawnRingVfx(defEl, isCrit ? '#D9AE42' : color, isCrit ? 82 : 58);
      this._spawnVfxBurst(defEl, isCrit ? '#D9AE42' : color, isCrit ? 22 : 13);
      if (isCrit) this._pulseEl(mat, 'anim-mat-shake', 260);
      SFX.playHit(isMagic, isCrit);

      await this._sleep(Math.max(90, 160 / this.speedMult), sid);

      // 4. Elastic Return
      if (windupChip) windupChip.remove();
      atkEl.style.transition = `transform ${Math.max(150, 260 / this.speedMult)}ms cubic-bezier(.34,1.35,.64,1)`;
      atkEl.style.transform = '';
      defEl.style.transform = '';
      await this._sleep(Math.max(110, 200 / this.speedMult), sid);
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
      this._resizeCanvas();
      const [mx, my] = this._elCenterInMat(targetEl);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cx = mx * dpr;
      const cy = my * dpr;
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

      // 1. Curved targeting arrow + arrowhead + pulsing reticle
      if (this.activeArrow) {
        const a = this.activeArrow;
        a.progress = Math.min(1, a.progress + 0.14);
        const mx = (a.ax + a.bx) / 2 + (a.by - a.ay) * 0.12;
        const my = (a.ay + a.by) / 2 - (a.bx - a.ax) * 0.12;

        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.lineCap = 'round';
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

        const r = 24 + Math.sin(Date.now() * 0.02) * 4;
        ctx.strokeStyle = a.color || '#C43E2F';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(a.bx, a.by, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 2. Shockwave rings & Resonance tether arcs
      this.vfxRings = this.vfxRings.filter(r => r.life > 0.04);
      for (const r of this.vfxRings) {
        r.life -= r.kind === 'tether' ? 0.045 : 0.06;
        ctx.save();
        ctx.globalAlpha = Math.max(0, r.life);
        if (r.kind === 'tether') {
          const mx = (r.ax + r.bx) / 2;
          const my = (r.ay + r.by) / 2 - 26 * r.dpr;
          ctx.strokeStyle = '#FFF8DC';
          ctx.lineWidth = 6 * r.dpr * r.life;
          ctx.beginPath();
          ctx.moveTo(r.ax, r.ay);
          ctx.quadraticCurveTo(mx, my, r.bx, r.by);
          ctx.stroke();
          ctx.strokeStyle = r.color;
          ctx.lineWidth = 3.2 * r.dpr * r.life;
          ctx.beginPath();
          ctx.moveTo(r.ax, r.ay);
          ctx.quadraticCurveTo(mx, my, r.bx, r.by);
          ctx.stroke();
        } else {
          const curR = (1 - r.life) * r.maxR + 10 * r.dpr;
          ctx.strokeStyle = r.color;
          ctx.lineWidth = Math.max(1.5, r.width * r.life);
          ctx.beginPath();
          ctx.arc(r.x, r.y, curR, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 3. Curved Bezier energy projectiles with glowing comet tail
      const remainingProj = [];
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
          const pt = p.trail[k];
          const frac = (k + 1) / p.trail.length;
          ctx.globalAlpha = frac * 0.65;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, p.radius * frac * 0.9, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#1A1714';
        ctx.lineWidth = 1.6 * p.dpr;
        ctx.beginPath();
        ctx.arc(px, py, p.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = p.coreColor;
        ctx.beginPath();
        ctx.arc(px, py, p.radius * 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (p.t >= 1) {
          if (p.onDone) p.onDone();
        } else {
          remainingProj.push(p);
        }
      }
      this.vfxProjectiles = remainingProj;

      // 4. Directional woodblock ink slash / arcane ring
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

      // 5. Particles & Victory confetti petals
      this.vfxParticles = this.vfxParticles.filter(p => p.life > 0.02);
      for (const p of this.vfxParticles) {
        if (p.petal) {
          p.x += p.vx;
          p.y += p.vy;
          p.rot += p.vrot;
          p.life -= 0.015;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.globalAlpha = Math.min(1, Math.max(0, p.life));
          ctx.fillStyle = p.color;
          ctx.strokeStyle = '#1A1714';
          ctx.lineWidth = 1;
          ctx.fillRect(-p.r, -p.r * 0.55, p.r * 2, p.r * 1.1);
          ctx.strokeRect(-p.r, -p.r * 0.55, p.r * 2, p.r * 1.1);
          ctx.restore();
        } else {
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
      }
      ctx.globalAlpha = 1;

      if (this.activeArrow || this.vfxRings.length > 0 || this.vfxProjectiles.length > 0 || this.vfxSlashes.length > 0 || this.vfxParticles.length > 0) {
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
      if (this.actionBusy || this.phase !== 'player') return;
      const sid = this.sessionId;
      this.phase = 'clash';
      this.selectedHandIdx = -1;

      // Build turn order queue sorted by SPD + Initiative d6
      const queue = [];
      for (let i = 0; i < 3; i++) {
        if (this.playerSlots[i] && this.playerSlots[i].hp > 0) queue.push({ side: 'player', slotIdx: i, init: this.playerSlots[i].spd + CE.rollDie(6) });
        if (this.enemySlots[i] && this.enemySlots[i].hp > 0) queue.push({ side: 'enemy', slotIdx: i, init: this.enemySlots[i].spd + CE.rollDie(6) });
      }
      queue.sort((a, b) => b.init - a.init);

      // Assign visible #1..#6 initiative order badges
      this.turnOrderMap = {};
      queue.forEach((act, idx) => { this.turnOrderMap[`${act.side}:${act.slotIdx}`] = idx + 1; });
      this.activeTurnKey = null;
      this._renderBoardAndHand();
      this._showPhaseBanner('CLASH! ⚔', `${queue.length} Fighters Acting by SPD + d6`, 'clash', 580, sid);
      if (!(await this._sleep(320, sid))) return;

      for (const act of queue) {
        if (sid !== this.sessionId) return;
        const friendly = act.side === 'player' ? this.playerSlots : this.enemySlots;
        const foes = act.side === 'player' ? this.enemySlots : this.playerSlots;
        const foeSide = act.side === 'player' ? 'enemy' : 'player';
        const attacker = friendly[act.slotIdx];
        if (!attacker || attacker.hp <= 0) continue;

        this.activeTurnKey = `${act.side}:${act.slotIdx}`;
        this.container.querySelectorAll('.turn-order-badge').forEach(b => b.classList.remove('is-acting'));
        const curBadge = this.container.querySelector(`#${act.side}Slot${act.slotIdx} .turn-order-badge`);
        if (curBadge) curBadge.classList.add('is-acting');

        // Start-of-turn ticks (Poison / Mend)
        for (const ev of CE.triggerTurnStart(attacker, act.side)) {
          const aEl = this._getSlotCardEl(act.side, act.slotIdx);
          if (aEl) CR.updateBattleCardHUD(aEl, attacker);
          if (ev.kind === 'poison') {
            this._pulseEl(aEl, 'anim-poison-tick', 380);
            this._spawnVfxBurst(aEl, '#2E7A56', 12);
            this._spawnFloatNumber(aEl, `−${ev.amount} PSN`, 'poison');
            SFX.playPoison();
          } else {
            this._pulseEl(aEl, 'anim-heal-pulse', 420);
            this._spawnRingVfx(aEl, '#2E7A56', 58);
            this._spawnFloatNumber(aEl, `+${ev.amount}`, 'heal');
            if (aEl) CR.triggerAbilityHighlight(aEl, { name: ev.abilityName, toast: ev.toast, tone: 'heal' });
            SFX.playHeal();
          }
          if (!(await this._sleep(260, sid))) return;
        }
        if (attacker.hp <= 0) {
          const deadEl = this._getSlotCardEl(act.side, act.slotIdx);
          await this._animateCardKO(deadEl, act.side, act.slotIdx, sid);
          if (sid !== this.sessionId) return;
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

          if (res.evalRoll.isFumble && atkEl) {
            this._pulseEl(atkEl, 'anim-fumble', 340);
            this._spawnFloatNumber(atkEl, 'FUMBLE ×0.5', 'poison');
          }

          const color = (CD.AFFINITIES[attacker.affinity] || {}).color || '#C43E2F';
          await this._animateProceduralAttack(atkEl, defEl, { isMagic: res.move.isMagic, isCrit: res.evalRoll.isCrit, color, moveName: res.move.name }, sid);
          if (sid !== this.sessionId) return;

          // Impact outcome callouts & VFX
          if (res.weakMult > 1 && defEl) this._spawnFloatNumber(defEl, 'WEAK ×1.5!', 'crit');
          if (res.shieldAbsorbed > 0 && defEl) {
            this._spawnRingVfx(defEl, '#2B5B9E', 58);
            this._spawnFloatNumber(defEl, `⛨ −${res.shieldAbsorbed}`, 'shield');
          }
          this._spawnFloatNumber(defEl, `${res.evalRoll.isCrit ? '★ ' : ''}−${res.finalDamage}`, res.evalRoll.isCrit ? 'crit' : 'dmg');

          // Lifesteal / Eclipse Drain orb returns to attacker
          if (res.healAmt > 0 && atkEl && defEl) {
            this._launchProjectile(defEl, atkEl, { color: '#2E7A56', coreColor: '#D4F5DF', radius: 6, durationMs: 220 }, sid);
            this._pulseEl(atkEl, 'anim-heal-pulse', 360);
            this._spawnFloatNumber(atkEl, `+${res.healAmt} HP`, 'heal');
            SFX.playHeal();
          }

          // Counter Ward reflect bolt snaps back to attacker
          if (res.reflectedDamage > 0 && atkEl && defEl) {
            await this._launchProjectile(defEl, atkEl, { color: '#2B5B9E', coreColor: '#E6F0FF', radius: 7, durationMs: 210 }, sid);
            if (sid !== this.sessionId) return;
            this._pulseEl(atkEl, 'anim-hit-shake', 260);
            this._spawnVfxBurst(atkEl, '#2B5B9E', 10);
            this._spawnFloatNumber(atkEl, `REFLECT −${res.reflectedDamage}`, 'shield');
          }

          if (res.recoilDamage > 0 && atkEl) {
            this._pulseEl(atkEl, 'anim-poison-tick', 280);
            this._spawnFloatNumber(atkEl, `RECOIL −${res.recoilDamage}`, 'poison');
          }

          if (res.move.effect === 'guard' && attacker.hp > 0 && atkEl) {
            this._spawnRingVfx(atkEl, '#2B5B9E', 56);
            this._pulseEl(atkEl, 'anim-shield-up', 340);
            this._spawnFloatNumber(atkEl, 'GUARD −20%', 'shield');
          }

          if (res.poisonedByMove && defEl) {
            this._spawnVfxBurst(defEl, '#2E7A56', 12);
            this._pulseEl(defEl, 'anim-poison-tick', 340);
            this._spawnFloatNumber(defEl, '☠ POISON', 'poison');
            SFX.playPoison();
          }

          if (atkEl) CR.updateBattleCardHUD(atkEl, attacker);
          if (defEl) CR.updateBattleCardHUD(defEl, defender);

          for (const abEv of res.abilityEvents) {
            const evEl = abEv.side === act.side ? atkEl : defEl;
            if (evEl) {
              if (abEv.abilityId === 'battle_fury') {
                this._pulseEl(evEl, 'anim-stat-buff', 360);
                this._spawnRingVfx(evEl, '#C43E2F', 58);
              } else if (abEv.abilityId === 'iron_guard' || abEv.abilityId === 'counter_ward') {
                this._pulseEl(evEl, 'anim-shield-brace', 340);
                this._spawnRingVfx(evEl, '#2B5B9E', 58);
              } else if (abEv.abilityId === 'venom_fang') {
                this._pulseEl(defEl, 'anim-poison-tick', 340);
                this._spawnVfxBurst(defEl, '#2E7A56', 12);
              }
              CR.triggerAbilityHighlight(evEl, { name: abEv.abilityName, toast: abEv.toast, tone: abEv.tone, succeeded: abEv.succeeded });
            }
            this._log(`  ✦ ${abEv.actor.name}'s ${abEv.abilityName}: ${abEv.summary}`, 'trait');
            if (!(await this._sleep(240, sid))) return;
          }

          if (defender.hp <= 0 || attacker.hp <= 0) {
            const koJobs = [];
            if (defender.hp <= 0) {
              this._log(`✕ ${defender.name} defeated!`, foeSide === 'enemy' ? 'win' : 'damage');
              koJobs.push(this._animateCardKO(defEl, foeSide, targetIdx, sid));
            }
            if (attacker.hp <= 0) {
              this._log(`✕ ${attacker.name} fell!`, act.side === 'enemy' ? 'win' : 'damage');
              koJobs.push(this._animateCardKO(atkEl, act.side, act.slotIdx, sid));
            }
            await Promise.all(koJobs);
            if (sid !== this.sessionId) return;
            this._cleanupDeadSlots();
            this._renderBoardAndHand();
            if (this.playerKOs >= 3) { this._finishEncounter(false, sid); return; }
            break;
          }

          const bonusEv = CE.checkBonusTurn(attacker, act.side, bonusUsed);
          if (bonusEv && bonusEv.succeeded) {
            bonusUsed = true;
            strikesLeft++;
            if (atkEl) {
              this._spawnRingVfx(atkEl, '#D9AE42', 66);
              this._pulseEl(atkEl, 'anim-windstep', 380);
              CR.triggerAbilityHighlight(atkEl, { name: 'Windstep', toast: 'BONUS STRIKE!', tone: 'spd' });
            }
            this._log(`  ✦ ${attacker.name}'s Windstep (d6=${bonusEv.die}) grants a bonus strike!`, 'win');
            if (!(await this._sleep(260, sid))) return;
          }
        }

        if (await this._checkWaveClear(sid)) return;
      }

      this.turnOrderMap = {};
      this.activeTurnKey = null;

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
      this.actionBusy = false;
      this.activeArrow = null;
      this.turnOrderMap = {};
      this.activeTurnKey = null;
      this._renderBoardAndHand();

      if (playerVictory) {
        SFX.playVictory();
        this._spawnVictoryConfetti();
        for (let i = 0; i < 3; i++) {
          const el = this._getSlotCardEl('player', i);
          if (el) {
            el.style.animationDelay = `${i * 80}ms`;
            this._pulseEl(el, 'anim-victory-hop', 640 + i * 90);
          }
        }
      } else {
        SFX.playDefeat();
        const mat = this.container.querySelector('#playmat');
        if (mat) this._pulseEl(mat, 'anim-mat-shake', 420);
      }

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
        rewardLine = '3 KOs — Consolation: +25 Dust. Shield wounded allies or tune your 10-card deck!';
      } else {
        rewardLine = 'Classic Arena Victory!';
      }

      banner.hidden = false;
      banner.className = `battle-result-banner ${playerVictory ? 'is-win' : 'is-loss'} anim-banner-in`;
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
