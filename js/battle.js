/* =================================================================
   Pocket Arena — TCG Pocket-Style Tabletop Dice Autobattler
   Bench -> Active layout, 3D animated dice tray, canvas VFX overlay,
   Campaign progression + Classic Sandbox matchups.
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
      this.mode = 'campaign'; // 'campaign' | 'classic'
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
        const chunk = 40;
        await new Promise(r => setTimeout(r, chunk));
        if (!this.paused) elapsed += chunk;
      }
    }

    render(container) {
      this.container = container;
      this.abort();
      const s = this.app.state;

      const stageOpts = CD.CAMPAIGN_STAGES.map(st => {
        const unlocked = st.num <= (s.unlockedStage || 1);
        const cleared = (s.clearedStages || []).includes(st.id);
        return `<option value="${st.id}" ${st.id === this.selectedStageId ? 'selected' : ''} ${!unlocked ? 'disabled' : ''}>
          Stage ${st.num}: ${st.title} ${cleared ? '✓' : (!unlocked ? '(Locked)' : '')}
        </option>`;
      }).join('');

      const classicOpts = CD.CLASSIC_MATCHUPS.map(m =>
        `<option value="${m.id}" ${m.id === this.selectedClassicId ? 'selected' : ''}>${m.title}</option>`
      ).join('');

      container.innerHTML = `
        <section class="battle-view">
          <div class="battle-toolbar">
            <div class="battle-mode-group">
              <div class="segmented">
                <button class="seg-btn ${this.mode === 'campaign' ? 'is-active' : ''}" data-mode="campaign" type="button">Campaign</button>
                <button class="seg-btn ${this.mode === 'classic' ? 'is-active' : ''}" data-mode="classic" type="button">Classic Arena</button>
              </div>
              <select class="select-input" id="battleSelect" aria-label="Select battle">
                ${this.mode === 'campaign' ? stageOpts : classicOpts}
              </select>
            </div>

            <div class="battle-controls">
              <button class="btn btn-primary" id="battleStartBtn">▶ Start Battle</button>
              <button class="btn btn-ghost" id="battlePauseBtn" disabled>Pause</button>
              <button class="btn btn-ghost" id="battleSpeedBtn">Speed: ${SPEEDS[this.speedIdx].label}</button>
              <button class="btn btn-ghost" id="battleLogToggle">${this.logOpen ? 'Hide Log' : 'Combat Log'}</button>
            </div>
          </div>

          <div class="battle-layout ${this.logOpen ? 'has-log' : ''}">
            <div class="playmat" id="playmat">
              <canvas class="playmat-vfx" id="vfxCanvas"></canvas>

              <!-- Corner registration marks -->
              <span class="mat-corner tl"></span><span class="mat-corner tr"></span>
              <span class="mat-corner bl"></span><span class="mat-corner br"></span>

              <!-- Opponent Zone -->
              <div class="mat-side mat-enemy">
                <div class="bench-tray" id="enemyBench" aria-label="Opponent bench"></div>
                <div class="active-slot" id="enemyActiveSlot"></div>
                <div class="side-caption">
                  <span class="side-label">OPPONENT</span>
                  <span class="side-count" id="enemyQueueBadge">—</span>
                </div>
              </div>

              <!-- Center Clash Lane & 3D Dice Tray -->
              <div class="clash-lane">
                <div class="callout-pill" id="calloutPill">
                  <span class="callout-main" id="calloutMain">Ready on the Felt</span>
                  <span class="callout-sub" id="calloutSub">Select a stage and press Start Battle</span>
                </div>

                <div class="dice-tray" id="diceTray">
                  <div class="die-cube-wrap" id="die1Wrap">
                    <div class="die-face-box" id="die1Face">${Art.renderDieFaceSVG(6, 40)}</div>
                  </div>
                  <div class="die-cube-wrap" id="die2Wrap">
                    <div class="die-face-box" id="die2Face">${Art.renderDieFaceSVG(5, 40)}</div>
                  </div>
                  <div class="dice-readout">
                    <span class="dice-formula" id="diceFormula">2d6</span>
                    <strong class="dice-total" id="diceTotal">—</strong>
                  </div>
                  <div class="proc-die-badge" id="procDieBadge" hidden>
                    <span>d6</span>
                    <strong id="procDieVal">—</strong>
                  </div>
                </div>
              </div>

              <!-- Player Zone -->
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
                <span>Battle Transcript</span>
                <button class="btn-link" id="clearLogBtn" type="button">Clear</button>
              </div>
              <div class="log-body" id="battleLogBody"></div>
            </aside>
          </div>

          <div class="battle-result-banner" id="battleResultBanner" hidden></div>
        </section>
      `;

      // Wire controls
      container.querySelectorAll('.seg-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          SFX.playClick();
          this.mode = btn.dataset.mode;
          this.render(container);
        });
      });

      container.querySelector('#battleSelect').addEventListener('change', (e) => {
        if (this.mode === 'campaign') this.selectedStageId = e.target.value;
        else this.selectedClassicId = e.target.value;
        this._previewLineup();
      });

      container.querySelector('#battleStartBtn').addEventListener('click', () => {
        SFX.playClick();
        this.startBattle();
      });

      container.querySelector('#battlePauseBtn').addEventListener('click', () => {
        SFX.playClick();
        this.paused = !this.paused;
        container.querySelector('#battlePauseBtn').textContent = this.paused ? 'Resume' : 'Pause';
      });

      container.querySelector('#battleSpeedBtn').addEventListener('click', () => {
        SFX.playClick();
        this.speedIdx = (this.speedIdx + 1) % SPEEDS.length;
        container.querySelector('#battleSpeedBtn').textContent = `Speed: ${SPEEDS[this.speedIdx].label}`;
      });

      container.querySelector('#battleLogToggle').addEventListener('click', () => {
        SFX.playClick();
        this.logOpen = !this.logOpen;
        this.container.querySelector('.battle-layout').classList.toggle('has-log', this.logOpen);
        container.querySelector('#battleLogToggle').textContent = this.logOpen ? 'Hide Log' : 'Combat Log';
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
        `${teamA[0]?.name || '—'} vs ${teamB[0]?.name || '—'}`,
        this.mode === 'campaign'
          ? `Win for +${CD.CAMPAIGN_STAGES.find(st => st.id === this.selectedStageId).rewardDust} Dust & Packs`
          : `Classic Sandbox (${teamA.length} vs ${teamB.length})`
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

      if (badgeEl) {
        badgeEl.textContent = `${Math.max(0, list.length - activeIdx)} / ${list.length}`;
      }
    }

    _setCallout(main, sub, tone = '') {
      const pill = this.container.querySelector('#calloutPill');
      const m = this.container.querySelector('#calloutMain');
      const sb = this.container.querySelector('#calloutSub');
      if (!pill || !m || !sb) return;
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
      while (body.children.length > 180) body.removeChild(body.firstChild);
      body.scrollTop = body.scrollHeight;
    }

    async _animateDice(d1, d2, label, totalText, tone = '', procDie = null, sid) {
      const tray = this.container.querySelector('#diceTray');
      const f1 = this.container.querySelector('#die1Face');
      const f2 = this.container.querySelector('#die2Face');
      const form = this.container.querySelector('#diceFormula');
      const tot = this.container.querySelector('#diceTotal');
      const procBadge = this.container.querySelector('#procDieBadge');
      const procVal = this.container.querySelector('#procDieVal');
      if (!tray || !f1 || !f2) return;

      tray.dataset.tone = '';
      if (this.speedMult < 100) {
        tray.classList.add('is-rolling');
        SFX.playDiceRoll();
        for (let i = 0; i < 4; i++) {
          f1.innerHTML = Art.renderDieFaceSVG(1 + Math.floor(Math.random() * 6), 40);
          f2.innerHTML = Art.renderDieFaceSVG(1 + Math.floor(Math.random() * 6), 40);
          await this._sleep(65, sid);
          if (sid !== this.sessionId) return;
        }
        tray.classList.remove('is-rolling');
      }
      f1.innerHTML = Art.renderDieFaceSVG(d1, 40);
      f2.innerHTML = Art.renderDieFaceSVG(d2, 40);
      form.textContent = label;
      tot.textContent = totalText;
      tray.dataset.tone = tone;
      if (tone === 'crit' && this.speedMult < 100) SFX.playDiceCrit();

      if (procBadge && procVal) {
        if (procDie !== null) {
          procBadge.hidden = false;
          procVal.textContent = String(procDie);
        } else {
          procBadge.hidden = true;
        }
      }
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
        this.vfxParticles.push({
          x: cx, y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          r: (3 + Math.random() * 4.5) * dpr,
          color,
          life: 1,
        });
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
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.93;
        p.vy *= 0.93;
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

      if (this.vfxParticles.length > 0) {
        this.vfxRaf = requestAnimationFrame(() => this._tickVfx());
      } else {
        this.vfxRaf = null;
      }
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

        // Initiative Roll (d20 + SPD/10)
        const init = CE.rollInitiative(pEnt, eEnt);
        let attackingInd = init.winner;
        let attacker = attackingInd === 'e1' ? pEnt : eEnt;
        let defender = attackingInd === 'e1' ? eEnt : pEnt;

        this._setCallout(
          `${attacker.name} Strikes First!`,
          `Initiative d20: ${pEnt.name} (${init.d1}+${init.b1}=${init.t1}) vs ${eEnt.name} (${init.d2}+${init.b2}=${init.t2})`,
          'init'
        );
        this._log(`Initiative: ${pEnt.name} ${init.t1} vs ${eEnt.name} ${init.t2} → ${attacker.name}`, 'info');

        // Apply prebattle traits
        const preEvents = [];
        attacker.prebattle_traits.slice().forEach(tr => CE.trait_apply(attacker, tr, defender, preEvents));
        defender.prebattle_traits.slice().forEach(tr => CE.trait_apply(defender, tr, attacker, preEvents));
        preEvents.forEach(ev => this._log(ev.msg, ev.cls));

        CR.updateBattleCardHUD(this.activePlayerEl, pEnt);
        CR.updateBattleCardHUD(this.activeEnemyEl, eEnt);
        await this._sleep(560, sid);
        if (sid !== this.sessionId) return;

        let turn = 0;
        let consecutive = 0;

        while (pEnt.health > 0 && eEnt.health > 0 && turn < 250 && sid === this.sessionId) {
          turn++;
          // In-battle traits (Healer 1, Rage, Poison 1)
          const tickEvents = [];
          pEnt.inbattle_traits.slice().forEach(tr => CE.trait_apply(pEnt, tr, eEnt, tickEvents));
          eEnt.inbattle_traits.slice().forEach(tr => CE.trait_apply(eEnt, tr, pEnt, tickEvents));
          for (const ev of tickEvents) {
            this._log(ev.msg, ev.cls);
            if (ev.poisonDamage) {
              const tEl = ev.target === pEnt ? this.activePlayerEl : this.activeEnemyEl;
              this._spawnFloatNumber(tEl, `-${Math.round(ev.poisonDamage)} PSN`, 'poison');
              if (this.speedMult < 100) SFX.playPoison();
            } else if (ev.heal) {
              const tEl = ev.target === pEnt ? this.activePlayerEl : this.activeEnemyEl;
              this._spawnFloatNumber(tEl, `+${Math.round(ev.heal)}`, 'heal');
              if (this.speedMult < 100) SFX.playHeal();
            }
          }
          CR.updateBattleCardHUD(this.activePlayerEl, pEnt);
          CR.updateBattleCardHUD(this.activeEnemyEl, eEnt);
          if (pEnt.health <= 0 || eEnt.health <= 0) break;

          const move = attacker.choose_attack();
          const res = CE.attack_apply(attacker, move, defender);
          const atkEl = attacker === pEnt ? this.activePlayerEl : this.activeEnemyEl;
          const defEl = defender === pEnt ? this.activePlayerEl : this.activeEnemyEl;

          const rollTone = res.isCrit ? 'crit' : res.isFumble ? 'fumble' : '';
          await this._animateDice(
            res.roll.d1, res.roll.d2,
            res.isCrit ? '2d6 CRIT!' : res.isFumble ? '2d6 FUMBLE' : '2d6 ROLL',
            String(res.roll.total),
            rollTone,
            res.procDie,
            sid
          );
          if (sid !== this.sessionId) return;

          this._setCallout(
            `${attacker.name} • ${res.attackName}`,
            res.isCrit
              ? `2d6 = ${res.roll.total} CRITICAL ×1.5! Dealt ${Math.round(res.totalDamage)} damage!`
              : res.superEffective
                ? `SUPER EFFECTIVE 2×! Dealt ${Math.round(res.totalDamage)} damage!`
                : `2d6 = ${res.roll.total} → Dealt ${Math.round(res.totalDamage)} damage`,
            res.isCrit ? 'crit' : res.superEffective ? 'super' : ''
          );
          this._log(`[T${turn}] ${attacker.name} used ${res.attackName} (2d6=${res.roll.total}) → ${Math.round(res.totalDamage)} dmg`, res.isCrit ? 'win' : 'attack');
          res.events.forEach(ev => this._log(`  ${ev.msg}`, ev.cls));

          // Lunge & hit VFX
          if (this.speedMult < 100 && atkEl && defEl) {
            atkEl.classList.add(attacker === pEnt ? 'anim-lunge-up' : 'anim-lunge-down');
            defEl.classList.add('anim-hit-shake');
            const affCol = (CD.AFFINITIES[attacker.affinity] || {}).color || '#C43E2F';
            this._spawnVfxBurst(defEl, res.isCrit ? '#D9AE42' : affCol, res.isCrit ? 22 : 14);
            if (res.shielded) SFX.playShield();
            else SFX.playHit(res.isMagic, res.isCrit);
            setTimeout(() => {
              atkEl.classList.remove('anim-lunge-up', 'anim-lunge-down');
              defEl.classList.remove('anim-hit-shake');
            }, Math.max(120, 320 / this.speedMult));
          }

          if (res.totalDamage > 0) {
            this._spawnFloatNumber(
              defEl,
              `${res.isCrit ? '★ ' : ''}-${Math.round(res.totalDamage)}`,
              res.isCrit ? 'crit' : 'dmg'
            );
          } else if (res.shielded) {
            this._spawnFloatNumber(atkEl, 'SHIELD', 'shield');
          }

          CR.updateBattleCardHUD(this.activePlayerEl, pEnt);
          CR.updateBattleCardHUD(this.activeEnemyEl, eEnt);

          // Speed-weighted next turn with cap of 3 consecutive
          let nextInd = CE.randChoices(['e1', 'e2'], [
            Math.max(1, pEnt.speed),
            Math.max(1, eEnt.speed),
          ]);
          if (nextInd === attackingInd) {
            consecutive++;
            if (consecutive >= 3) {
              nextInd = nextInd === 'e1' ? 'e2' : 'e1';
              consecutive = 0;
            }
          } else {
            consecutive = 0;
          }
          attackingInd = nextInd;
          attacker = attackingInd === 'e1' ? pEnt : eEnt;
          defender = attackingInd === 'e1' ? eEnt : pEnt;

          await this._sleep(540, sid);
        }

        // Compare by object identity (fixes mirror-match bug in original port!)
        const playerWonBout = pEnt.health > eEnt.health;
        pEnt.reset('soft');
        eEnt.reset('soft');

        if (playerWonBout) {
          this._log(`★ ${pEnt.name} defeated ${eEnt.name}!`, 'win');
          j++;
        } else {
          this._log(`✕ ${eEnt.name} defeated ${pEnt.name}.`, 'damage');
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
        rewardLine = 'Classic Arena Sandbox Complete — switch matchups or replay anytime.';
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
