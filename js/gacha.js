/* =================================================================
   Pocket Arena — Tactile 2-Step Booster Pack Opener (v35)
   1. Booster Set Shelf ('carousel'): Swipe/browse 3 sets & Featured
      Drops. Tapping a set NEVER spends Dust/Packs — it enters the
      3D Pack Selection Ring!
   2. 7-Pack 3D Carousel Ring ('wheel'): Spin through 7 physical foil
      packs, tap the active pack to flip 180° in 3D and inspect its
      Custom Pack Back Art (1 lucky pack in the ring even starts
      turned backwards!), and deliberately SLIDE across the top seal
      (>= 72% cut) to shear off the foil cap as the 5-card stack
      rises out in a rarity-tinted light burst!
   3. Card Reveal ('reveal') & Pull Summary ('summary').
   ================================================================= */
(function (global) {
  'use strict';

  const CD = global.CardData;
  const CE = global.CombatEngine;
  const Art = global.ArtStudio;
  const CR = global.CardRenderer;
  const SFX = global.AudioFX;

  const WHEEL_COUNT = 7;

  class GachaController {
    constructor(app) {
      this.app = app;
      this.packIdx = 0;
      this.stage = 'carousel'; // 'carousel' | 'wheel' | 'reveal' | 'summary'
      this.currentPull = null;
      this.revealIndex = 0;
      this.isTearing = false;
      this._packCycleDir = 0;
      this._revealEntering = false;
      this._wheelEntering = false;
      this.wheelIdx = 0;
      this.wheelFlipped = {};
      this.reversedSlot = 1;
    }

    get selectedPack() {
      return CD.PACK_TYPES[this.packIdx] || CD.PACK_TYPES[0];
    }

    _enterPackWheel() {
      if (this.isTearing) return;
      SFX.playClick();
      this.wheelIdx = 0;
      // Roll 1 visible flanking pack (+1 or -1 in the 7-pack ring) via dice so players immediately spot custom back art in the ring!
      const luckyOffsets = [1, 6, 2, 5];
      const pick = luckyOffsets[(CE.rollDie(luckyOffsets.length) - 1) % luckyOffsets.length];
      this.reversedSlot = pick;
      this.wheelFlipped = { [pick]: true };
      this._wheelEntering = true;
      this.stage = 'wheel';
      this.render(this.container);
    }

    render(container) {
      this.container = container;
      container.innerHTML = '';
      if (this.stage === 'carousel') this._renderCarousel(container);
      else if (this.stage === 'wheel') this._renderPackWheelStage(container);
      else if (this.stage === 'reveal') this._renderRevealStage(container);
      else this._renderSummaryStage(container);
    }

    _cyclePack(dir) {
      SFX.playClick();
      const n = CD.PACK_TYPES.length;
      this._packCycleDir = dir;
      this.packIdx = (this.packIdx + dir + n) % n;
      this.render(this.container);
    }

    // ---------- STAGE 1: Booster Set Shelf (Zero Accidental Opens!) ----------
    _renderCarousel(container) {
      const s = this.app.state;
      const n = CD.PACK_TYPES.length;
      const cur = this.selectedPack;
      const prev = CD.PACK_TYPES[(this.packIdx - 1 + n) % n];
      const next = CD.PACK_TYPES[(this.packIdx + 1) % n];
      const canOpenFree = s.packs >= 1;
      const canBuyDust = s.stardust >= 100;
      const canOpenAny = canOpenFree || canBuyDust;
      const bannerLabel = canOpenFree
        ? `SELECT SET · ${s.packs} FREE PACK${s.packs > 1 ? 'S' : ''}`
        : canBuyDust
          ? 'SELECT SET · 100 DUST'
          : 'VIEW PACKS · NEED 100 DUST';

      const showcaseCards = (cur.showcaseIds || [])
        .map(id => CD.CARD_BY_ID[id])
        .filter(Boolean);
      const showcaseHtml = showcaseCards.map(c => {
        const rar = CD.RARITIES[c.rarityTier] || CD.RARITIES[1];
        const isItem = c.cardType === 'item';
        const thumbUrl = Art.artUrlFor(c.artKey, false);
        const owned = (s.collection[c.id] || 0) > 0;
        return `
          <div class="pack-spot-card ${owned ? 'is-owned' : ''}" data-spot-id="${c.id}" role="button" tabindex="0" title="Inspect ${c.name}">
            <div class="psc-thumb">
              <img src="${thumbUrl}" data-art-src="${thumbUrl}" alt="${c.name}" loading="eager" onerror="window.__paArtErr && window.__paArtErr(this)" />
              <span class="psc-rar" style="color:${rar.color}">${rar.symbol}</span>
            </div>
            <div class="psc-meta">
              <strong>${isItem ? `${c.icon || '⚙'} ` : ''}${c.name}</strong>
              <span>${isItem ? (c.shortEffect || 'Gear Upgrade') : `${CD.computeCardPower(c, 0)} CP · ${rar.label}`}</span>
            </div>
          </div>
        `;
      }).join('');

      const el = document.createElement('section');
      el.className = 'swipe-pack-view';
      el.innerHTML = `
        <div class="pack-stage-row" id="packSwipeArea">
          <button class="pack-peek is-prev" type="button" aria-label="Previous set: ${prev.name}">
            ${Art.renderPackArtSVG(prev)}
          </button>

          <div class="hero-pack-rig" id="heroPackRig">
            <div class="pack-light-burst"></div>
            <div class="hero-pack-foil is-set-selector ${!canOpenAny ? 'is-locked-pack' : ''}" id="heroPackFoil" role="button" tabindex="0" aria-label="Choose ${cur.name} booster pack">
              <div class="hero-set-ribbon">
                <span class="set-ribbon-text">${bannerLabel}</span>
                <span class="set-ribbon-arrow">→</span>
              </div>
              <div class="hero-pack-art">${Art.renderPackArtSVG(cur)}</div>
            </div>
          </div>

          <button class="pack-peek is-next" type="button" aria-label="Next set: ${next.name}">
            ${Art.renderPackArtSVG(next)}
          </button>
        </div>

        <div class="pack-caption">
          <div class="pack-title-line">
            <h2>${cur.name}</h2>
            <div class="pack-dots" aria-hidden="true">
              ${CD.PACK_TYPES.map((_, idx) => `<span class="p-dot ${idx === this.packIdx ? 'is-active' : ''}"></span>`).join('')}
            </div>
          </div>
          <p>${cur.description} · <strong>Tap pack to pick from 7-pack carousel</strong></p>
        </div>

        <div class="pack-spotlight-box">
          <div class="psb-head">
            <span class="psb-title">FEATURED DROPS · 5 CARDS / PACK</span>
            <span class="pity-inline">EX ${s.pityEx}/5 · ★/👑 ${s.pityStar}/10 · ${s.packPoints} pts</span>
          </div>
          <div class="psb-grid">${showcaseHtml}</div>
        </div>
      `;

      container.appendChild(el);

      el.querySelectorAll('[data-spot-id]').forEach(tile => {
        const openSpot = () => {
          const c = CD.CARD_BY_ID[tile.dataset.spotId];
          if (!c) return;
          SFX.playClick();
          this.app.openInspectModal(c, showcaseCards);
        };
        tile.addEventListener('click', openSpot);
        tile.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openSpot();
          }
        });
      });

      const packDir = this._packCycleDir;
      this._packCycleDir = 0;
      const rigInit = el.querySelector('#heroPackRig');
      if (rigInit && packDir !== 0) {
        rigInit.classList.add(packDir > 0 ? 'anim-pack-in-next' : 'anim-pack-in-prev');
      }

      el.querySelector('.pack-peek.is-prev').addEventListener('click', () => this._cyclePack(-1));
      el.querySelector('.pack-peek.is-next').addEventListener('click', () => this._cyclePack(1));

      const swipeArea = el.querySelector('#packSwipeArea');
      let packSwiped = false;
      this.app.bindSwipe(swipeArea, {
        onLeft: () => { packSwiped = true; this._cyclePack(1); },
        onRight: () => { packSwiped = true; this._cyclePack(-1); },
      });

      const foil = el.querySelector('#heroPackFoil');
      if (foil) {
        foil.addEventListener('click', () => {
          if (packSwiped) { packSwiped = false; return; }
          this._enterPackWheel();
        });
        foil.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            this._enterPackWheel();
          }
        });
      }
    }

    // ---------- STAGE 2: 7-Pack 3D Carousel Ring + Custom Pack Back Flip + Deliberate Slide-to-Rip ----------
    _renderPackWheelStage(container) {
      const s = this.app.state;
      const cur = this.selectedPack;
      const canOpenFree = s.packs >= 1;
      const canBuyDust = s.stardust >= 100;
      const canOpenAny = canOpenFree || canBuyDust;
      const costBadgeText = canOpenFree
        ? `${s.packs} Free Pack${s.packs > 1 ? 's' : ''} Available`
        : canBuyDust
          ? '100 Dust to Rip'
          : 'Need 100 Dust or +1 Gift';
      const tearPrompt = canOpenFree
        ? `SLIDE SEAL → TO RIP (${s.packs} FREE)`
        : canBuyDust
          ? 'SLIDE SEAL → TO RIP (100 DUST)'
          : 'CLAIM +1 GIFT OR EARN 100 DUST';

      const packSlotsHtml = Array.from({ length: WHEEL_COUNT }, (_, idx) => {
        const isBack = Boolean(this.wheelFlipped[idx]);
        const isLuckyReversed = idx === this.reversedSlot;
        return `
          <div class="wheel-pack-slot ${idx === this.wheelIdx ? 'is-center-pack' : ''} ${isBack ? 'is-back-shown' : ''}" data-wheel-idx="${idx}">
            <div class="wp-ambient-glow"></div>
            <div class="wp-emerging-cards" data-role="emerging-cards" aria-hidden="true">
              <div class="wpec-card c3"></div>
              <div class="wpec-card c2"></div>
              <div class="wpec-card c1">${Art.renderCardBackSVG()}</div>
            </div>
            <div class="wp-core-flare" data-role="core-flare"></div>

            <div class="wp-card-3d" data-role="pack-3d">
              <div class="wp-face wp-face-front">
                <div class="wp-top-cap" data-role="top-cap-front">${Art.renderPackArtSVG(cur)}</div>
                <div class="wp-pouch-body" data-role="pouch-front">${Art.renderPackArtSVG(cur)}</div>
                <div class="wp-holo-sheen"></div>
              </div>
              <div class="wp-face wp-face-back">
                <div class="wp-top-cap" data-role="top-cap-back">${Art.renderPackBackSVG(cur, idx + 1)}</div>
                <div class="wp-pouch-body" data-role="pouch-back">${Art.renderPackBackSVG(cur, idx + 1)}</div>
                <div class="wp-holo-sheen"></div>
              </div>
            </div>

            <div class="wp-serial-tag">
              <span>#${String(idx + 1).padStart(2, '0')}</span>
              ${isLuckyReversed ? '<em>✦ Reversed</em>' : ''}
            </div>
          </div>
        `;
      }).join('');

      const el = document.createElement('section');
      el.className = `pack-wheel-stage ${this._wheelEntering ? 'anim-wheel-enter' : ''}`;
      this._wheelEntering = false;
      el.innerHTML = `
        <div class="wheel-top-bar">
          <button class="btn btn-ghost btn-sm" id="wheelBackBtn" type="button">← Sets</button>
          <div class="wheel-heading">
            <strong id="wheelPackTitle">${cur.name} · Pack #0${this.wheelIdx + 1}</strong>
            <span id="wheelSideNote">${this.wheelFlipped[this.wheelIdx] ? 'Inspecting Custom Back Art · Tap pack to flip' : 'Swipe ring to pick a pack · Tap pack to see back art'}</span>
          </div>
          <span class="wheel-cost-pill ${canOpenFree ? 'is-free' : canBuyDust ? 'is-dust' : 'is-short'}">${costBadgeText}</span>
        </div>

        <div class="pack-wheel-viewport" id="packWheelViewport">
          <div class="pack-wheel-ring" id="packWheelRing">
            ${packSlotsHtml}
          </div>

          <!-- Overlay Slide-to-Rip Laser Guide anchored strictly to the active center pack's top seam -->
          <div class="wheel-tear-overlay ${!canOpenAny ? 'is-disabled' : ''}" id="wheelTearTrack" title="${canOpenAny ? 'Press and slide across the seal to rip open this pack' : 'Need a free pack or 100 Dust'}">
            <div class="wt-track-bg">
              <div class="wt-cut-fill" id="wheelTearFill"></div>
              <span class="wt-dashed-line"></span>
              <span class="wt-label" id="wheelTearLabel">${tearPrompt}</span>
            </div>
            <div class="wt-handle" id="wheelTearHandle" aria-hidden="true">✂</div>
            <div class="wt-sparks-host" id="wheelSparksHost"></div>
          </div>
        </div>

        <div class="wheel-bottom-bar">
          <div class="wheel-ring-pips" id="wheelRingPips">
            ${Array.from({ length: WHEEL_COUNT }, (_, idx) => `<span class="wr-pip ${idx === this.wheelIdx ? 'is-active' : ''} ${idx === this.reversedSlot ? 'is-reversed-pip' : ''}"></span>`).join('')}
          </div>
          <div class="wheel-gesture-legend">
            <span><strong>↔ Drag Ring</strong> Choose Pack #01–#07</span>
            <span class="wgl-sep">·</span>
            <span><strong>↻ Tap Pack</strong> Flip Front / Back Art</span>
            <span class="wgl-sep">·</span>
            <span><strong>✂ Slide Seal →</strong> Rip Open</span>
          </div>
        </div>
      `;

      container.appendChild(el);

      el.querySelector('#wheelBackBtn').addEventListener('click', () => {
        if (this.isTearing) return;
        SFX.playClick();
        this.stage = 'carousel';
        this.render(this.container);
      });

      const slotEls = Array.from(el.querySelectorAll('.wheel-pack-slot'));
      const pipEls = Array.from(el.querySelectorAll('.wr-pip'));
      const titleEl = el.querySelector('#wheelPackTitle');
      const noteEl = el.querySelector('#wheelSideNote');
      const tearTrack = el.querySelector('#wheelTearTrack');
      const tearFill = el.querySelector('#wheelTearFill');
      const tearHandle = el.querySelector('#wheelTearHandle');
      const tearLabel = el.querySelector('#wheelTearLabel');
      const sparksHost = el.querySelector('#wheelSparksHost');

      // Continuous 3D cylindrical ring positioning
      let floatIdx = this.wheelIdx;
      const isMobile = () => window.innerWidth <= 640;

      const updateHudText = () => {
        if (titleEl) {
          const revTag = this.wheelIdx === this.reversedSlot ? ' ✦' : '';
          titleEl.textContent = `${cur.name} · Pack #0${this.wheelIdx + 1}${revTag}`;
        }
        if (noteEl) {
          noteEl.textContent = this.wheelFlipped[this.wheelIdx]
            ? 'Showing Custom Back Art · Tap pack to flip front'
            : 'Swipe ring to pick a pack · Tap pack to view back art';
        }
        pipEls.forEach((p, idx) => p.classList.toggle('is-active', idx === this.wheelIdx));
      };

      const layoutWheel = (virtualCenter, animate = false) => {
        const mob = isMobile();
        const radiusX = mob ? 142 : 250;
        const depthZ = mob ? 135 : 195;

        slotEls.forEach((slotEl, idx) => {
          let diff = idx - virtualCenter;
          while (diff > WHEEL_COUNT / 2) diff -= WHEEL_COUNT;
          while (diff < -WHEEL_COUNT / 2) diff += WHEEL_COUNT;

          const angleRad = (diff / WHEEL_COUNT) * Math.PI * 1.55;
          const x = Math.sin(angleRad) * radiusX;
          const z = (Math.cos(angleRad) - 1) * depthZ;
          const rotY = -diff * (mob ? 24 : 28);
          const absD = Math.abs(diff);
          const sc = Math.max(0.62, 1 - absD * (mob ? 0.14 : 0.12));
          const bright = Math.max(0.54, 1 - absD * 0.16);
          const zIdx = Math.round(50 - absD * 12);

          slotEl.style.transition = animate
            ? 'transform 0.36s cubic-bezier(.22,1,.36,1), opacity 0.28s ease'
            : 'none';
          slotEl.style.transform = `translate3d(${x.toFixed(1)}px, ${(absD * 6).toFixed(1)}px, ${z.toFixed(1)}px) rotateY(${rotY.toFixed(1)}deg) scale(${sc.toFixed(3)})`;
          slotEl.style.opacity = '1';
          slotEl.style.setProperty('--pack-bright', bright.toFixed(2));
          slotEl.style.zIndex = String(zIdx);
          slotEl.classList.toggle('is-center-pack', Math.round((virtualCenter % WHEEL_COUNT + WHEEL_COUNT) % WHEEL_COUNT) === idx && absD < 0.35);
        });
      };

      layoutWheel(floatIdx, false);

      const snapToIdx = (targetIdx) => {
        const n = WHEEL_COUNT;
        this.wheelIdx = ((targetIdx % n) + n) % n;
        floatIdx = this.wheelIdx;
        layoutWheel(floatIdx, true);
        updateHudText();
      };

      // Flip the active center pack 180° in 3D between Front Cover Art and Custom Pack Back Art
      const toggleCenterPackFlip = () => {
        if (this.isTearing) return;
        SFX.playCardFlip();
        const idx = this.wheelIdx;
        const nextBack = !this.wheelFlipped[idx];
        this.wheelFlipped[idx] = nextBack;
        const activeSlot = slotEls[idx];
        if (activeSlot) {
          activeSlot.classList.toggle('is-back-shown', nextBack);
          activeSlot.classList.remove('anim-pack-flip-pop');
          void activeSlot.offsetWidth;
          activeSlot.classList.add('anim-pack-flip-pop');
        }
        updateHudText();
      };

      // Wheel 3D spin drag + tap flanking pack to select + tap center pack to flip Front/Back
      const viewport = el.querySelector('#packWheelViewport');
      let wheelDrag = false;
      let wStartX = 0;
      let wStartY = 0;
      let wMaxMove = 0;
      let wBaseFloat = 0;
      let downTarget = null;

      viewport.addEventListener('pointerdown', (e) => {
        if (this.isTearing) return;
        if (e.target.closest('#wheelTearTrack')) return;
        wheelDrag = true;
        wStartX = e.clientX;
        wStartY = e.clientY;
        wMaxMove = 0;
        wBaseFloat = this.wheelIdx;
        downTarget = e.target;
        viewport.setPointerCapture?.(e.pointerId);
      });

      viewport.addEventListener('pointermove', (e) => {
        if (!wheelDrag || this.isTearing) return;
        const dx = e.clientX - wStartX;
        const dy = e.clientY - wStartY;
        wMaxMove = Math.max(wMaxMove, Math.hypot(dx, dy));
        if (wMaxMove > 8) {
          const stepPx = isMobile() ? 105 : 145;
          floatIdx = wBaseFloat - dx / stepPx;
          layoutWheel(floatIdx, false);
        }
      });

      const endWheelPointer = (isCancel = false) => {
        if (!wheelDrag) return;
        wheelDrag = false;
        if (!isCancel && wMaxMove < 12) {
          const tappedSlot = downTarget && downTarget.closest && downTarget.closest('.wheel-pack-slot');
          if (tappedSlot) {
            const tappedIdx = Number(tappedSlot.dataset.wheelIdx);
            if (tappedIdx === this.wheelIdx) {
              toggleCenterPackFlip();
              return;
            }
            SFX.playClick();
            snapToIdx(tappedIdx);
            return;
          }
        }
        const nearest = Math.round(floatIdx);
        const normNearest = ((nearest % WHEEL_COUNT) + WHEEL_COUNT) % WHEEL_COUNT;
        if (normNearest !== this.wheelIdx) SFX.playClick();
        snapToIdx(normNearest);
      };
      viewport.addEventListener('pointerup', () => endWheelPointer(false));
      viewport.addEventListener('pointercancel', () => endWheelPointer(true));

      // Deliberate Slide-to-Rip Tear Track (requires >= 72% drag — NEVER opens on accidental tap!)
      const spawnRipSparks = (accentColor) => {
        if (!sparksHost) return;
        sparksHost.innerHTML = '';
        for (let i = 0; i < 20; i++) {
          const sp = document.createElement('span');
          sp.className = 'wt-foil-spark';
          const ang = (-155 + (i / 19) * 130) * (Math.PI / 180);
          const dist = 42 + (i % 5) * 24;
          sp.style.setProperty('--sx', `${(Math.cos(ang) * dist).toFixed(1)}px`);
          sp.style.setProperty('--sy', `${(Math.sin(ang) * dist - 18).toFixed(1)}px`);
          sp.style.setProperty('--sr', `${((i % 2 ? 1 : -1) * (90 + i * 19))}deg`);
          sp.style.background = i % 3 === 0 ? '#FFF9E2' : i % 2 === 0 ? accentColor : '#F5CE62';
          sp.style.left = `${10 + (i / 20) * 80}%`;
          sparksHost.appendChild(sp);
        }
      };

      const executeDramaticRip = () => {
        if (this.isTearing) return;
        const mode = canOpenFree ? 'free' : 'dust';
        if (!this._commitPackPull(mode)) return;
        this.isTearing = true;

        const activeSlot = slotEls[this.wheelIdx];
        const maxTier = this.currentPull ? this.currentPull.maxRarity : 2;
        const flareColor = maxTier >= 5
          ? '#F7D154'
          : maxTier === 4
            ? '#C48AF7'
            : maxTier === 3
              ? '#63AEF7'
              : '#E8CFA0';

        if (tearFill) tearFill.style.width = '100%';
        if (tearHandle) tearHandle.style.left = 'calc(100% - 28px)';
        tearTrack.classList.add('is-ripped-open');
        spawnRipSparks(flareColor);

        if (activeSlot) {
          activeSlot.style.setProperty('--rip-flare', flareColor);
          activeSlot.classList.add('is-ripping-pack');
        }
        el.classList.add('is-pack-opening-active');

        SFX.playTear();
        if (maxTier >= 4) {
          setTimeout(() => SFX.playRarityChime(maxTier), 240);
        }

        this._revealEntering = true;
        setTimeout(() => {
          this.isTearing = false;
          this.stage = 'reveal';
          this.render(this.container);
        }, 760);
      };

      let tearingDrag = false;
      let tStartX = 0;
      let tProgress = 0;

      const setTearVisual = (p) => {
        const clamped = Math.max(0, Math.min(1, p));
        if (tearFill) tearFill.style.width = `${(clamped * 100).toFixed(1)}%`;
        if (tearHandle) tearHandle.style.left = `calc(${(clamped * 100).toFixed(1)}% - ${Math.round(clamped * 28)}px)`;
        const activeSlot = slotEls[this.wheelIdx];
        if (activeSlot) {
          activeSlot.querySelectorAll('.wp-top-cap').forEach(cap => {
            cap.style.transform = clamped > 0.02
              ? `translateY(${(-clamped * 7).toFixed(1)}px) rotate(${(clamped * 10).toFixed(1)}deg)`
              : '';
          });
        }
      };

      tearTrack.addEventListener('pointerdown', (e) => {
        if (!canOpenAny || this.isTearing) return;
        e.stopPropagation();
        tearingDrag = true;
        tStartX = e.clientX;
        tProgress = 0;
        tearTrack.classList.add('is-slicing');
        tearTrack.setPointerCapture?.(e.pointerId);
      });

      tearTrack.addEventListener('pointermove', (e) => {
        if (!tearingDrag || this.isTearing) return;
        const rect = tearTrack.getBoundingClientRect();
        const span = Math.max(120, rect.width - 36);
        tProgress = Math.max(0, Math.min(1, (e.clientX - tStartX) / span));
        setTearVisual(tProgress);
        if (tProgress >= 0.72) {
          tearingDrag = false;
          tearTrack.classList.remove('is-slicing');
          executeDramaticRip();
        }
      });

      const cancelOrSpringBackTear = () => {
        if (!tearingDrag) return;
        tearingDrag = false;
        tearTrack.classList.remove('is-slicing');
        if (this.isTearing) return;
        const wasTap = tProgress < 0.12;
        tProgress = 0;
        setTearVisual(0);
        if (wasTap && canOpenAny) {
          // Gentle visual guide showing how to slide — zero accidental pack spend!
          SFX.playClick();
          tearTrack.classList.remove('anim-slide-nudge');
          void tearTrack.offsetWidth;
          tearTrack.classList.add('anim-slide-nudge');
          if (tearLabel) {
            const prevTxt = tearLabel.textContent;
            tearLabel.textContent = 'SLIDE ALL THE WAY → TO OPEN';
            setTimeout(() => { if (tearLabel) tearLabel.textContent = prevTxt; }, 1400);
          }
        }
      };

      tearTrack.addEventListener('pointerup', cancelOrSpringBackTear);
      tearTrack.addEventListener('pointercancel', cancelOrSpringBackTear);
    }

    _commitPackPull(paymentMode) {
      const s = this.app.state;
      if (paymentMode === 'free') {
        if ((s.packs || 0) < 1) return false;
        s.packs -= 1;
      } else {
        if ((s.stardust || 0) < 100) return false;
        s.stardust -= 100;
      }
      s.packPoints += 15;
      s.totalPacksOpened = (s.totalPacksOpened || 0) + 1;

      const result = CD.openBoosterPack(this.selectedPack.id, s.pityEx, s.pityStar);
      if (Art.preloadArtKeys) {
        Art.preloadArtKeys(result.cards.map(c => c && c.artKey));
      }
      s.pityEx = result.newPityEx;
      s.pityStar = result.newPityStar;

      let bonusDust = 0;
      const items = result.cards.map(card => {
        const prev = s.collection[card.id] || 0;
        const isNew = prev === 0;
        s.collection[card.id] = prev + 1;
        const dustEarned = isNew ? 0 : CD.RARITIES[card.rarityTier].dustValue;
        bonusDust += dustEarned;
        return { card, isNew, dustEarned, revealed: false };
      });
      s.stardust += bonusDust;

      this.currentPull = {
        packId: this.selectedPack.id,
        packSerial: this.wheelIdx + 1,
        items,
        isGodPack: result.isGodPack,
        godRoll: result.godRoll,
        bonusDust,
        maxRarity: Math.max(...items.map(i => i.card.rarityTier)),
      };
      this.revealIndex = 0;
      this.app.saveState();
      this.app.updateHeaderHUD();
      return true;
    }

    _buildRevealInfoHtml(card) {
      const isItem = card.cardType === 'item';
      const rar = CD.RARITIES[card.rarityTier] || CD.RARITIES[1];
      const aff = CD.AFFINITIES[card.affinity] || CD.AFFINITIES.martial;
      const arch = CE.ARCHETYPES[card.archetype] || CE.ARCHETYPES.tempo;
      const cost = CE.getBaseCost(card);
      const cp = CD.computeCardPower(card, 0);

      let statsHtml = '';
      let kitsHtml = '';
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
        statsHtml = `<div class="bcp-item-chips">${chips.join('')}</div>`;
        const grantSlot = up.grantSlotId ? CE.KIT_SLOTS[up.grantSlotId] : null;
        if (grantSlot) {
          kitsHtml = `
            <div class="bcp-kit-list">
              <div class="bcp-sec-label">Grants Move (+8/+12 if full)</div>
              <div class="bcp-kit-card tone-${grantSlot.tone}">
                <div class="bcp-kit-head">
                  <span class="ability-trigger">+⚡${grantSlot.cost || 1} · ${grantSlot.targetType === 'ally' ? 'ALLY' : 'ENEMY'}</span>
                  <strong>${grantSlot.icon} ${grantSlot.name}</strong>
                </div>
                <p>${grantSlot.full}</p>
              </div>
            </div>
          `;
        }
      } else {
        const st = CD.getScaledStats(card, 0);
        statsHtml = `
          <div class="bcp-stat-grid">
            <div><span>HP</span><strong>${st.hp}</strong></div>
            <div><span>ATK</span><strong>${st.atk}</strong></div>
            <div><span>DEF</span><strong>${st.def}</strong></div>
            <div><span>SPD</span><strong>${st.spd}</strong></div>
          </div>
        `;
        const kitIds = (card.kit || ['atk_strike', 'play_war_cry']).slice();
        kitsHtml = `
          <div class="bcp-kit-list">
            <div class="bcp-sec-label">Moves (${kitIds.length}/4) · ${cp} CP</div>
            ${kitIds.map(slId => {
              const sl = CE.KIT_SLOTS[slId];
              if (!sl) return '';
              return `
                <div class="bcp-kit-card tone-${sl.tone}">
                  <div class="bcp-kit-head">
                    <span class="ability-trigger">⚡${sl.cost || 1} · ${sl.targetType === 'ally' ? 'ALLY' : 'ENEMY'}</span>
                    <strong>${sl.icon} ${sl.name}</strong>
                  </div>
                  <p>${sl.full}</p>
                </div>
              `;
            }).join('')}
          </div>
        `;
      }

      return `
        <div class="bcp-badges">
          <span class="rarity-pill" style="color:${rar.color}">${rar.symbol} ${rar.label}</span>
          <span class="aff-pill" style="background:${arch.soft}; color:${arch.color}">${isItem ? '⚙' : arch.icon} ${isItem ? 'Gear' : arch.shortLabel}</span>
          <span class="aff-pill" style="background:${aff.soft}; color:${aff.color}">${Art.renderAffinityIconSVG(card.affinity, 12)} ${aff.label}</span>
          <span class="cost-badge-inline">⚡${cost}</span>
        </div>
        <h3 class="bcp-title">${isItem ? `${card.icon || '⚙'} ` : ''}${card.name}</h3>
        <p class="bcp-flavor">“${card.flavor}”</p>
        ${statsHtml}
        ${kitsHtml}
      `;
    }

    // ---------- STAGE 3: Polished 3D Lift-Flip Card Reveal ----------
    _renderRevealStage(container) {
      const pull = this.currentPull;
      const item = pull.items[this.revealIndex];
      const remaining = pull.items.length - this.revealIndex;

      const el = document.createElement('section');
      el.className = 'reveal-stage';
      el.innerHTML = `
        ${pull.isGodPack ? `<div class="god-pack-banner">✦ GOD PACK (d100=${pull.godRoll}) ✦</div>` : ''}
        <div class="reveal-top-meta">
          <span class="rev-count">Card ${this.revealIndex + 1} / ${pull.items.length}</span>
          <span class="swipe-hint">${item.revealed ? (remaining > 1 ? 'Tap or swipe for next →' : 'Tap for Summary →') : 'Tap or swipe to flip open'}</span>
          <button class="btn btn-ghost btn-sm" id="skipAllBtn" type="button">Reveal All</button>
        </div>

        <div class="reveal-desktop-wrap">
          <div class="reveal-stack-area" id="revealStackArea"></div>
          <aside class="reveal-info-panel ${item.revealed ? 'is-visible' : ''}" id="revealInfoPanel">${this._buildRevealInfoHtml(item.card)}</aside>
        </div>

        <div class="reveal-progress-dots">
          ${pull.items.map((it, idx) => `<span class="rev-dot ${idx === this.revealIndex ? 'is-active' : ''}" style="${idx <= this.revealIndex && it.revealed ? `background:${CD.RARITIES[it.card.rarityTier].color}` : ''}"></span>`).join('')}
        </div>
      `;

      container.appendChild(el);
      const area = el.querySelector('#revealStackArea');
      const infoPanel = el.querySelector('#revealInfoPanel');
      const deck = document.createElement('div');
      deck.className = 'reveal-stack-deck';
      const underCount = Math.min(4, Math.max(0, remaining - 1));
      for (let u = underCount; u >= 1; u--) {
        const back = document.createElement('div');
        back.className = 'reveal-stack-under';
        back.style.transform = `translate3d(${u * 5}px, ${u * 4}px, 0) rotate(${u * 1.5}deg)`;
        back.style.zIndex = String(10 - u);
        back.innerHTML = Art.renderCardBackSVG();
        deck.appendChild(back);
      }

      const cardEl = CR.createCardElement(item.card, {
        variant: 'inspect',
        isNew: item.isNew,
        faceDown: !item.revealed,
        tilt: true,
      });
      cardEl.classList.add('reveal-hero-card');
      cardEl.style.position = 'relative';
      cardEl.style.zIndex = '12';
      if (this._revealEntering) {
        this._revealEntering = false;
        cardEl.classList.add('anim-stack-rise');
      }
      if (item.card.rarityTier >= 4) {
        cardEl.classList.add('has-rare-edge');
        cardEl.style.setProperty('--edge-glow', CD.RARITIES[item.card.rarityTier].accent);
      }

      let advancing = false;
      let flipping = false;
      const advance = async (swipeDir = -1) => {
        if (advancing || flipping) return;
        advancing = true;
        const anim = cardEl.animate([
          { transform: cardEl.style.transform || 'translate3d(0,0,0) rotate(0deg) scale(1)', opacity: 1 },
          { transform: `translate3d(${swipeDir * 128}%, -24px, 0) rotate(${swipeDir * 16}deg) scale(0.94)`, opacity: 0 },
        ], { duration: 220, easing: 'cubic-bezier(.32,0,.18,1)', fill: 'forwards' });
        await Promise.race([
          anim.finished.catch(() => {}),
          new Promise(r => setTimeout(r, 280)),
        ]);
        this._revealEntering = true;
        if (this.revealIndex < pull.items.length - 1) {
          this.revealIndex++;
          this.render(this.container);
        } else {
          this.stage = 'summary';
          this.render(this.container);
        }
      };

      const spawnRevealSparkles = (tier) => {
        const rar = CD.RARITIES[tier] || CD.RARITIES[1];
        const count = tier >= 5 ? 18 : tier === 4 ? 12 : tier === 3 ? 8 : 0;
        if (tier >= 2) {
          const burst = document.createElement('div');
          burst.className = `reveal-flip-burst tier-${tier}`;
          burst.style.setProperty('--burst-color', rar.accent || '#D9AE42');
          deck.appendChild(burst);
          setTimeout(() => burst.remove(), 650);
        }
        for (let i = 0; i < count; i++) {
          const mote = document.createElement('span');
          mote.className = 'reveal-star-mote';
          const ang = (i / count) * Math.PI * 2;
          const rad = 115 + (i % 3) * 38;
          mote.style.setProperty('--mx-end', `${(Math.cos(ang) * rad).toFixed(1)}px`);
          mote.style.setProperty('--my-end', `${(Math.sin(ang) * rad).toFixed(1)}px`);
          mote.style.color = i % 2 === 0 ? '#FFF7D6' : (rar.accent || '#F5CE62');
          mote.textContent = i % 3 === 0 ? '✦' : '★';
          deck.appendChild(mote);
          setTimeout(() => mote.remove(), 720);
        }
      };

      const flipOrNext = () => {
        if (advancing || flipping) return;
        if (!item.revealed) {
          flipping = true;
          item.revealed = true;
          cardEl.classList.remove('anim-stack-rise');
          cardEl.classList.add('anim-reveal-lift-flip');
          cardEl.classList.remove('is-face-down');
          cardEl.classList.add('is-revealed');
          SFX.playCardFlip();

          setTimeout(() => {
            SFX.playRarityChime(item.card.rarityTier);
            spawnRevealSparkles(item.card.rarityTier);
            if (infoPanel) infoPanel.classList.add('is-visible');
            const dot = el.querySelectorAll('.rev-dot')[this.revealIndex];
            if (dot) dot.style.background = CD.RARITIES[item.card.rarityTier].color;
          }, 220);

          setTimeout(() => {
            flipping = false;
            cardEl.classList.remove('anim-reveal-lift-flip');
          }, 490);

          const hint = el.querySelector('.swipe-hint');
          if (hint) hint.textContent = remaining > 1 ? 'Tap or swipe for next →' : 'Tap for Summary →';
        } else {
          advance(-1);
        }
      };

      cardEl.addEventListener('click', flipOrNext);
      this.app.bindSwipe(area, {
        onLeft: () => {
          if (advancing || flipping) return;
          if (!item.revealed) { flipOrNext(); return; }
          advance(-1);
        },
        onRight: () => {
          if (advancing || flipping) return;
          if (!item.revealed) { flipOrNext(); return; }
          if (this.revealIndex > 0) {
            this._revealEntering = true;
            this.revealIndex--;
            this.render(this.container);
          }
        },
        onUp: () => {
          if (advancing || flipping) return;
          if (!item.revealed) { flipOrNext(); return; }
          advance(1);
        },
        onDrag: (dx) => {
          if (advancing || flipping || !item.revealed) return;
          cardEl.style.transform = `translate3d(${dx * 0.45}px, 0, 0) rotate(${dx * 0.04}deg)`;
        },
        onRelease: () => {
          if (!advancing && !flipping && item.revealed) cardEl.style.transform = '';
        },
      });

      deck.appendChild(cardEl);
      area.appendChild(deck);

      el.querySelector('#skipAllBtn').addEventListener('click', () => {
        if (advancing) return;
        pull.items.forEach(i => (i.revealed = true));
        SFX.playRarityChime(pull.maxRarity);
        this.stage = 'summary';
        this.render(this.container);
      });
    }

    // ---------- STAGE 4: Pull Summary (Safe Return to Wheel — Zero Accidental Spend!) ----------
    _renderSummaryStage(container) {
      const pull = this.currentPull;
      const s = this.app.state;

      const el = document.createElement('section');
      el.className = 'pull-summary-stage';
      el.innerHTML = `
        ${pull.isGodPack ? `<div class="god-pack-banner">✦ GOD PACK (d100=${pull.godRoll}) ✦</div>` : ''}
        <div class="summary-top">
          <h2>Added to Binder ${pull.packSerial ? `<span class="summary-pack-num">· Pack #0${pull.packSerial}</span>` : ''}</h2>
          <span class="reward-pill">+${pull.bonusDust} Dust · +15 pts</span>
        </div>

        <div class="summary-grid" id="summaryGrid"></div>

        <div class="summary-actions">
          <button class="btn ${s.packs >= 1 ? 'btn-primary' : 'btn-gold'} btn-lg" id="openNextBtn" type="button">
            ${s.packs >= 1 ? `Pick Next Pack (${s.packs} Free) →` : 'Pick Next Pack (100 Dust) →'}
          </button>
        </div>
      `;

      container.appendChild(el);
      const grid = el.querySelector('#summaryGrid');
      const pulledList = pull.items.map(i => i.card);
      pull.items.forEach((it, idx) => {
        const slot = document.createElement('div');
        slot.className = 'summary-card-slot anim-summary-deal';
        slot.style.animationDelay = `${idx * 65}ms`;
        slot.appendChild(CR.createCardElement(it.card, {
          variant: 'grid',
          isNew: it.isNew,
          onClick: () => this.app.openInspectModal(it.card, pulledList),
        }));
        const cap = document.createElement('span');
        cap.className = 'summary-card-cap';
        cap.textContent = it.isNew ? '✦ New in Binder' : `+${it.dustEarned} Dust`;
        slot.appendChild(cap);
        grid.appendChild(slot);
      });

      // Takes player to the 7-Pack Selection Wheel rather than immediately deducting Dust on 1 click!
      el.querySelector('#openNextBtn').addEventListener('click', () => {
        this._enterPackWheel();
      });
    }
  }

  global.GachaController = GachaController;
})(typeof window !== 'undefined' ? window : globalThis);
