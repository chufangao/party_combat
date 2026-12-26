/* =================================================================
   Pocket Arena — 10v10 Deck Duel & Generalized 4-Slot Kit Engine
   Archetypes: Venom Catalyst · Fortress Slam · Arcane Storm
               Crit Blender · Burn Detonate · Immortal Drain
   Card Kits:  Up to 4 generalized slots (1 ATK + PLAY + TRIGGER + ULT)
   Economy:    10-card deck vs 10-card deck, Hand Flush, Pitch 1×/turn,
               Pin/Retain 1 card, First to 3★ KOs!
   RNG:        100% dice-based via rollDie(sides) & roll2d6().
   ================================================================= */
(function (global) {
  'use strict';

  function clip(x, aMin, aMax) {
    if (aMin != null && x < aMin) return aMin;
    if (aMax != null && x > aMax) return aMax;
    return x;
  }
  function deepcopy(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  // ---------- Sole Gameplay RNG Primitives ----------
  function rollDie(sides = 6) {
    return 1 + Math.floor(Math.random() * Math.max(1, sides));
  }
  function roll2d6() {
    const d1 = rollDie(6);
    const d2 = rollDie(6);
    return { d1, d2, total: d1 + d2 };
  }
  function shuffleWithDice(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = rollDie(i + 1) - 1;
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  // ---------- Affinity Weakness Matrix (1.5× DMG) ----------
  const WEAKNESS_MAP = {
    martial:  'venom',
    arcane:   'martial',
    venom:    'arcane',
    radiant:  'infernal',
    infernal: 'radiant',
    colossal: 'draconic',
    draconic: 'colossal',
  };
  function isSuperEffective(atkAffinity, defAffinity) {
    return WEAKNESS_MAP[defAffinity] === atkAffinity;
  }

  // ---------- 6 YouTube-Thumbnail-Hype Archetypes ----------
  const ARCHETYPES = {
    venom:   { key: 'venom',   label: 'Venom Catalyst', shortLabel: 'Venom',   icon: '☠',  color: '#2E7A56', soft: '#DCECE4', pitch: 'Stack Poison → ×2 Catalyst → Plague Detonate' },
    bastion: { key: 'bastion', label: 'Fortress Slam',  shortLabel: 'Bastion', icon: '⛨',  color: '#2B5B9E', soft: '#DDE6F2', pitch: 'Barricade Shield → ×2 Entrench → Body Slam' },
    storm:   { key: 'storm',   label: 'Arcane Storm',   shortLabel: 'Storm',   icon: '⚡',  color: '#6E427A', soft: '#ECE2F2', pitch: 'Draw +2 & Mana Surge → Storm Conduit → Overdrive' },
    tempo:   { key: 'tempo',   label: 'Crit Blender',   shortLabel: 'Tempo',   icon: '⚔',  color: '#C43E2F', soft: '#F4DFDC', pitch: 'Multi-Hit Flurry + Mark + Loaded Dice → Blade Tempest' },
    inferno: { key: 'inferno', label: 'Burn Detonate',  shortLabel: 'Inferno', icon: '🔥', color: '#B8441E', soft: '#F6E2D8', pitch: 'Stack Burn + Berserk Fury → Combust Supernova' },
    eclipse: { key: 'eclipse', label: 'Immortal Drain', shortLabel: 'Eclipse', icon: '🩸', color: '#8E2430', soft: '#F0DADF', pitch: 'Soul Siphon + Overheal→Shield → Eclipse Harvest' },
  };
  const ARCHETYPE_LIST = Object.values(ARCHETYPES);

  // ---------- Energy Costs & Resonance Discount ----------
  function getBaseCost(cardOrTier) {
    if (typeof cardOrTier === 'object' && cardOrTier !== null) {
      if (cardOrTier.cardType === 'item') return cardOrTier.cost || 1;
      const tier = cardOrTier.rarityTier || 1;
      if (tier <= 1) return 1;
      if (tier <= 3) return 2;
      return 3;
    }
    if (cardOrTier <= 1) return 1;
    if (cardOrTier <= 3) return 2;
    return 3;
  }
  function getEffectiveCost(cardOrTier, friendlySlots = []) {
    const base = getBaseCost(cardOrTier);
    const aff = typeof cardOrTier === 'object' && cardOrTier !== null ? cardOrTier.affinity : null;
    if (!aff) return base;
    const hasMatch = friendlySlots.some(u => u && u.hp > 0 && u.affinity === aff);
    return hasMatch ? Math.max(1, base - 1) : base;
  }
  function rollFateEnergyDie() {
    const die = rollDie(6);
    const bonus = die >= 5 ? 1 : 0;
    return { die, bonus, total: 3 + bonus };
  }

  // ---------- Clean 2d6 Attack Roll Brackets ----------
  function eval2d6(total, highCrit = false) {
    const critMin = highCrit ? 10 : 11;
    if (total === 2)      return { mult: 0.50, label: 'FUMBLE',   tone: 'fumble', isCrit: false, isFumble: true };
    if (total <= 5)       return { mult: 0.80, label: 'WEAK HIT', tone: 'weak',   isCrit: false, isFumble: false };
    if (total <= 8)       return { mult: 1.00, label: 'SOLID',    tone: '',       isCrit: false, isFumble: false };
    if (total < critMin)  return { mult: 1.25, label: 'STRONG',   tone: 'strong', isCrit: false, isFumble: false };
    return                       { mult: 1.50, label: 'CRITICAL', tone: 'crit',   isCrit: true,  isFumble: false };
  }

  // ---------- Generalized 4-Slot Kit Module Library ----------
  // Each card carries 2 (T1), 3 (T2–3), or 4 (T4–6) generalized slots.
  // Slot 0 is ALWAYS an ATK slot (takes 1 slot).
  const KIT_SLOTS = {
    // ===== ATK SLOTS (Slot 1 — every attack takes 1 slot) =====
    atk_strike:      { id: 'atk_strike',      kind: 'ATK', archetype: 'tempo',   icon: '⚔',  name: 'Quick Strike',   short: '1× 100% ATK',                 full: 'Reliable single physical strike for 100% ATK.',                          tone: 'atk',    mult: 1.00, hits: 1, isMagic: false },
    atk_twin:        { id: 'atk_twin',        kind: 'ATK', archetype: 'tempo',   icon: '⚔',  name: 'Twin Slash',     short: '2× 62% ATK',                  full: 'Strikes TWICE for 62% ATK each — scales massively with flat ATK buffs!', tone: 'atk',    mult: 0.62, hits: 2, isMagic: false },
    atk_flurry:      { id: 'atk_flurry',      kind: 'ATK', archetype: 'tempo',   icon: '⚔',  name: 'Blade Flurry',   short: '3× 48% ATK',                  full: 'Unleashes 3 rapid hits for 48% ATK each — shreds shields & triggers!',   tone: 'crit',   mult: 0.48, hits: 3, isMagic: false },
    atk_execute:     { id: 'atk_execute',     kind: 'ATK', archetype: 'tempo',   icon: '⚔',  name: 'Reaper’s Edge',  short: '102% (×1.6 <50% HP)',         full: 'Deals 102% ATK, jumping to ×1.6 damage if target is below 50% HP.',      tone: 'crit',   mult: 1.02, hits: 1, isMagic: false, executeMult: 1.60 },
    atk_venom:       { id: 'atk_venom',       kind: 'ATK', archetype: 'venom',   icon: '☠',  name: 'Venom Fang',     short: '84% +4 Poison',               full: 'Physical bite dealing 84% ATK and stacking +4 Poison on target.',        tone: 'poison', mult: 0.84, hits: 1, isMagic: false, poisonAdd: 4 },
    atk_plague_bolt: { id: 'atk_plague_bolt', kind: 'ATK', archetype: 'venom',   icon: '☠',  name: 'Plague Bolt',    short: '85% +3/+2 PSN splash',        full: 'Arcane toxin bolt: +3 Poison on target and +2 Poison to adjacent foes.', tone: 'poison', mult: 0.85, hits: 1, isMagic: true,  poisonAdd: 3, poisonSplash: 2 },
    atk_shield_slam: { id: 'atk_shield_slam', kind: 'ATK', archetype: 'bastion', icon: '⛨',  name: 'Body Slam',      short: '72% + 100% Shield DMG',       full: 'Slams with your defense: adds 100% of current Shield as bonus damage!',  tone: 'shield', mult: 0.72, hits: 1, isMagic: false, shieldSlamPct: 1.0 },
    atk_ember:       { id: 'atk_ember',       kind: 'ATK', archetype: 'inferno', icon: '🔥', name: 'Ember Claw',     short: '94% +3 Burn',                 full: 'Scorching slash dealing 94% ATK and stacking +3 Burn on target.',        tone: 'crit',   mult: 0.94, hits: 1, isMagic: false, burnAdd: 3 },
    atk_hellfire:    { id: 'atk_hellfire',    kind: 'ATK', archetype: 'inferno', icon: '🔥', name: 'Inferno Cleave', short: '110% +4 Burn +40% splash',    full: 'Blazing cleave: +4 Burn and 40% splash damage to adjacent foes.',        tone: 'crit',   mult: 1.10, hits: 1, isMagic: false, burnAdd: 4, splashPct: 0.40 },
    atk_arcane:      { id: 'atk_arcane',      kind: 'ATK', archetype: 'storm',   icon: '⚡', name: 'Arcane Bolt',    short: '92% +5/Storm',                full: 'Magic pulse dealing 92% ATK plus +5 DMG per card played this turn.',     tone: 'magic',  mult: 0.92, hits: 1, isMagic: true,  stormDmgPer: 5 },
    atk_starfall:    { id: 'atk_starfall',    kind: 'ATK', archetype: 'storm',   icon: '⚡', name: 'Starfall Storm', short: '102% +8/Storm (Crit 10+)',    full: 'Magic storm bolt: +8 DMG per Storm count, crits on 2d6 10–12!',          tone: 'magic',  mult: 1.02, hits: 1, isMagic: true,  stormDmgPer: 8, highCrit: true },
    atk_siphon:      { id: 'atk_siphon',      kind: 'ATK', archetype: 'eclipse', icon: '🩸', name: 'Soul Siphon',    short: '95% · Drain 45%',             full: 'Strikes for 95% ATK and heals 45% of damage dealt (Overheal→Shield).',   tone: 'heal',   mult: 0.95, hits: 1, isMagic: false, drainPct: 0.45 },
    atk_radiant:     { id: 'atk_radiant',     kind: 'ATK', archetype: 'eclipse', icon: '🩸', name: 'Holy Lance',     short: '98% · Heal lowest 30%',       full: 'Radiant beam healing your lowest-HP ally for 30% of damage dealt.',      tone: 'gold',   mult: 0.98, hits: 1, isMagic: true,  healLowestPct: 0.30 },
    atk_draco:       { id: 'atk_draco',       kind: 'ATK', archetype: 'tempo',   icon: '⚔',  name: 'Draco Tempest',  short: '112% · Crit 10–12',           full: 'Jade lightning strike for 112% ATK; crits on 2d6 10–12!',                tone: 'crit',   mult: 1.12, hits: 1, isMagic: true,  highCrit: true },

    // ===== PLAY SLOTS (Trigger on Deploy AND Combo Cast!) =====
    play_catalyst:     { id: 'play_catalyst',     kind: 'PLAY', archetype: 'venom',   icon: '☠',  name: 'Catalyst',       short: '×2 Foe Poison (or +3)',   full: 'DOUBLES target enemy’s Poison (cap +80). If 0 Poison, applies +3 Poison.',  tone: 'poison' },
    play_fumes:        { id: 'play_fumes',        kind: 'PLAY', archetype: 'venom',   icon: '☠',  name: 'Noxious Fumes',  short: '+4 Poison ALL foes',      full: 'Spreads +4 Poison stacks to every living enemy card on the board.',          tone: 'poison' },
    play_fortify:      { id: 'play_fortify',      kind: 'PLAY', archetype: 'bastion', icon: '⛨',  name: 'Fortify Wall',   short: '+22 ⛨ (+10 adj.)',        full: 'Deploy: +22 Shield self & +10 adj. Combo Cast: +16 Shield to ALL allies.',   tone: 'shield' },
    play_entrench:     { id: 'play_entrench',     kind: 'PLAY', archetype: 'bastion', icon: '⛨',  name: 'Entrench',       short: '×2 Top Ally ⛨ (or +24)',  full: 'DOUBLES your highest-Shield ally’s Shield (cap +100), or grants +24 ⛨.',     tone: 'shield' },
    play_spark_draw:   { id: 'play_spark_draw',   kind: 'PLAY', archetype: 'storm',   icon: '⚡', name: 'Arcane Insight', short: 'Draw +2 Cards',           full: 'Draws 2 extra cards immediately — powers massive Storm chains!',             tone: 'magic' },
    play_overcharge:   { id: 'play_overcharge',   kind: 'PLAY', archetype: 'storm',   icon: '⚡', name: 'Mana Surge',     short: '+1⚡ & Draw +1',           full: 'Grants +1 immediate Energy AND draws +1 card from your deck!',               tone: 'magic' },
    play_war_cry:      { id: 'play_war_cry',      kind: 'PLAY', archetype: 'tempo',   icon: '⚔',  name: 'War Cry',        short: '+7 All Ally ATK',         full: 'Grants +7 ATK this turn to every living ally card on your board.',           tone: 'buff' },
    play_mark:         { id: 'play_mark',         kind: 'PLAY', archetype: 'tempo',   icon: '⚔',  name: 'Hunter’s Mark',  short: 'Vuln ×1.4 (2t)',          full: 'Marks opposite/nearest foe Vulnerable (takes +40% DMG for 2 turns).',        tone: 'crit' },
    play_sky_dive:     { id: 'play_sky_dive',     kind: 'PLAY', archetype: 'tempo',   icon: '⚔',  name: 'Sky Dive',       short: 'Free 75% Hit',            full: 'Immediately dives opposite/nearest foe for 75% ATK damage!',                 tone: 'crit' },
    play_ignite:       { id: 'play_ignite',       kind: 'PLAY', archetype: 'inferno', icon: '🔥', name: 'Pyre Ignite',    short: '12 DMG +5 Burn',          full: 'Deals 12 instant fire DMG and stacks +5 Burn on opposite/nearest foe.',      tone: 'crit' },
    play_combust:      { id: 'play_combust',      kind: 'PLAY', archetype: 'inferno', icon: '🔥', name: 'Combust!',       short: 'Explode Burn ×3',         full: 'Immediately detonates ALL Burn on enemy board for Burn ×3 DMG (keeps Burn).',tone: 'crit' },
    play_sanctuary:    { id: 'play_sanctuary',    kind: 'PLAY', archetype: 'eclipse', icon: '🩸', name: 'Sun Sanctuary',  short: '+22 HP (Overheal→⛨)',     full: 'Heals lowest-HP ally +22 HP; 100% of Overheal converts into Shield!',        tone: 'gold' },
    play_blood_ritual: { id: 'play_blood_ritual', kind: 'PLAY', archetype: 'eclipse', icon: '🩸', name: 'Blood Ritual',   short: '−10 HP → +2⚡ +6 ATK',    full: 'Pays 10 HP from healthiest ally for +2 Energy & +6 ATK to the board!',       tone: 'crit' },

    // ===== TRIGGER SLOTS (Tier 2+ Passives & Dice Combat Triggers) =====
    trg_toxic_aura:  { id: 'trg_toxic_aura',  kind: 'TRIGGER', archetype: 'venom',   icon: '☠',  name: 'Toxic Aura',     short: 'd6 3+: +3 Poison',         full: 'On hit, rolls 1d6. On 3–6, adds +3 extra Poison stacks to the target.',     tone: 'poison', dieMin: 3 },
    trg_barricade:   { id: 'trg_barricade',   kind: 'TRIGGER', archetype: 'bastion', icon: '⛨',  name: 'Barricade',      short: 'No ⛨ decay · −20% DMG',    full: 'Shield NEVER decays at round end, and all incoming damage is −20%.',        tone: 'shield' },
    trg_thorns:      { id: 'trg_thorns',      kind: 'TRIGGER', archetype: 'bastion', icon: '⛨',  name: 'Iron Thorns',    short: 'Reflect 10 + 30% ⛨',       full: 'Whenever hit, reflects 10 + 30% of current Shield back at the attacker.',   tone: 'shield' },
    trg_counter:     { id: 'trg_counter',     kind: 'TRIGGER', archetype: 'bastion', icon: '⛨',  name: 'Counter Ward',   short: 'd6 4+: Halve & Reflect',   full: 'When hit, rolls 1d6. On 4–6, halves hit and reflects 50% back.',            tone: 'shield', dieMin: 4 },
    trg_storm_zap:   { id: 'trg_storm_zap',   kind: 'TRIGGER', archetype: 'storm',   icon: '⚡', name: 'Storm Conduit',  short: 'Any Play: 8 Zap',          full: 'Every time you play ANY card, zaps a dice-picked enemy for 8 DMG!',         tone: 'magic' },
    trg_mirror:      { id: 'trg_mirror',      kind: 'TRIGGER', archetype: 'storm',   icon: '⚡', name: 'Mirror Echo',    short: 'd6 3+: Copy Foe Slot',     full: 'On deploy, rolls 1d6. On 3–6, copies an enemy’s strongest TRIGGER/ULT!',    tone: 'magic',  dieMin: 3 },
    trg_loaded_dice: { id: 'trg_loaded_dice', kind: 'TRIGGER', archetype: 'tempo',   icon: '⚔',  name: 'Loaded Dice',    short: '+2 on 2d6 Rolls',          full: 'Adds +2 to every 2d6 attack roll (max 12) — crits on almost everything!',   tone: 'gold' },
    trg_windstep:    { id: 'trg_windstep',    kind: 'TRIGGER', archetype: 'tempo',   icon: '⚔',  name: 'Windstep',       short: 'd6 5+: Bonus Strike',      full: 'After attacking, rolls 1d6. On 5–6, strikes again immediately (max 1).',    tone: 'spd',    dieMin: 5 },
    trg_fury:        { id: 'trg_fury',        kind: 'TRIGGER', archetype: 'inferno', icon: '🔥', name: 'Berserk Fury',   short: '+5 ATK/hit (max +30)',     full: 'On attack or taking damage, permanently gains +5 ATK (up to +30).',         tone: 'buff' },
    trg_wildfire:    { id: 'trg_wildfire',    kind: 'TRIGGER', archetype: 'inferno', icon: '🔥', name: 'Wildfire',       short: 'Turn: +2 Burn ALL foes',   full: 'At start of its turn, spreads +2 Burn to every living enemy card.',         tone: 'crit' },
    trg_overheal:    { id: 'trg_overheal',    kind: 'TRIGGER', archetype: 'eclipse', icon: '🩸', name: 'Immortal Drain', short: 'Mend 12% · Overheal→⛨',    full: 'Start of turn heals 12% Max HP; 100% of Overheal converts into Shield!',    tone: 'heal' },

    // ===== ULT SLOTS (Tier 4 EX / Tier 5 ★ / Tier 6 👑 — 4th-Slot Build-Around Payoffs) =====
    ult_plague_burst:   { id: 'ult_plague_burst',   kind: 'ULT', archetype: 'venom',   icon: '☠',  name: 'Plague Detonate', short: '+5/PSN · Spread on KO',   full: 'Deals +5 DMG per Poison stack on target. On KO, spreads half Poison adj.!', tone: 'poison' },
    ult_fortress_slam:  { id: 'ult_fortress_slam',  kind: 'ULT', archetype: 'bastion', icon: '⛨',  name: 'Fortress Cannon', short: 'Post-hit: 55% Team ⛨',    full: 'After attacking, blasts lowest-HP foe for 55% of your TEAM’s total Shield!',tone: 'shield' },
    ult_infinite_storm: { id: 'ult_infinite_storm', kind: 'ULT', archetype: 'storm',   icon: '⚡', name: 'Storm Overdrive', short: 'Storm 3+: ×2 +8/Storm',   full: 'If Storm ≥ 3 this turn, strikes TWICE with +8 DMG per Storm stack!',        tone: 'magic' },
    ult_crit_blender:   { id: 'ult_crit_blender',   kind: 'ULT', archetype: 'tempo',   icon: '⚔',  name: 'Blade Tempest',   short: 'Crit: +1⚡ & Free Hit',    full: 'Every Critical Hit grants +1 Energy next turn AND an instant bonus strike!',tone: 'crit' },
    ult_supernova:      { id: 'ult_supernova',      kind: 'ULT', archetype: 'inferno', icon: '🔥', name: 'Solar Supernova', short: '×2 Burn · Boom ≥8',       full: 'Doubles target’s Burn on hit; if Burn ≥ 8, immediately detonates Burn×2!',  tone: 'crit' },
    ult_soul_harvest:   { id: 'ult_soul_harvest',   kind: 'ULT', archetype: 'eclipse', icon: '🩸', name: 'Eclipse Harvest', short: 'KO: +10 ATK +20 HP +35',  full: 'On any KO, permanently gains +10 ATK, +20 Max HP, and heals +35 (→⛨)!',    tone: 'gold' },
  };

  // ---------- 4-Stat Board Entity (with Generalized 2–4 Slot Kit & Status Stacks) ----------
  let entitySeq = 0;

  class Entity {
    constructor({
      name = 'Contender', hp = 100, atk = 34, def = 10, spd = 10,
      kit = ['atk_strike', 'play_war_cry'],
      archetype = 'tempo',
      cardId = null, rarityTier = 1, affinity = 'martial', artKey = 'human', plate = 'std',
      attachedItems = [],
    } = {}) {
      this.uid = 'ent_' + (++entitySeq);
      this.name = name;
      this.cardId = cardId;
      this.rarityTier = rarityTier;
      this.affinity = affinity;
      this.archetype = archetype || 'tempo';
      this.artKey = artKey;
      this.plate = plate;

      this.hp = Math.round(hp);
      this.maxHp = Math.round(hp);
      this.atk = Math.round(atk);
      this.def = Math.round(def);
      this.spd = Math.round(spd);

      this.kit = Array.isArray(kit) && kit.length ? kit.slice(0, 4) : ['atk_strike', 'play_war_cry'];
      this.copiedSlotId = null;
      this.attachedItems = Array.isArray(attachedItems) ? attachedItems.map(it => ({ ...it })) : [];

      this.shield = 0;
      this.maxShield = 0;
      this.poison = 0;
      this.burn = 0;
      this.vulnerable = 0;
      this.furyStacks = 0;
      this.tempAtkBuff = 0;
      this.baseStats = { hp: this.maxHp, atk: this.atk, def: this.def, spd: this.spd };
    }

    get effectiveAtk() {
      return Math.max(1, this.atk + this.tempAtkBuff);
    }

    hasSlot(id) {
      return this.kit.includes(id);
    }

    getSlotObjs() {
      return this.kit.map(id => KIT_SLOTS[id]).filter(Boolean);
    }

    getAttackSlot() {
      const found = this.kit.find(id => KIT_SLOTS[id] && KIT_SLOTS[id].kind === 'ATK');
      return KIT_SLOTS[found] || KIT_SLOTS.atk_strike;
    }

    getPlaySlot() {
      const found = this.kit.find(id => KIT_SLOTS[id] && KIT_SLOTS[id].kind === 'PLAY');
      return KIT_SLOTS[found] || KIT_SLOTS.play_war_cry;
    }

    addShield(amount) {
      const amt = Math.max(0, Math.round(amount));
      if (amt <= 0) return 0;
      this.shield += amt;
      this.maxShield = Math.max(this.maxShield, this.shield, Math.round(this.maxHp * 0.35));
      return amt;
    }

    healWithOverheal(amount, allowOverheal = false) {
      const amt = Math.max(0, Math.round(amount));
      if (amt <= 0 || this.hp <= 0) return { healed: 0, shielded: 0 };
      const missing = Math.max(0, this.maxHp - this.hp);
      const healed = Math.min(missing, amt);
      this.hp += healed;
      const excess = amt - healed;
      let shielded = 0;
      if (excess > 0 && (allowOverheal || this.hasSlot('trg_overheal'))) {
        shielded = this.addShield(excess);
      }
      return { healed, shielded };
    }

    clearTempBuffs() {
      this.tempAtkBuff = 0;
    }

    clone() {
      return new Entity({
        name: this.name,
        hp: this.maxHp, atk: this.baseStats.atk, def: this.baseStats.def, spd: this.baseStats.spd,
        kit: this.kit.slice(), archetype: this.archetype,
        cardId: this.cardId, rarityTier: this.rarityTier, affinity: this.affinity,
        artKey: this.artKey, plate: this.plate,
        attachedItems: this.attachedItems,
      });
    }
  }

  // ---------- Multi-Slot Target Picker (Opposite lane first, then nearest) ----------
  function pickTargetSlot(slotIdx, targetSlots) {
    if (targetSlots[slotIdx] && targetSlots[slotIdx].hp > 0) return slotIdx;
    let best = -1;
    let bestDist = 99;
    for (let i = 0; i < targetSlots.length; i++) {
      if (targetSlots[i] && targetSlots[i].hp > 0) {
        const d = Math.abs(i - slotIdx);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      }
    }
    return best;
  }

  function _pickLowestHpSlot(slots) {
    let bestIdx = -1;
    let bestRatio = 999;
    slots.forEach((u, i) => {
      if (u && u.hp > 0) {
        const r = u.hp / Math.max(1, u.maxHp);
        if (r < bestRatio) { bestRatio = r; bestIdx = i; }
      }
    });
    return bestIdx;
  }

  function _pickHighestShieldSlot(slots) {
    let bestIdx = -1;
    let bestSh = 0;
    slots.forEach((u, i) => {
      if (u && u.hp > 0 && u.shield > bestSh) {
        bestSh = u.shield;
        bestIdx = i;
      }
    });
    return bestIdx;
  }

  function _pickHighestHpSlot(slots) {
    let bestIdx = -1;
    let bestHp = 0;
    slots.forEach((u, i) => {
      if (u && u.hp > 10 && u.hp > bestHp) {
        bestHp = u.hp;
        bestIdx = i;
      }
    });
    return bestIdx;
  }

  function _applyDirectDamage(target, rawDmg, pierceShield = false) {
    let rem = Math.max(0, Math.round(rawDmg));
    let shielded = 0;
    if (!pierceShield && target.shield > 0) {
      shielded = Math.min(target.shield, rem);
      target.shield -= shielded;
      rem -= shielded;
    }
    target.hp = Math.max(0, target.hp - rem);
    return { total: Math.round(rawDmg), hpDmg: rem, shielded };
  }

  // ---------- Telegraphed Enemy Intent ----------
  function previewEnemyIntent(enemy, enemySlotIdx, playerSlots, stormCount = 0) {
    if (!enemy || enemy.hp <= 0) return null;
    const tIdx = pickTargetSlot(enemySlotIdx, playerSlots);
    const target = tIdx >= 0 ? playerSlots[tIdx] : null;
    const defVal = target ? target.def : 8;
    const atkSlot = enemy.getAttackSlot();
    const weakMult = target && isSuperEffective(enemy.affinity, target.affinity) ? 1.5 : 1.0;
    const vulnMult = target && target.vulnerable > 0 ? 1.4 : 1.0;
    let perHit = enemy.effectiveAtk * atkSlot.mult + (atkSlot.stormDmgPer ? atkSlot.stormDmgPer * stormCount : 0);
    if (atkSlot.shieldSlamPct) perHit += Math.round(enemy.shield * atkSlot.shieldSlamPct);
    const estPerHit = Math.max(4, Math.round((perHit - defVal * 0.85) * weakMult * vulnMult));
    const hits = (atkSlot.hits || 1) + (enemy.hasSlot('ult_infinite_storm') && stormCount >= 3 ? 1 : 0);
    const totalEst = estPerHit * hits;
    const prefix = atkSlot.shieldSlamPct ? '⛨' : atkSlot.poisonAdd ? '☠' : atkSlot.burnAdd ? '🔥' : atkSlot.drainPct ? '🩸' : '⚔';
    const amtLabel = hits > 1 ? `${hits}×${estPerHit}` : `~${totalEst}`;
    return {
      targetSlotIdx: tIdx,
      estDmg: totalEst,
      hits,
      label: tIdx >= 0 ? `${prefix} ${amtLabel} → S${tIdx + 1}` : `${prefix} ${amtLabel}`,
      isSuper: weakMult > 1 || vulnMult > 1,
    };
  }

  // ---------- Execute Generalized PLAY Slot (Deploy OR Combo Cast) ----------
  function applyPlaySlot({
    actor, card, actorSlotIdx = 1, isSupportCast = false,
    friendlySlots = [], enemySlots = [], drawFn, grantEnergyFn,
  }) {
    const slotObj = actor ? actor.getPlaySlot() : (card && card.kit ? (card.kit.map(id => KIT_SLOTS[id]).find(s => s && s.kind === 'PLAY') || KIT_SLOTS.play_war_cry) : KIT_SLOTS.play_war_cry);
    const id = slotObj.id;
    const targetIdx = pickTargetSlot(actorSlotIdx >= 0 ? actorSlotIdx : 1, enemySlots);
    const foe = targetIdx >= 0 ? enemySlots[targetIdx] : null;

    let detail = slotObj.short;
    const allySlotsHit = [];
    const enemySlotsHit = [];
    const instantHits = [];
    const poisonDeltas = [];
    const burnDeltas = [];
    let vulnSlotIdx = -1;
    let drawnCount = 0;
    let energyGain = 0;

    if (id === 'play_catalyst') {
      // Pick the foe with highest Poison if available, else opposite/nearest
      let pIdx = targetIdx;
      let maxP = 0;
      enemySlots.forEach((f, i) => {
        if (f && f.hp > 0 && f.poison > maxP) { maxP = f.poison; pIdx = i; }
      });
      const pFoe = pIdx >= 0 ? enemySlots[pIdx] : null;
      if (pFoe) {
        if (pFoe.poison > 0) {
          const added = Math.min(80, pFoe.poison);
          pFoe.poison += added;
          poisonDeltas.push({ slotIdx: pIdx, add: added, total: pFoe.poison, doubled: true });
          detail = `CATALYST ×2! ${pFoe.name} → ☠${pFoe.poison}!`;
        } else {
          pFoe.poison += 3;
          poisonDeltas.push({ slotIdx: pIdx, add: 3, total: pFoe.poison, doubled: false });
          detail = `+3 Poison → ${pFoe.name} (☠${pFoe.poison})!`;
        }
      }
    } else if (id === 'play_fumes') {
      enemySlots.forEach((f, i) => {
        if (f && f.hp > 0) {
          f.poison += 4;
          poisonDeltas.push({ slotIdx: i, add: 4, total: f.poison, doubled: false });
        }
      });
      detail = poisonDeltas.length ? `+4 Poison to ALL foes!` : 'No foes to poison.';
    } else if (id === 'play_fortify') {
      if (isSupportCast) {
        friendlySlots.forEach((u, i) => {
          if (u && u.hp > 0) {
            const amt = u.addShield(16);
            allySlotsHit.push({ slotIdx: i, kind: 'shield', amount: amt });
          }
        });
        detail = '+16 Shield to ALL allies!';
      } else if (actor) {
        const selfAmt = actor.addShield(22);
        if (actorSlotIdx >= 0) allySlotsHit.push({ slotIdx: actorSlotIdx, kind: 'shield', amount: selfAmt });
        [actorSlotIdx - 1, actorSlotIdx + 1].forEach(i => {
          if (friendlySlots[i] && friendlySlots[i].hp > 0) {
            const a = friendlySlots[i].addShield(10);
            allySlotsHit.push({ slotIdx: i, kind: 'shield', amount: a });
          }
        });
        detail = '+22 Shield (+10 adj.)!';
      }
    } else if (id === 'play_entrench') {
      const topShIdx = _pickHighestShieldSlot(friendlySlots);
      if (topShIdx >= 0) {
        const ally = friendlySlots[topShIdx];
        const add = Math.min(100, ally.shield);
        ally.addShield(add);
        allySlotsHit.push({ slotIdx: topShIdx, kind: 'shield', amount: add, doubled: true });
        detail = `ENTRENCH ×2! ${ally.name} → ⛨${ally.shield}!`;
      } else {
        const tIdx = !isSupportCast && actorSlotIdx >= 0 ? actorSlotIdx : _pickLowestHpSlot(friendlySlots);
        const ally = tIdx >= 0 ? friendlySlots[tIdx] : actor;
        if (ally) {
          const add = ally.addShield(24);
          if (tIdx >= 0) allySlotsHit.push({ slotIdx: tIdx, kind: 'shield', amount: add });
          detail = `+24 Shield → ${ally.name}!`;
        }
      }
    } else if (id === 'play_spark_draw') {
      drawnCount = drawFn ? drawFn(2) : 0;
      detail = drawnCount > 0 ? `Drew +${drawnCount} card${drawnCount > 1 ? 's' : ''}!` : 'Hand full / deck empty.';
    } else if (id === 'play_overcharge') {
      energyGain = 1;
      if (grantEnergyFn) grantEnergyFn(1);
      drawnCount = drawFn ? drawFn(1) : 0;
      detail = drawnCount > 0 ? '+1⚡ Energy & Drew +1!' : '+1⚡ Energy!';
    } else if (id === 'play_war_cry') {
      friendlySlots.forEach((u, i) => {
        if (u && u.hp > 0) {
          u.tempAtkBuff += 7;
          allySlotsHit.push({ slotIdx: i, kind: 'atk', amount: 7 });
        }
      });
      detail = '+7 ATK to all allies!';
    } else if (id === 'play_mark' && foe) {
      foe.vulnerable = Math.max(foe.vulnerable, 2);
      vulnSlotIdx = targetIdx;
      enemySlotsHit.push(targetIdx);
      detail = `${foe.name} Vulnerable (×1.4 DMG)!`;
    } else if (id === 'play_sky_dive' && foe && actor) {
      const weak = isSuperEffective(actor.affinity, foe.affinity) ? 1.5 : 1.0;
      const vuln = foe.vulnerable > 0 ? 1.4 : 1.0;
      const raw = Math.max(8, Math.round((actor.effectiveAtk * 0.75 - foe.def * 0.45) * weak * vuln));
      const dRes = _applyDirectDamage(foe, raw, false);
      instantHits.push({ targetSlotIdx: targetIdx, dmg: dRes.total, hpDmg: dRes.hpDmg, shielded: dRes.shielded, isMagic: false });
      enemySlotsHit.push(targetIdx);
      detail = `Sky Dive ${dRes.total} DMG → ${foe.name}!`;
    } else if (id === 'play_ignite' && foe) {
      const dRes = _applyDirectDamage(foe, 12, false);
      foe.burn += 5;
      instantHits.push({ targetSlotIdx: targetIdx, dmg: dRes.total, hpDmg: dRes.hpDmg, shielded: dRes.shielded, isMagic: true });
      burnDeltas.push({ slotIdx: targetIdx, add: 5, total: foe.burn });
      enemySlotsHit.push(targetIdx);
      detail = `12 Fire DMG +5 Burn → ${foe.name}!`;
    } else if (id === 'play_combust') {
      let totalBoom = 0;
      enemySlots.forEach((f, i) => {
        if (f && f.hp > 0 && f.burn > 0) {
          const boomDmg = f.burn * 3;
          const dRes = _applyDirectDamage(f, boomDmg, false);
          totalBoom += dRes.total;
          instantHits.push({ targetSlotIdx: i, dmg: dRes.total, hpDmg: dRes.hpDmg, shielded: dRes.shielded, isMagic: true });
          enemySlotsHit.push(i);
        }
      });
      if (totalBoom > 0) {
        detail = `COMBUST! ${totalBoom} total Burn DMG!`;
      } else if (foe) {
        foe.burn += 5;
        burnDeltas.push({ slotIdx: targetIdx, add: 5, total: foe.burn });
        detail = `No Burn yet → +5 Burn on ${foe.name}!`;
      }
    } else if (id === 'play_sanctuary') {
      const lIdx = _pickLowestHpSlot(friendlySlots);
      const ally = lIdx >= 0 ? friendlySlots[lIdx] : actor;
      if (ally) {
        const res = ally.healWithOverheal(22, true);
        if (lIdx >= 0) {
          if (res.healed > 0) allySlotsHit.push({ slotIdx: lIdx, kind: 'heal', amount: res.healed });
          if (res.shielded > 0) allySlotsHit.push({ slotIdx: lIdx, kind: 'shield', amount: res.shielded });
        }
        detail = res.shielded > 0
          ? `+${res.healed} HP & +${res.shielded} Overheal ⛨ → ${ally.name}!`
          : `+${res.healed} HP → ${ally.name}!`;
      }
    } else if (id === 'play_blood_ritual') {
      const hIdx = _pickHighestHpSlot(friendlySlots);
      const donor = hIdx >= 0 ? friendlySlots[hIdx] : null;
      if (donor) {
        donor.hp = Math.max(1, donor.hp - 10);
        allySlotsHit.push({ slotIdx: hIdx, kind: 'hpCost', amount: 10 });
      }
      energyGain = 2;
      if (grantEnergyFn) grantEnergyFn(2);
      friendlySlots.forEach((u, i) => {
        if (u && u.hp > 0) {
          u.tempAtkBuff += 6;
          allySlotsHit.push({ slotIdx: i, kind: 'atk', amount: 6 });
        }
      });
      detail = '−10 HP → +2⚡ & +6 All ATK!';
    }

    return {
      slot: slotObj,
      slotId: id,
      archetype: slotObj.archetype,
      name: slotObj.name,
      short: slotObj.short,
      detail,
      tone: slotObj.tone,
      allySlotsHit,
      enemySlotsHit,
      instantHits,
      poisonDeltas,
      burnDeltas,
      vulnSlotIdx,
      drawnCount,
      energyGain,
      isSupportCast,
    };
  }

  // ---------- Storm Conduit Trigger (fires on ANY card played) ----------
  function triggerStormConduits(friendlySlots, enemySlots) {
    const zaps = [];
    friendlySlots.forEach((u, srcIdx) => {
      if (!u || u.hp <= 0 || !u.hasSlot('trg_storm_zap')) return;
      const aliveFoes = [];
      enemySlots.forEach((f, fi) => { if (f && f.hp > 0) aliveFoes.push({ unit: f, slotIdx: fi }); });
      if (!aliveFoes.length) return;
      const picked = aliveFoes[rollDie(aliveFoes.length) - 1];
      const dRes = _applyDirectDamage(picked.unit, 8, false);
      zaps.push({
        srcSlotIdx: srcIdx,
        targetSlotIdx: picked.slotIdx,
        dmg: dRes.total,
        hpDmg: dRes.hpDmg,
        shielded: dRes.shielded,
        actorName: u.name,
      });
    });
    return zaps;
  }

  // ---------- Mirror Echo On-Deploy Trigger ----------
  function triggerMirrorEcho(actor, foeSlots, side) {
    if (!actor || !actor.hasSlot('trg_mirror')) return null;
    const die = rollDie(6);
    const candidates = [];
    foeSlots.forEach((f, idx) => {
      if (!f || f.hp <= 0) return;
      const copyable = f.kit.filter(id => {
        const s = KIT_SLOTS[id];
        return s && (s.kind === 'ULT' || s.kind === 'TRIGGER') && id !== 'trg_mirror' && !actor.hasSlot(id);
      });
      if (copyable.length) {
        // Prefer ULT over TRIGGER
        const best = copyable.sort((a, b) => (KIT_SLOTS[b].kind === 'ULT' ? 1 : 0) - (KIT_SLOTS[a].kind === 'ULT' ? 1 : 0))[0];
        candidates.push({ unit: f, slotIdx: idx, slotId: best });
      }
    });
    if (die >= 3 && candidates.length > 0) {
      const picked = candidates[rollDie(candidates.length) - 1];
      const mIdx = actor.kit.indexOf('trg_mirror');
      if (mIdx >= 0) actor.kit[mIdx] = picked.slotId;
      actor.copiedSlotId = picked.slotId;
      const sObj = KIT_SLOTS[picked.slotId];
      return {
        side, actor, slotId: 'trg_mirror', name: 'Mirror Echo',
        die, succeeded: true, tone: 'magic', copiedFromSlotIdx: picked.slotIdx,
        summary: `d6=${die} (3+) → Copied ${sObj.name}!`,
        toast: `COPIED ${sObj.name}!`,
      };
    }
    return {
      side, actor, slotId: 'trg_mirror', name: 'Mirror Echo',
      die, succeeded: false, tone: 'muted', copiedFromSlotIdx: -1,
      summary: `d6=${die} (3+) → Missed.`,
      toast: `Missed (d6=${die})`,
    };
  }

  // ---------- Start-of-Fighter-Turn Ticks (Poison, Wildfire, Immortal Drain) ----------
  function triggerTurnStart(actor, side, enemySlots = []) {
    const events = [];
    if (actor.poison > 0 && actor.hp > 0) {
      const dmg = actor.poison * 3;
      actor.hp = Math.max(0, actor.hp - dmg);
      actor.poison = Math.max(0, actor.poison - 1);
      events.push({ side, actor, kind: 'poison', amount: dmg, remaining: actor.poison, tone: 'poison', summary: `Poison ticks for −${dmg} HP (☠${actor.poison} left).` });
    }
    if (actor.hp > 0 && actor.hasSlot('trg_wildfire')) {
      const hitSlots = [];
      enemySlots.forEach((f, i) => {
        if (f && f.hp > 0) {
          f.burn += 2;
          hitSlots.push({ slotIdx: i, total: f.burn });
        }
      });
      if (hitSlots.length) {
        events.push({
          side, actor, kind: 'wildfire', slotId: 'trg_wildfire', name: 'Wildfire',
          hitSlots, tone: 'crit', toast: '+2 🔥 ALL!', summary: 'Wildfire scorched all foes (+2 Burn).',
        });
      }
    }
    if (actor.hp > 0 && actor.hasSlot('trg_overheal')) {
      const amt = Math.max(6, Math.round(actor.maxHp * 0.12));
      const res = actor.healWithOverheal(amt, true);
      if (res.healed > 0 || res.shielded > 0) {
        events.push({
          side, actor, kind: 'overheal', slotId: 'trg_overheal', name: 'Immortal Drain',
          healed: res.healed, shielded: res.shielded, tone: 'heal',
          toast: res.shielded > 0 ? `+${res.healed} HP / +${res.shielded} ⛨` : `+${res.healed} HP`,
          summary: `Immortal Drain restored +${res.healed} HP${res.shielded ? ` & +${res.shielded} Overheal ⛨` : ''}.`,
        });
      }
    }
    return events;
  }

  // ---------- Generalized Multi-Hit & 4-Slot Attack Resolution ----------
  function resolveAttack(attacker, defender, attackerSide, defenderSide, ctx = {}) {
    const stormCount = ctx.stormCount || 0;
    const friendlySlots = ctx.friendlySlots || [];
    const enemySlots = ctx.enemySlots || [];
    const atkSlot = attacker.getAttackSlot();
    const abilityEvents = [];

    const roll = roll2d6();
    const loadedBonus = attacker.hasSlot('trg_loaded_dice') ? 2 : 0;
    const effectiveTotal = Math.min(12, roll.total + loadedBonus);
    const evalRoll = eval2d6(effectiveTotal, !!atkSlot.highCrit);
    if (loadedBonus > 0) {
      abilityEvents.push({
        side: attackerSide, actor: attacker, slotId: 'trg_loaded_dice', name: 'Loaded Dice',
        tone: 'gold', toast: `2d6 +2 → ${effectiveTotal}!`, summary: `Loaded Dice boosted 2d6 (${roll.total}→${effectiveTotal}).`,
      });
    }

    let hitCount = atkSlot.hits || 1;
    let stormBonusPerHit = atkSlot.stormDmgPer ? atkSlot.stormDmgPer * stormCount : 0;
    if (attacker.hasSlot('ult_infinite_storm') && stormCount >= 3) {
      hitCount += 1;
      stormBonusPerHit += stormCount * 8;
      abilityEvents.push({
        side: attackerSide, actor: attacker, slotId: 'ult_infinite_storm', name: 'Storm Overdrive',
        tone: 'magic', toast: `STORM ×${stormCount}!`, summary: `Storm Overdrive unleashed an extra strike (+${stormCount * 8}/hit)!`,
      });
    }

    const weakMult = isSuperEffective(attacker.affinity, defender.affinity) ? 1.5 : 1.0;
    const vulnMult = defender.vulnerable > 0 ? 1.4 : 1.0;
    const execMult = (atkSlot.executeMult && defender.hp < defender.maxHp * 0.5) ? atkSlot.executeMult : 1.0;

    // Flat attack bonuses folded in cleanly
    const shieldSlamBonus = atkSlot.shieldSlamPct ? Math.round(attacker.shield * atkSlot.shieldSlamPct) : 0;
    const poisonPayoffBonus = attacker.hasSlot('ult_plague_burst') ? defender.poison * 5 : 0;

    let totalDamage = 0;
    let totalHpDamage = 0;
    let totalShieldAbsorbed = 0;
    let reflectedTotal = 0;
    let healTotal = 0;
    let shieldFromOverhealTotal = 0;
    let allyHealInfo = null;
    let barricadeCut = 0;
    let poisonAdded = 0;
    let burnAdded = 0;
    const hitsDetail = [];

    for (let h = 0; h < hitCount; h++) {
      if (defender.hp <= 0 || attacker.hp <= 0) break;
      const rawPerHit = attacker.effectiveAtk * atkSlot.mult
        + (h === 0 ? shieldSlamBonus : 0)
        + stormBonusPerHit
        - defender.def * (hitCount > 1 ? 0.65 : 0.90);
      let dmg = Math.max(4, Math.round(rawPerHit * evalRoll.mult * weakMult * vulnMult * execMult));
      if (h === 0 && poisonPayoffBonus > 0) {
        dmg += poisonPayoffBonus;
        abilityEvents.push({
          side: attackerSide, actor: attacker, slotId: 'ult_plague_burst', name: 'Plague Detonate',
          tone: 'poison', toast: `+${poisonPayoffBonus} PSN BOOM!`, summary: `Plague Detonate dealt +${poisonPayoffBonus} bonus DMG!`,
        });
      }

      if (defender.hasSlot('trg_barricade')) {
        const cut = Math.round(dmg * 0.20);
        dmg = Math.max(2, dmg - cut);
        barricadeCut += cut;
      }

      if (defender.hasSlot('trg_counter') && h === 0 && dmg > 0) {
        const cdie = rollDie(6);
        if (cdie >= 4) {
          const refl = Math.round(dmg * 0.50);
          dmg = Math.max(1, dmg - refl);
          reflectedTotal += refl;
          abilityEvents.push({
            side: defenderSide, actor: defender, slotId: 'trg_counter', name: 'Counter Ward',
            tone: 'shield', toast: `REFLECT −${refl}!`, summary: `Counter Ward (d6=${cdie}) reflected ${refl} DMG!`,
          });
        }
      }

      if (defender.hasSlot('trg_thorns') && h === 0 && dmg > 0) {
        const thorns = Math.round(10 + defender.shield * 0.30);
        reflectedTotal += thorns;
        abilityEvents.push({
          side: defenderSide, actor: defender, slotId: 'trg_thorns', name: 'Iron Thorns',
          tone: 'shield', toast: `THORNS −${thorns}!`, summary: `Iron Thorns dealt ${thorns} reflect DMG!`,
        });
      }

      const dRes = _applyDirectDamage(defender, dmg, false);
      totalDamage += dRes.total;
      totalHpDamage += dRes.hpDmg;
      totalShieldAbsorbed += dRes.shielded;
      hitsDetail.push({ dmg: dRes.total, hpDmg: dRes.hpDmg, shielded: dRes.shielded });

      if (atkSlot.poisonAdd) {
        defender.poison += atkSlot.poisonAdd;
        poisonAdded += atkSlot.poisonAdd;
      }
      if (atkSlot.burnAdd) {
        defender.burn += atkSlot.burnAdd;
        burnAdded += atkSlot.burnAdd;
      }
    }

    if (reflectedTotal > 0) {
      attacker.hp = Math.max(0, attacker.hp - reflectedTotal);
    }

    // Plague Bolt poison splash
    const poisonSplashHits = [];
    if (atkSlot.poisonSplash && enemySlots.length) {
      const defIdx = enemySlots.indexOf(defender);
      [defIdx - 1, defIdx + 1].forEach(idx => {
        if (enemySlots[idx] && enemySlots[idx].hp > 0) {
          enemySlots[idx].poison += atkSlot.poisonSplash;
          poisonSplashHits.push({ slotIdx: idx, add: atkSlot.poisonSplash, total: enemySlots[idx].poison });
        }
      });
    }

    // Inferno Cleave splash damage
    const splashHits = [];
    if (atkSlot.splashPct && enemySlots.length && totalDamage > 0) {
      const defIdx = enemySlots.indexOf(defender);
      const spDmg = Math.max(4, Math.round(totalDamage * atkSlot.splashPct));
      [defIdx - 1, defIdx + 1].forEach(idx => {
        if (enemySlots[idx] && enemySlots[idx].hp > 0) {
          const r = _applyDirectDamage(enemySlots[idx], spDmg, false);
          splashHits.push({ slotIdx: idx, dmg: r.total });
        }
      });
    }

    // Toxic Aura trigger (1d6 3+: +3 Poison)
    if (attacker.hasSlot('trg_toxic_aura') && defender.hp > 0) {
      const td = rollDie(6);
      if (td >= 3) {
        defender.poison += 3;
        poisonAdded += 3;
        abilityEvents.push({
          side: attackerSide, actor: attacker, slotId: 'trg_toxic_aura', name: 'Toxic Aura',
          tone: 'poison', toast: '+3 ☠', summary: `Toxic Aura (d6=${td}) added +3 Poison!`,
        });
      }
    }

    // Soul Siphon drain
    if (atkSlot.drainPct && totalDamage > 0 && attacker.hp > 0) {
      const drainAmt = Math.max(4, Math.round(totalDamage * atkSlot.drainPct));
      const hRes = attacker.healWithOverheal(drainAmt, attacker.hasSlot('trg_overheal'));
      healTotal += hRes.healed;
      shieldFromOverhealTotal += hRes.shielded;
    }

    // Holy Lance heal lowest ally
    if (atkSlot.healLowestPct && totalDamage > 0 && friendlySlots.length) {
      const lIdx = _pickLowestHpSlot(friendlySlots);
      if (lIdx >= 0) {
        const ally = friendlySlots[lIdx];
        const amt = Math.max(4, Math.round(totalDamage * atkSlot.healLowestPct));
        const hRes = ally.healWithOverheal(amt, ally.hasSlot('trg_overheal'));
        if (hRes.healed > 0 || hRes.shielded > 0) {
          allyHealInfo = { slotIdx: lIdx, healed: hRes.healed, shielded: hRes.shielded };
        }
      }
    }

    // Berserk Fury (attacker & defender)
    if (attacker.hasSlot('trg_fury') && attacker.hp > 0 && attacker.furyStacks < 6) {
      attacker.furyStacks++;
      attacker.atk += 5;
      abilityEvents.push({
        side: attackerSide, actor: attacker, slotId: 'trg_fury', name: 'Berserk Fury',
        tone: 'buff', toast: '+5 ATK', summary: `Berserk Fury +5 ATK (${attacker.furyStacks * 5}/30)!`,
      });
    }
    if (defender.hasSlot('trg_fury') && defender.hp > 0 && totalHpDamage > 0 && defender.furyStacks < 6) {
      defender.furyStacks++;
      defender.atk += 5;
      abilityEvents.push({
        side: defenderSide, actor: defender, slotId: 'trg_fury', name: 'Berserk Fury',
        tone: 'buff', toast: '+5 ATK', summary: `Berserk Fury +5 ATK (${defender.furyStacks * 5}/30)!`,
      });
    }

    // ULT: Solar Supernova (×2 Burn & explode if >= 8)
    let supernovaHit = null;
    if (attacker.hasSlot('ult_supernova') && defender.hp > 0 && defender.burn > 0) {
      const dbl = Math.min(40, defender.burn);
      defender.burn += dbl;
      burnAdded += dbl;
      if (defender.burn >= 8) {
        const boom = defender.burn * 2;
        const bRes = _applyDirectDamage(defender, boom, false);
        supernovaHit = { dmg: bRes.total, burnTotal: defender.burn };
        abilityEvents.push({
          side: attackerSide, actor: attacker, slotId: 'ult_supernova', name: 'Solar Supernova',
          tone: 'crit', toast: `SUPERNOVA −${bRes.total}!`, summary: `Solar Supernova doubled Burn→${defender.burn} and exploded for ${bRes.total}!`,
        });
      }
    }

    // ULT: Fortress Cannon (after attacking, 55% of TEAM total shield at lowest-HP foe)
    let fortressCannonHit = null;
    if (attacker.hasSlot('ult_fortress_slam') && attacker.hp > 0 && friendlySlots.length && enemySlots.length) {
      const teamSh = friendlySlots.reduce((s, u) => s + (u && u.hp > 0 ? u.shield : 0), 0);
      if (teamSh > 0) {
        const cIdx = _pickLowestHpSlot(enemySlots);
        if (cIdx >= 0) {
          const cannonDmg = Math.max(8, Math.round(teamSh * 0.55));
          const cRes = _applyDirectDamage(enemySlots[cIdx], cannonDmg, false);
          fortressCannonHit = { targetSlotIdx: cIdx, dmg: cRes.total, teamShield: teamSh };
          abilityEvents.push({
            side: attackerSide, actor: attacker, slotId: 'ult_fortress_slam', name: 'Fortress Cannon',
            tone: 'shield', toast: `CANNON −${cRes.total}!`, summary: `Fortress Cannon blasted for ${cRes.total} (55% of ${teamSh} team Shield)!`,
          });
        }
      }
    }

    // ULT: Plague Detonate KO spread
    const koPoisonSpreads = [];
    if (attacker.hasSlot('ult_plague_burst') && defender.hp <= 0 && defender.poison > 1 && enemySlots.length) {
      const defIdx = enemySlots.indexOf(defender);
      const spread = Math.max(1, Math.floor(defender.poison / 2));
      [defIdx - 1, defIdx + 1].forEach(idx => {
        if (enemySlots[idx] && enemySlots[idx].hp > 0) {
          enemySlots[idx].poison += spread;
          koPoisonSpreads.push({ slotIdx: idx, add: spread, total: enemySlots[idx].poison });
        }
      });
    }

    // ULT: Eclipse Harvest on KO
    if (attacker.hasSlot('ult_soul_harvest') && defender.hp <= 0 && attacker.hp > 0) {
      attacker.atk += 10;
      attacker.maxHp += 20;
      const hRes = attacker.healWithOverheal(35, true);
      healTotal += hRes.healed;
      shieldFromOverhealTotal += hRes.shielded;
      abilityEvents.push({
        side: attackerSide, actor: attacker, slotId: 'ult_soul_harvest', name: 'Eclipse Harvest',
        tone: 'gold', toast: '+10 ATK +20 MAX!', summary: `Eclipse Harvest claimed a soul (+10 ATK, +20 Max HP, +${hRes.healed} HP${hRes.shielded ? ` +${hRes.shielded}⛨` : ''})!`,
      });
    }

    // ULT: Blade Tempest (Crit grants +1⚡ next turn + bonus strike)
    let bonusEnergyEarned = 0;
    let bonusStrikeFromUlt = false;
    if (attacker.hasSlot('ult_crit_blender') && evalRoll.isCrit && attacker.hp > 0) {
      bonusEnergyEarned = 1;
      bonusStrikeFromUlt = true;
      abilityEvents.push({
        side: attackerSide, actor: attacker, slotId: 'ult_crit_blender', name: 'Blade Tempest',
        tone: 'crit', toast: '+1⚡ & FREE HIT!', summary: 'Blade Tempest crit triggered +1 Energy next turn & bonus strike!',
      });
    }

    // Trigger: Windstep (1d6 5+: Bonus Strike)
    let windstepEv = null;
    if (!ctx.bonusUsed && !bonusStrikeFromUlt && attacker.hp > 0 && attacker.hasSlot('trg_windstep')) {
      const wd = rollDie(6);
      if (wd >= 5) {
        windstepEv = { side: attackerSide, actor: attacker, slotId: 'trg_windstep', name: 'Windstep', die: wd, succeeded: true, tone: 'spd', toast: 'BONUS STRIKE!' };
      }
    }

    return {
      attacker, defender, atkSlot,
      roll, effectiveTotal, loadedBonus, evalRoll,
      weakMult, vulnMult, execMult, shieldSlamBonus, poisonPayoffBonus, barricadeCut,
      hitsDetail, totalDamage, totalHpDamage, totalShieldAbsorbed,
      reflectedTotal, healTotal, shieldFromOverhealTotal, allyHealInfo,
      poisonAdded, burnAdded, poisonSplashHits, splashHits,
      supernovaHit, fortressCannonHit, koPoisonSpreads,
      bonusEnergyEarned, bonusStrikeFromUlt, windstepEv,
      abilityEvents,
    };
  }

  // ---------- End-of-Round Ticks (Burn, Vulnerable decay, Shield decay unless Barricade) ----------
  function triggerRoundEnd(slots, side) {
    const events = [];
    slots.forEach((u, idx) => {
      if (!u || u.hp <= 0) return;
      if (u.burn > 0) {
        const dmg = u.burn * 3;
        const r = _applyDirectDamage(u, dmg, false);
        u.burn = Math.max(0, u.burn - 2);
        events.push({ side, slotIdx: idx, actor: u, kind: 'burn', dmg: r.total, hpDmg: r.hpDmg, shielded: r.shielded, remaining: u.burn });
      }
      if (u.vulnerable > 0) u.vulnerable--;
      if (u.shield > 0 && !u.hasSlot('trg_barricade')) {
        const lost = Math.max(1, Math.round(u.shield * 0.30));
        u.shield = Math.max(0, u.shield - lost);
        events.push({ side, slotIdx: idx, actor: u, kind: 'shieldDecay', lost, remaining: u.shield });
      }
    });
    return events;
  }

  // ---------- Apply Item / Upgrade Card to an Entity (Pre-Battle or In-Battle) ----------
  function applyItemUpgrade(entity, itemCard, opts = {}) {
    if (!entity || !itemCard) return null;
    const up = itemCard.upgrade || {};
    const statDeltas = { hp: 0, atk: 0, def: 0, spd: 0 };
    const parts = [];

    if (up.hp) {
      const amt = Math.round(up.hp);
      entity.maxHp += amt;
      entity.hp += amt;
      entity.baseStats.hp += amt;
      statDeltas.hp += amt;
      parts.push(`+${amt} HP`);
    }
    if (up.atk) {
      const amt = Math.round(up.atk);
      entity.atk += amt;
      entity.baseStats.atk += amt;
      statDeltas.atk += amt;
      parts.push(`+${amt} ATK`);
    }
    if (up.def) {
      const amt = Math.round(up.def);
      entity.def += amt;
      entity.baseStats.def += amt;
      statDeltas.def += amt;
      parts.push(`+${amt} DEF`);
    }
    if (up.spd) {
      const amt = Math.round(up.spd);
      entity.spd += amt;
      entity.baseStats.spd += amt;
      statDeltas.spd += amt;
      parts.push(`+${amt} SPD`);
    }

    let shieldAdded = 0;
    if (up.shield) {
      shieldAdded = entity.addShield(up.shield);
      if (shieldAdded > 0) parts.push(`+${shieldAdded} ⛨`);
    }

    let healed = 0;
    let overhealShield = 0;
    if (up.heal) {
      const hRes = entity.healWithOverheal(up.heal, true);
      healed = hRes.healed;
      overhealShield = hRes.shielded;
      if (healed > 0) parts.push(`+${healed} HP`);
      if (overhealShield > 0) parts.push(`+${overhealShield} Overheal ⛨`);
    }

    let grantedSlot = null;
    let overclocked = false;
    if (up.grantSlotId && KIT_SLOTS[up.grantSlotId]) {
      if (!entity.hasSlot(up.grantSlotId) && entity.kit.length < 4) {
        entity.kit.push(up.grantSlotId);
        grantedSlot = KIT_SLOTS[up.grantSlotId];
        parts.push(`+${grantedSlot.icon} ${grantedSlot.name}`);
      } else {
        entity.atk += 8;
        entity.baseStats.atk += 8;
        entity.maxHp += 12;
        entity.hp += 12;
        entity.baseStats.hp += 12;
        statDeltas.atk += 8;
        statDeltas.hp += 12;
        overclocked = true;
        parts.push('OVERCLOCK +8 ATK +12 HP');
      }
    }

    const drawCount = up.draw || 0;
    if (drawCount > 0) parts.push(`Draw +${drawCount}`);

    if (opts.record !== false) {
      const arch = ARCHETYPES[itemCard.archetype] || ARCHETYPES.tempo;
      entity.attachedItems = Array.isArray(entity.attachedItems) ? entity.attachedItems : [];
      entity.attachedItems.push({
        id: itemCard.id,
        name: itemCard.name,
        icon: itemCard.icon || '⚙',
        color: arch.color,
        shortEffect: itemCard.shortEffect || parts.join(', '),
      });
    }

    return {
      item: itemCard,
      target: entity,
      statDeltas,
      shieldAdded,
      healed,
      overhealShield,
      grantedSlot,
      overclocked,
      drawCount,
      detail: parts.join(' · ') || (itemCard.shortEffect || 'Upgraded!'),
    };
  }

  // ---------- 3-Tier Opponent / Auto Deck AI ----------
  // Returns ONE action at a time so battle.js animates each card play smoothly!
  function decideEnemyTurn({
    hand = [], energy = 0, friendlySlots = [], enemySlots = [],
    aiLevel = 1, stormCount = 0, pitchUsed = false,
  }) {
    const equippableAllies = [];
    friendlySlots.forEach((u, i) => {
      if (u && u.hp > 0 && (u.attachedItems || []).length < 3) equippableAllies.push({ unit: u, slotIdx: i });
    });

    const playable = hand
      .map((card, handIdx) => ({
        card,
        handIdx,
        isItem: card.cardType === 'item',
        cost: getEffectiveCost(card, friendlySlots),
        playSlot: card.cardType === 'item'
          ? null
          : ((card.kit || []).map(id => KIT_SLOTS[id]).find(s => s && s.kind === 'PLAY') || KIT_SLOTS.play_war_cry),
      }))
      .filter(p => p.cost <= energy && (!p.isItem || equippableAllies.length > 0));

    const openSlots = [];
    for (let i = 0; i < 3; i++) {
      if (!friendlySlots[i] || friendlySlots[i].hp <= 0) openSlots.push(i);
    }

    // Dead hand pitch to dig for energy + combos (AI level 2+ or when nothing is playable)
    if (!pitchUsed && hand.length >= 2 && (playable.length === 0 || (aiLevel >= 2 && energy <= 1 && hand.some(c => getEffectiveCost(c, friendlySlots) > energy)))) {
      let pitchIdx = hand.findIndex(c => c.cardType === 'item' && equippableAllies.length === 0);
      if (pitchIdx < 0) pitchIdx = hand.findIndex(c => getEffectiveCost(c, friendlySlots) > energy);
      if (pitchIdx < 0 && aiLevel >= 3) {
        let minTier = 99;
        hand.forEach((c, i) => { if (c.rarityTier < minTier) { minTier = c.rarityTier; pitchIdx = i; } });
      }
      if (pitchIdx >= 0) return { action: 'pitch', handIdx: pitchIdx };
    }

    if (playable.length === 0) return { action: 'end' };

    const foeHasPoison = enemySlots.some(f => f && f.hp > 0 && f.poison >= 3);
    const foeHasBurn = enemySlots.some(f => f && f.hp > 0 && f.burn >= 3);
    const allyHasShield = friendlySlots.some(u => u && u.hp > 0 && u.shield >= 12);

    const scorePlay = (p) => {
      if (p.isItem) {
        const up = p.card.upgrade || {};
        let sc = p.card.rarityTier * 9 + 18;
        if (up.grantSlotId && equippableAllies.some(a => a.unit.kit.length < 4 && !a.unit.hasSlot(up.grantSlotId))) sc += 22;
        if (up.heal && equippableAllies.some(a => a.unit.hp < a.unit.maxHp * 0.72)) sc += 16;
        if (up.draw) sc += 18;
        if (equippableAllies.some(a => a.unit.archetype === p.card.archetype)) sc += 12;
        if (aiLevel === 1) return sc - 6 + (rollDie(6) - 3);
        return sc;
      }
      const pid = p.playSlot.id;
      let sc = p.card.rarityTier * 8 + (p.cost === 1 ? 4 : 0);
      if (aiLevel === 1) {
        return sc + (openSlots.length > 0 ? 15 : 0) + (rollDie(6) - 3);
      }
      if (pid === 'play_overcharge') sc += 36;
      if (pid === 'play_spark_draw' && hand.length <= 3) sc += 30;
      if (pid === 'play_blood_ritual' && energy <= 2 && friendlySlots.some(u => u && u.hp > 40)) sc += 26;
      if (pid === 'play_catalyst') sc += foeHasPoison ? 42 : 4;
      if (pid === 'play_fumes') sc += foeHasPoison ? 18 : 28;
      if (pid === 'play_combust') sc += foeHasBurn ? 40 : 4;
      if (pid === 'play_ignite') sc += foeHasBurn ? 16 : 26;
      if (pid === 'play_entrench') sc += allyHasShield ? 38 : 10;
      if (pid === 'play_fortify') sc += 24;
      if (pid === 'play_mark') sc += 22;
      if (pid === 'play_war_cry') sc += friendlySlots.filter(u => u && u.hp > 0).length * 9;
      if (pid === 'play_sanctuary') {
        const wounded = friendlySlots.some(u => u && u.hp > 0 && u.hp < u.maxHp * 0.7);
        sc += wounded ? 28 : 12;
      }
      if (aiLevel >= 3) {
        if (friendlySlots.some(u => u && u.hp > 0 && u.hasSlot('trg_storm_zap'))) sc += 12;
        if (p.card.kit.includes('ult_infinite_storm') && stormCount >= 2) sc += 24;
      }
      return sc;
    };

    playable.sort((a, b) => scorePlay(b) - scorePlay(a));
    const best = playable[0];

    if (best.isItem) {
      const up = best.card.upgrade || {};
      const scored = equippableAllies.map(a => {
        let s = a.unit.effectiveAtk * 0.6 + a.unit.rarityTier * 8;
        if (up.grantSlotId && a.unit.kit.length < 4 && !a.unit.hasSlot(up.grantSlotId)) s += 38;
        if (a.unit.archetype === best.card.archetype) s += 20;
        if (up.heal && a.unit.hp < a.unit.maxHp * 0.75) s += 30;
        if (up.shield && a.unit.hasSlot('atk_shield_slam')) s += 28;
        return { slotIdx: a.slotIdx, s };
      }).sort((a, b) => b.s - a.s);
      return { action: 'equip', handIdx: best.handIdx, slotIdx: scored[0].slotIdx };
    }

    let targetSlot = -1;
    let forceComboCast = false;

    if (openSlots.length > 0) {
      if (aiLevel >= 3) {
        let bestSlotScore = -999;
        for (const sIdx of openSlots) {
          const opp = enemySlots[sIdx];
          let ls = 0;
          if (opp && opp.hp > 0) {
            if (isSuperEffective(best.card.affinity, opp.affinity)) ls += 25;
            if (isSuperEffective(opp.affinity, best.card.affinity)) ls -= 15;
            if (best.card.archetype === 'bastion') ls += opp.effectiveAtk * 0.4;
          } else {
            ls += 5;
          }
          if (ls > bestSlotScore) { bestSlotScore = ls; targetSlot = sIdx; }
        }
      } else {
        targetSlot = openSlots[0];
      }
    } else {
      forceComboCast = true;
    }

    return { action: 'play', handIdx: best.handIdx, slotIdx: targetSlot, forceComboCast };
  }

  // ---------- Post-Battle Skill Grade (Casual vs Great Player Feedback!) ----------
  function computeSkillGrade({ victory, playerPrizes, enemyPrizes, peakPoison, peakShield, peakBurn, peakStorm, pitchesUsed, comboCastsUsed, upgradesApplied = 0 }) {
    let score = 0;
    if (victory) score += 50;
    score += playerPrizes * 8;
    score -= enemyPrizes * 6;
    if (peakPoison >= 16) score += 16;
    else if (peakPoison >= 8) score += 8;
    if (peakShield >= 45) score += 16;
    else if (peakShield >= 25) score += 8;
    if (peakBurn >= 12) score += 16;
    else if (peakBurn >= 6) score += 8;
    if (peakStorm >= 4) score += 18;
    else if (peakStorm >= 3) score += 10;
    if (pitchesUsed >= 1) score += 8;
    if (comboCastsUsed >= 1) score += 8;
    if (upgradesApplied >= 1) score += 8;

    let grade = 'C';
    if (victory && score >= 82) grade = 'S';
    else if (victory && score >= 64) grade = 'A';
    else if (score >= 42) grade = 'B';

    const highlights = [];
    if (victory && enemyPrizes === 0) highlights.push('3–0 Sweep');
    if (peakPoison >= 8) highlights.push(`☠${peakPoison} Peak PSN`);
    if (peakShield >= 25) highlights.push(`⛨${peakShield} Peak Shield`);
    if (peakBurn >= 6) highlights.push(`🔥${peakBurn} Peak Burn`);
    if (peakStorm >= 3) highlights.push(`⚡Storm ×${peakStorm}`);
    if (pitchesUsed >= 1) highlights.push(`${pitchesUsed} Pitch${pitchesUsed > 1 ? 'es' : ''}`);
    if (upgradesApplied >= 1) highlights.push(`⚙${upgradesApplied} Upgrade${upgradesApplied > 1 ? 's' : ''}`);
    return { grade, score, summary: highlights.length ? highlights.join(' · ') : (victory ? 'Clean Duel!' : 'Pitch dead draws & equip upgrades!') };
  }

  global.CombatEngine = {
    clip,
    deepcopy,
    rollDie,
    roll2d6,
    shuffleWithDice,
    WEAKNESS_MAP,
    isSuperEffective,
    ARCHETYPES,
    ARCHETYPE_LIST,
    getBaseCost,
    getEffectiveCost,
    rollFateEnergyDie,
    eval2d6,
    KIT_SLOTS,
    Entity,
    pickTargetSlot,
    previewEnemyIntent,
    applyPlaySlot,
    applyItemUpgrade,
    triggerStormConduits,
    triggerMirrorEcho,
    triggerTurnStart,
    resolveAttack,
    triggerRoundEnd,
    decideEnemyTurn,
    computeSkillGrade,
  };
})(typeof window !== 'undefined' ? window : globalThis);
