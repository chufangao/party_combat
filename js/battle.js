/* =================================================================
   Pocket Arena — Streamlined Tabletop Dice Autobattler
   Clear roll-by-roll explanations (d20 / 1d6 / 2d6), compact 2d6 key,
   and unmistakable highlighted + animated Ability activations.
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
    { label: 'Instant', mult: 100 },
  ];

  class BattleController {
    constructor(app) {
      this.app = app;
      this.mode = 'campaign';
      this.selectedStageId = CD.CAMPAIGN_STAGES[0].id;
      this.selectedClassicId = CD.CLASSIC_MATCHUPS[0].id;
      this.speedIdx = 0;
      this.paused = false;
      this.running = false;
      this.sessionId = 0;
      this.logOpen = false;
      this.vfxParticles = [];
      this.vfxRaf = null;
      this.activePlayerEl = null;
      this.activeEnemyEl = null;
    }

    abort() {
      this.sessionId++;
      this.running = false;
      this.paused = false;
      if (this.vfxRaf) {
        cancelAnimationFrame(this.vfxRaf);
        this.vfxRaf = null;
      }
    }

    get speedMult() {
      return SPEEDS[this.speedIdx].mult;
    }

    async _sleep(ms, sid) {
      const scaled = this.speedMult >= 100 ? 0 : Math.max(20, ms / this.speedMult);
      let elapsed = 0;
      while (sid === this.sessionId && (this.paused || elapsed < scaled)) {
        if (scaled === 0 && !this.paused) {
          await new Promise(r => setTimeout(r, 0));
          return;
        }
        const chunk = 35;
        await new Promise(r => setTimeout(r, chunk));
        if (!this.paused) elapsed += chunk;
      }
    }

    _allMatchups() {
      const s = this.app.state;
      const campaign = CD.CAMPAIGN_STAGES.map(st => ({
        kind: 'campaign',
        id: st.id,
        label: `Stage ${st.num}: ${st.title}`,
        sub: (s.clearedStages || []).includes(st.id) ? 'Cleared ✓' : (st.num <= (s.unlockedStage || 1) ? `+${st.rewardDust} Dust` : 'Locked'),
        locked: st.num > (s.unlockedStage || 1),
        data: st,
      }));
      const classic = CD.CLASSIC_MATCHUPS.map(m => ({
        kind: 'classic',
        id: m.id,
        label: m.title,
        sub: 'Classic Arena',
        locked: false,
        data: m,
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
        <section class="battle-view">
          <div class="battle-toolbar-min">
            <div class="stage-swipe-pill" id="stageSwipePill">
              <button class="pager-btn" id="stagePrevBtn" type="button" aria-label="Previous stage">‹</button>
              <div class="stage-swipe-text">
                <strong>${cur.label}</strong>
                <span>${cur.sub} · Swipe to switch</span>
              </div>
              <button class="pager-btn" id="stageNextBtn" type="button" aria-label="Next stage">›</button>
            </div>

            <div class="battle-controls">
              <button class="btn btn-primary btn-sm" id="battleStartBtn">▶ Fight</button>
              <button class="btn btn-ghost btn-sm" id="battleSpeedBtn">${SPEEDS[this.speedIdx].label}</button>
              <button class="btn btn-ghost btn-sm" id="battleLogToggle">${this.logOpen ? 'Hide Log' : 'Log'}</button>
            </div>
          </div>

          <div class="battle-layout ${this.logOpen ? 'has-log' : ''}">
            <div class="playmat" id="playmat">
              <canvas class="playmat-vfx" id="vfxCanvas"></canvas>
              <span class="mat-corner tl"></span><span class="mat-corner tr"></span>
              <span class="mat-corner bl"></span><span class="mat-corner br"></span>

              <div class="mat-side mat-enemy">
                <div class="bench-tray" id="enemyBench" aria-label="Opponent bench"></div>
                <div class="active-slot" id="enemyActiveSlot"></div>
                <div class="side-caption">
                  <span class="side-label">OPPONENT</span>
                  <span class="side-count" id="enemyQueueBadge">—</span>
                </div>
              </div>

              <div class="clash-wrap">
                <div class="clash-lane">
                  <div class="callout-pill" id="calloutPill">
                    <div class="callout-top-row">
                      <span class="roll-type-tag" id="rollTypeTag">READY</span>
                      <span class="callout-main" id="calloutMain">Ready on the Felt</span>
                    </div>
                    <span class="callout-sub" id="calloutSub">100% dice: d20 initiative · 1d6 move · 2d6 attack · 1d6 ability</span>
                  </div>

                  <div class="dice-tray" id="diceTray">
                    <div class="die-slot" id="diceVisualSlot">
                      <div class="die-face-box" id="die1Face">${Art.renderDieFaceSVG(6, 36)}</div>
                      <div class="die-face-box" id="die2Face">${Art.renderDieFaceSVG(5, 36)}</div>
                    </div>
                    <div class="dice-readout">
                      <span class="dice-formula" id="diceFormula">2d6</span>
                      <strong class="dice-total" id="diceTotal">—</strong>
                    </div>
                  </div>
                </div>

                <div class="dice-key-bar" aria-label="2d6 attack roll multipliers">
                  <span class="dk-title">2d6 KEY:</span>
                  <span class="dk-item is-fumble"><b>2</b> ×0.5</span>
                  <span class="dk-item"><b>3–5</b> ×0.8</span>
                  <span class="dk-item"><b>6–8</b> ×1.0</span>
                  <span class="dk-item is-strong"><b>9–10</b> ×1.25</span>
                  <span class="dk-item is-crit"><b>11–12</b> ×1.5 CRIT</span>
                </div>
              </div>

              <div class="mat-side mat-player">
                <div class="side-caption">
                  <span class="side-label">YOUR PARTY</span>
                  <span class="side-count" id="playerQueueBadge">—</span>
                </div>
                <div class="active-slot" id="playerActiveSlot"></div>
                <div class="bench-tray" id="playerBench" aria-label="Your bench"></div>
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

      container.querySelector('#battleStartBtn').addEventListener('click', () => {
        SFX.playClick();
        this.startBattle();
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

      this._resizeCanvas();
      this._previewLineup();
    }

    _resizeCanvas() {
      const mat = this.container.querySelector('#playmat');
      const canvas = this.container.querySelector('#vfxCanvas');
      if (!mat || !canvas) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = mat.clientWidth * dpr;
      canvas.height = mat.clientHeight * dpr;
      canvas.style.width = `${mat.clientWidth}px`;
      canvas.style.height = `${mat.clientHeight}px`;
    }

    _buildTeams() {
      if (this.mode === 'classic') {
        const match = CD.CLASSIC_MATCHUPS.find(m => m.id === this.selectedClassicId) || CD.CLASSIC_MATCHUPS[0];
        const [teamA, teamB] = match.build();
        return { teamA, teamB, meta: match };
      }
      const stage = CD.CAMPAIGN_STAGES.find(st => st.id === this.selectedStageId) || CD.CAMPAIGN_STAGES[0];
      const deckIds = (this.app.state.deck || []).slice(0, 3);
      const teamA = deckIds.map(id => {
        const c = CD.CARD_BY_ID[id];
        const flair = (this.app.state.flair && this.app.state.flair[id]) || 0;
        return c ? CD.cardToEntity(c, flair) : null;
      }).filter(Boolean);
      const teamB = stage.enemyIds.map(id => CD.cardToEntity(CD.CARD_BY_ID[id], 0));
      return { teamA, teamB, meta: stage };
    }

    _previewLineup() {
      const { teamA, teamB } = this._buildTeams();
      this._renderSide('player', teamA, 0);
      this._renderSide('enemy', teamB, 0);
      this._setCallout(
        'READY',
        `${teamA[0]?.name || '—'} vs ${teamB[0]?.name || '—'}`,
        this.mode === 'campaign'
          ? `Win for +${CD.CAMPAIGN_STAGES.find(st => st.id === this.selectedStageId).rewardDust} Dust & Packs`
          : `Classic Arena (${teamA.length} vs ${teamB.length})`,
        ''
      );
      const banner = this.container.querySelector('#battleResultBanner');
      if (banner) banner.hidden = true;
    }

    _renderSide(side, list, activeIdx) {
      const slotEl = this.container.querySelector(side === 'player' ? '#playerActiveSlot' : '#enemyActiveSlot');
      const benchEl = this.container.querySelector(side === 'player' ? '#playerBench' : '#enemyBench');
      const badgeEl = this.container.querySelector(side === 'player' ? '#playerQueueBadge' : '#enemyQueueBadge');
      if (!slotEl || !benchEl) return;

      slotEl.innerHTML = '';
      benchEl.innerHTML = '';

      const active = list[activeIdx];
      if (active) {
        const el = CR.createEntityCardElement(active, 'battle');
        slotEl.appendChild(el);
        CR.updateBattleCardHUD(el, active);
        if (side === 'player') this.activePlayerEl = el;
        else this.activeEnemyEl = el;
      } else {
        slotEl.innerHTML = '<div class="empty-card-slot">Defeated</div>';
      }

      const remainingBench = list.slice(activeIdx + 1, activeIdx + 5);
      remainingBench.forEach(e => {
        const mini = CR.createEntityCardElement(e, 'mini');
        benchEl.appendChild(mini);
        CR.updateBattleCardHUD(mini, e);
      });

      const extraCount = Math.max(0, list.length - activeIdx - 1 - remainingBench.length);
      if (extraCount > 0) {
        const pill = document.createElement('div');
        pill.className = 'bench-overflow';
        pill.textContent = `+${extraCount}`;
        benchEl.appendChild(pill);
      }
      if (badgeEl) badgeEl.textContent = `${Math.max(0, list.length - activeIdx)} / ${list.length}`;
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
      while (body.children.length > 200) body.removeChild(body.firstChild);
      body.scrollTop = body.scrollHeight;
    }

    async _showDice({ mode = '2d6', d1 = 1, d2 = 1, formula = '2d6', totalText = '—', tone = '', sid }) {
      const tray = this.container.querySelector('#diceTray');
      const slot = this.container.querySelector('#diceVisualSlot');
      const form = this.container.querySelector('#diceFormula');
      const tot = this.container.querySelector('#diceTotal');
      if (!tray || !slot || !form || !tot) return;

      tray.dataset.tone = '';
      const renderFrame = (a, b) => {
        if (mode === 'd20') {
          slot.innerHTML = `<div class="die-face-box">${Art.renderD20SVG(a, 38)}</div><div class="die-face-box">${Art.renderD20SVG(b, 38)}</div>`;
        } else if (mode === '1d6') {
          slot.innerHTML = `<div class="die-face-box">${Art.renderDieFaceSVG(a, 38)}</div>`;
        } else {
          slot.innerHTML = `<div class="die-face-box">${Art.renderDieFaceSVG(a, 38)}</div><div class="die-face-box">${Art.renderDieFaceSVG(b, 38)}</div>`;
        }
      };

      if (this.speedMult < 100) {
        tray.classList.add('is-rolling');
        SFX.playDiceRoll();
        for (let i = 0; i < 3; i++) {
          const sides = mode === 'd20' ? 20 : 6;
          renderFrame(CE.rollDie(sides), CE.rollDie(sides));
          await this._sleep(58, sid);
          if (sid !== this.sessionId) return;
        }
        tray.classList.remove('is-rolling');
      }

      renderFrame(d1, d2);
      form.textContent = formula;
      tot.textContent = totalText;
      tray.dataset.tone = tone;
      if (tone === 'crit' && this.speedMult < 100) SFX.playDiceCrit();
    }

    async _playAbilityBeat(ev, sid) {
      const targetEl = ev.side === 'player' ? this.activePlayerEl : this.activeEnemyEl;
      if (ev.die !== null && ev.die !== undefined) {
        await this._showDice({
          mode: '1d6',
          d1: ev.die,
          formula: `1d6 NEED ${ev.targetVal}+`,
          totalText: String(ev.die),
          tone: ev.succeeded ? (ev.tone === 'crit' ? 'crit' : 'ability') : 'weak',
          sid,
        });
        if (sid !== this.sessionId) return;
      }

      this._setCallout(
        `ABILITY • ${ev.trigger}`,
        `${ev.actor.name}: ${ev.abilityName}`,
        ev.summary,
        ev.succeeded ? (ev.tone === 'crit' ? 'crit' : 'ability') : ''
      );
      this._log(`  ✦ [${ev.trigger}] ${ev.actor.name}'s ${ev.abilityName}: ${ev.summary}`, ev.succeeded ? 'trait' : 'faint');

      if (this.speedMult < 100 && targetEl) {
        CR.triggerAbilityHighlight(targetEl, {
          name: ev.abilityName,
          toast: ev.toast,
          tone: ev.tone,
          succeeded: ev.succeeded,
        });
        if (ev.succeeded) {
          if (ev.tone === 'heal' || ev.tone === 'gold') SFX.playHeal();
          else if (ev.tone === 'shield') SFX.playShield();
          else if (ev.tone === 'poison') SFX.playPoison();
          else SFX.playClick();
          const burstColor = ({ heal: '#2E7A56', shield: '#2B5B9E', poison: '#2E7A56', gold: '#D9AE42', crit: '#C43E2F', buff: '#C43E2F', spd: '#C4932A', magic: '#6E427A' })[ev.tone] || '#C4932A';
          this._spawnVfxBurst(targetEl, burstColor, 12);
        }
      }

      await this._sleep(440, sid);
    }

    _spawnFloatNumber(targetEl, text, tone = 'dmg') {
      if (!targetEl) return;
      const num = document.createElement('div');
      num.className = `float-callout is-${tone}`;
      num.textContent = text;
      targetEl.appendChild(num);
      setTimeout(() => num.remove(), Math.max(260, 820 / Math.min(4, this.speedMult)));
    }

    _spawnVfxBurst(targetEl, color = '#C43E2F', count = 14) {
      if (this.speedMult >= 100) return;
      const mat = this.container.querySelector('#playmat');
      const canvas = this.container.querySelector('#vfxCanvas');
      if (!mat || !canvas || !targetEl) return;
      this._resizeCanvas();
      const matR = mat.getBoundingClientRect();
      const tR = targetEl.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cx = (tR.left - matR.left + tR.width / 2) * dpr;
      const cy = (tR.top - matR.top + tR.height / 2) * dpr;

      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        const spd = (2.5 + Math.random() * 5.2) * dpr;
        this.vfxParticles.push({ x: cx, y: cy, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, r: (3 + Math.random() * 4.5) * dpr, color, life: 1 });
      }
      if (!this.vfxRaf) this._tickVfx();
    }

    _tickVfx() {
      const canvas = this.container.querySelector('#vfxCanvas');
      if (!canvas) { this.vfxRaf = null; return; }
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      this.vfxParticles = this.vfxParticles.filter(p => p.life > 0.02);
      for (const p of this.vfxParticles) {
        p.x += p.vx; p.y += p.vy;
        p.vx *= 0.93; p.vy *= 0.93;
        p.life -= 0.045;
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#1A1714';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * p.life, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      if (this.vfxParticles.length > 0) this.vfxRaf = requestAnimationFrame(() => this._tickVfx());
      else this.vfxRaf = null;
    }

    async startBattle() {
      this.abort();
      const sid = this.sessionId;
      this.running = true;
      this.paused = false;

      const startBtn = this.container.querySelector('#battleStartBtn');
      const pauseBtn = this.container.querySelector('#battlePauseBtn');
      const banner = this.container.querySelector('#battleResultBanner');
      if (startBtn) startBtn.textContent = '↻ Restart';
      if (pauseBtn) { pauseBtn.disabled = false; pauseBtn.textContent = 'Pause'; }
      if (banner) banner.hidden = true;

      const logBody = this.container.querySelector('#battleLogBody');
      if (logBody) logBody.innerHTML = '';

      const { teamA, teamB, meta } = this._buildTeams();
      let i = 0, j = 0;

      while (i < teamA.length && j < teamB.length && sid === this.sessionId) {
        const pEnt = teamA[i];
        const eEnt = teamB[j];
        this._renderSide('player', teamA, i);
        this._renderSide('enemy', teamB, j);
        this._log(`═══ ${pEnt.name} vs ${eEnt.name} ═══`, 'heading');

        // 1. Initiative Roll (1d20 + SPD)
        const init = CE.rollInitiative(pEnt, eEnt);
        let activeSide = init.winner === 'e1' ? 'player' : 'enemy';
        const firstEnt = activeSide === 'player' ? pEnt : eEnt;

        await this._showDice({
          mode: 'd20', d1: init.d1, d2: init.d2,
          formula: `d20+SPD`, totalText: `${init.t1} v ${init.t2}`,
          tone: 'init', sid,
        });
        if (sid !== this.sessionId) return;

        this._setCallout(
          'INITIATIVE • d20',
          `${firstEnt.name} Goes First!`,
          `${pEnt.name}: ${init.d1}+${init.s1}=${init.t1}  vs  ${eEnt.name}: ${init.d2}+${init.s2}=${init.t2}${init.tieRoll ? ` (tie d6=${init.tieRoll})` : ''}`,
          'init'
        );
        this._log(`Initiative d20+SPD: ${pEnt.name} (${init.t1}) vs ${eEnt.name} (${init.t2}) → ${firstEnt.name}`, 'info');
        await this._sleep(560, sid);
        if (sid !== this.sessionId) return;

        // 2. START-of-bout Abilities (animated!)
        const startEvents = CE.triggerStartAbilities(pEnt, eEnt);
        for (const ev of startEvents) {
          CR.updateBattleCardHUD(this.activePlayerEl, pEnt);
          CR.updateBattleCardHUD(this.activeEnemyEl, eEnt);
          await this._playAbilityBeat(ev, sid);
          if (sid !== this.sessionId) return;
        }

        let turn = 0;
        let bonusUsed = false;

        while (pEnt.hp > 0 && eEnt.hp > 0 && turn < 60 && sid === this.sessionId) {
          turn++;
          const attacker = activeSide === 'player' ? pEnt : eEnt;
          const defender = activeSide === 'player' ? eEnt : pEnt;
          const defSide  = activeSide === 'player' ? 'enemy' : 'player';
          const atkEl    = activeSide === 'player' ? this.activePlayerEl : this.activeEnemyEl;
          const defEl    = activeSide === 'player' ? this.activeEnemyEl : this.activePlayerEl;

          // 3. Start-of-turn Poison & Mend ticks
          const tickEvents = CE.triggerTurnStart(attacker, activeSide);
          for (const ev of tickEvents) {
            CR.updateBattleCardHUD(this.activePlayerEl, pEnt);
            CR.updateBattleCardHUD(this.activeEnemyEl, eEnt);
            if (ev.kind === 'poison') {
              this._spawnFloatNumber(atkEl, `−${ev.amount} PSN`, 'poison');
              this._log(`  ${attacker.name}: ${ev.summary}`, 'damage');
              if (this.speedMult < 100) SFX.playPoison();
              await this._sleep(320, sid);
            } else {
              await this._playAbilityBeat(ev, sid);
              this._spawnFloatNumber(atkEl, `+${ev.amount}`, 'heal');
            }
            if (sid !== this.sessionId) return;
          }
          if (pEnt.hp <= 0 || eEnt.hp <= 0) break;

          // 4. Move Selection Die (1d6: 1–3 Basic, 4–6 Signature)
          const moveChoice = CE.rollMoveChoice(attacker);
          await this._showDice({
            mode: '1d6', d1: moveChoice.die,
            formula: `MOVE 1d6`, totalText: String(moveChoice.die),
            tone: moveChoice.slot === 'Signature' ? 'strong' : '',
            sid,
          });
          if (sid !== this.sessionId) return;
          if (this.speedMult < 100) CR.highlightActiveMove(atkEl, moveChoice.die <= 3 ? 0 : 1);
          this._setCallout(
            'MOVE PICK • 1d6',
            `${attacker.name} rolls ${moveChoice.die} → ${moveChoice.move.name}`,
            `1–3 = Basic (${attacker.moves[0]})  •  4–6 = Signature (${attacker.moves[1]})`,
            moveChoice.slot === 'Signature' ? 'strong' : ''
          );
          await this._sleep(360, sid);
          if (sid !== this.sessionId) return;

          // 5. Attack Roll (2d6) & Resolve
          const res = CE.resolveAttack(attacker, defender, activeSide, defSide, moveChoice);
          await this._showDice({
            mode: '2d6', d1: res.roll.d1, d2: res.roll.d2,
            formula: `2d6 ${res.evalRoll.label}`, totalText: String(res.roll.total),
            tone: res.evalRoll.tone, sid,
          });
          if (sid !== this.sessionId) return;

          const parts = [
            `2d6=${res.roll.total} (${res.roll.d1}+${res.roll.d2}) ${res.evalRoll.label} ×${res.evalRoll.mult}`,
            `Base ${res.baseDmg}`,
          ];
          if (res.weakMult > 1) parts.push('WEAK ×1.5');
          if (res.dragonBonus > 0) parts.push(`+${res.dragonBonus} fire`);
          if (res.ironGuardCut > 0) parts.push(`−${res.ironGuardCut} guard`);
          if (res.shieldAbsorbed > 0) parts.push(`${res.shieldAbsorbed} shielded`);

          this._setCallout(
            `ATTACK • 2d6`,
            `${attacker.name} • ${res.move.name} → ${res.finalDamage} DMG`,
            parts.join(' · '),
            res.evalRoll.tone === 'crit' ? 'crit' : res.weakMult > 1 ? 'super' : res.evalRoll.tone
          );
          this._log(`[T${turn}] ${attacker.name} ${res.move.name} (d6=${moveChoice.die}, 2d6=${res.roll.total} ${res.evalRoll.label}) → ${res.finalDamage} dmg`, res.evalRoll.isCrit ? 'win' : 'attack');

          // Lunge & Hit VFX
          if (this.speedMult < 100 && atkEl && defEl) {
            atkEl.classList.add(activeSide === 'player' ? 'anim-lunge-up' : 'anim-lunge-down');
            defEl.classList.add('anim-hit-shake');
            const affCol = (CD.AFFINITIES[attacker.affinity] || {}).color || '#C43E2F';
            this._spawnVfxBurst(defEl, res.evalRoll.isCrit ? '#D9AE42' : affCol, res.evalRoll.isCrit ? 22 : 14);
            if (res.shieldAbsorbed > 0) SFX.playShield();
            else SFX.playHit(res.move.isMagic, res.evalRoll.isCrit);
            setTimeout(() => {
              atkEl.classList.remove('anim-lunge-up', 'anim-lunge-down');
              defEl.classList.remove('anim-hit-shake');
            }, Math.max(120, 320 / this.speedMult));
          }

          this._spawnFloatNumber(
            defEl,
            `${res.evalRoll.isCrit ? '★ ' : ''}−${res.finalDamage}`,
            res.evalRoll.isCrit ? 'crit' : 'dmg'
          );
          if (res.healAmt > 0) this._spawnFloatNumber(atkEl, `+${res.healAmt}`, 'heal');
          if (res.reflectedDamage + res.recoilDamage > 0) {
            this._spawnFloatNumber(atkEl, `−${res.reflectedDamage + res.recoilDamage}`, 'poison');
          }
          if (res.poisonedByMove) {
            this._log(`  Move Poison Die d6=${res.moveEffectDie} (4+) → Poisoned ${defender.name}!`, 'trait');
          }

          CR.updateBattleCardHUD(this.activePlayerEl, pEnt);
          CR.updateBattleCardHUD(this.activeEnemyEl, eEnt);
          await this._sleep(460, sid);
          if (sid !== this.sessionId) return;

          // 6. Animate every Ability activated during the attack!
          for (const ev of res.abilityEvents) {
            await this._playAbilityBeat(ev, sid);
            if (sid !== this.sessionId) return;
          }

          if (pEnt.hp <= 0 || eEnt.hp <= 0) break;

          // 7. Turn alternation or Windstep 1d6 bonus strike
          const bonusEv = CE.checkBonusTurn(attacker, activeSide, bonusUsed);
          if (bonusEv) {
            await this._playAbilityBeat(bonusEv, sid);
            if (sid !== this.sessionId) return;
            if (bonusEv.succeeded) {
              bonusUsed = true;
              continue; // same activeSide strikes again!
            }
          }
          bonusUsed = false;
          activeSide = defSide;
        }

        // Bout outcome by object health
        const playerWonBout = pEnt.hp > eEnt.hp;
        if (playerWonBout) {
          const koEv = CE.checkOnKoHeal(pEnt, 'player');
          if (koEv) {
            CR.updateBattleCardHUD(this.activePlayerEl, pEnt);
            await this._playAbilityBeat(koEv, sid);
          }
          this._log(`★ ${pEnt.name} defeated ${eEnt.name}!`, 'win');
          pEnt.resetForNextBout();
          j++;
        } else {
          const koEv = CE.checkOnKoHeal(eEnt, 'enemy');
          if (koEv) {
            CR.updateBattleCardHUD(this.activeEnemyEl, eEnt);
            await this._playAbilityBeat(koEv, sid);
          }
          this._log(`✕ ${eEnt.name} defeated ${pEnt.name}.`, 'damage');
          eEnt.resetForNextBout();
          i++;
        }
        await this._sleep(420, sid);
      }

      if (sid !== this.sessionId) return;
      this.running = false;
      if (pauseBtn) pauseBtn.disabled = true;

      const playerVictory = j >= teamB.length;
      if (playerVictory) SFX.playVictory();
      else SFX.playDefeat();
      this._showOutcome(playerVictory, meta);
    }

    _showOutcome(playerVictory, meta) {
      const banner = this.container.querySelector('#battleResultBanner');
      if (!banner) return;

      let rewardLine = '';
      if (this.mode === 'campaign' && playerVictory) {
        const s = this.app.state;
        const firstClear = !(s.clearedStages || []).includes(meta.id);
        const dustReward = firstClear ? meta.rewardDust : Math.round(meta.rewardDust * 0.45);
        const packReward = firstClear ? meta.rewardPacks : 0;
        s.stardust += dustReward;
        s.packs += packReward;
        if (firstClear) {
          s.clearedStages = [...(s.clearedStages || []), meta.id];
          s.unlockedStage = Math.max(s.unlockedStage || 1, Math.min(CD.CAMPAIGN_STAGES.length, meta.num + 1));
        }
        this.app.saveState();
        this.app.updateHeaderHUD();
        rewardLine = firstClear
          ? `First Clear Reward: +${dustReward} Stardust${packReward ? ` & +${packReward} Free Pack${packReward > 1 ? 's' : ''}` : ''}!`
          : `Replay Bonus: +${dustReward} Stardust`;
      } else if (this.mode === 'campaign' && !playerVictory) {
        this.app.state.stardust += 20;
        this.app.saveState();
        this.app.updateHeaderHUD();
        rewardLine = 'Consolation: +20 Stardust — Open packs or upgrade flair to grow stronger.';
      } else {
        rewardLine = 'Classic Arena Complete — switch matchups or replay anytime.';
      }

      banner.hidden = false;
      banner.className = `battle-result-banner ${playerVictory ? 'is-win' : 'is-loss'}`;
      banner.innerHTML = `
        <div>
          <h3>${playerVictory ? 'Victory on the Tabletop' : 'Defeated — Regroup Your Party'}</h3>
          <p>${rewardLine}</p>
        </div>
        <div class="result-btns">
          <button class="btn btn-primary" id="resRematchBtn">Play Again</button>
          <button class="btn btn-gold" id="resPacksBtn">Open Packs</button>
        </div>
      `;
      banner.querySelector('#resRematchBtn').addEventListener('click', () => this.startBattle());
      banner.querySelector('#resPacksBtn').addEventListener('click', () => this.app.switchTab('packs'));
    }
  }

  global.BattleController = BattleController;
})(typeof window !== 'undefined' ? window : globalThis);
