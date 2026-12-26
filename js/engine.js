/* =================================================================
   Pocket Arena — Simplified Drag-Only Energy Combat Engine (v22)
   Core Loop:
   - Playing a Fighter or Gear card from hand costs Energy (⚡1–⚡2).
   - Every ability/move on a board card is an active Move with an
     Energy cost (⚡1–⚡2) and explicit Target (Enemy or Ally).
   - Zero auto-triggers, zero free on-play effects, zero Resonance
     discounts, zero Pitch, zero Combo Cast, zero Pin, zero Auto Mode.
   - RNG: 100% dice-based via rollDie(sides) & roll2d6().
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

  // ---------- 6 Deck Archetypes ----------
  const ARCHETYPES = {
    venom:   { key: 'venom',   label: 'Venom Catalyst', shortLabel: 'Venom',   icon: '☠',  color: '#2E7A56', soft: '#DCECE4', pitch: 'Stack Poison → Catalyst ×2 → Plague Detonate' },
    bastion: { key: 'bastion', label: 'Fortress Slam',  shortLabel: 'Bastion', icon: '⛨',  color: '#2B5B9E', soft: '#DDE6F2', pitch: 'Stack Shield → Entrench ×2 → Body Slam' },
    storm:   { key: 'storm',   label: 'Arcane Storm',   shortLabel: 'Storm',   icon: '⚡',  color: '#6E427A', soft: '#ECE2F2', pitch: 'Draw Cards & Gain ⚡ → Starfall & Overdrive' },
    tempo:   { key: 'tempo',   label: 'Crit Blender',   shortLabel: 'Tempo',   icon: '⚔',  color: '#C43E2F', soft: '#F4DFDC', pitch: 'Multi-Hit Flurry + Mark + Blade Tempest' },
    inferno: { key: 'inferno', label: 'Burn Detonate',  shortLabel: 'Inferno', icon: '🔥', color: '#B8441E', soft: '#F6E2D8', pitch: 'Stack Burn → Combust & Solar Supernova' },
    eclipse: { key: 'eclipse', label: 'Immortal Drain', shortLabel: 'Eclipse', icon: '🩸', color: '#8E2430', soft: '#F0DADF', pitch: 'Soul Siphon + Sanctuary → Eclipse Harvest' },
  };
  const ARCHETYPE_LIST = Object.values(ARCHETYPES);

  // ---------- Flat Card Play Energy Cost (No Hidden Discounts) ----------
  function getBaseCost(cardOrTier) {
    if (typeof cardOrTier === 'object' && cardOrTier !== null) {
      if (cardOrTier.cardType === 'item') return cardOrTier.cost || 1;
      const tier = cardOrTier.rarityTier || 1;
      return tier <= 3 ? 1 : 2;
    }
    return cardOrTier <= 3 ? 1 : 2;
  }
  function getEffectiveCost(cardOrTier) {
    return getBaseCost(cardOrTier);
  }
  function getSlotCost(slotOrId) {
    const s = typeof slotOrId === 'string' ? KIT_SLOTS[slotOrId] : slotOrId;
    return (s && s.cost) ? s.cost : 1;
  }
  function rollFateEnergyDie() {
    const die = rollDie(6);
    const bonus = die >= 5 ? 1 : 0;
    return { die, bonus, total: 4 + bonus };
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

  // ---------- Unified Active Move Library (Every Move Costs ⚡ & Picks a Target) ----------
  // targetType: 'enemy' (drag onto any living Enemy) | 'ally' (drag onto any living Ally)
  const KIT_SLOTS = {
    // ===== PRIMARY ATTACK MOVES (⚡1, Target: Enemy) =====
    atk_strike:      { id: 'atk_strike',      kind: 'ATK',   cost: 1, targetType: 'enemy', archetype: 'tempo',   icon: '⚔',  chip: 'Strike',   name: 'Quick Strike',   short: '100% ATK',                full: 'Roll 2d6: Deal 100% ATK to target enemy.',                          tone: 'atk',    mult: 1.00, hits: 1, isMagic: false },
    atk_twin:        { id: 'atk_twin',        kind: 'ATK',   cost: 1, targetType: 'enemy', archetype: 'tempo',   icon: '⚔',  chip: 'Twin ×2',  name: 'Twin Slash',     short: '2× 62% ATK',              full: 'Roll 2d6: 2 hits × 62% ATK to target enemy.',                       tone: 'atk',    mult: 0.62, hits: 2, isMagic: false },
    atk_flurry:      { id: 'atk_flurry',      kind: 'ATK',   cost: 1, targetType: 'enemy', archetype: 'tempo',   icon: '⚔',  chip: 'Flurry×3', name: 'Blade Flurry',   short: '3× 50% ATK',              full: 'Roll 2d6: 3 hits × 50% ATK to target enemy.',                       tone: 'crit',   mult: 0.50, hits: 3, isMagic: false },
    atk_execute:     { id: 'atk_execute',     kind: 'ATK',   cost: 1, targetType: 'enemy', archetype: 'tempo',   icon: '⚔',  chip: 'Execute',  name: 'Reaper’s Edge',  short: '106% (×1.65 <50%)',       full: 'Roll 2d6: 106% ATK (×1.65 if target <50% HP).',                     tone: 'crit',   mult: 1.06, hits: 1, isMagic: false, executeMult: 1.65 },
    atk_venom:       { id: 'atk_venom',       kind: 'ATK',   cost: 1, targetType: 'enemy', archetype: 'venom',   icon: '☠',  chip: 'Venom',    name: 'Venom Fang',     short: '82% +4 Poison',           full: 'Roll 2d6: 82% ATK + 4 Poison to target enemy.',                     tone: 'poison', mult: 0.82, hits: 1, isMagic: false, poisonAdd: 4 },
    atk_plague_bolt: { id: 'atk_plague_bolt', kind: 'ATK',   cost: 1, targetType: 'enemy', archetype: 'venom',   icon: '☠',  chip: 'Plague',   name: 'Plague Bolt',    short: '84% +3/+2 PSN',           full: 'Roll 2d6: 84% magic ATK, +3 Poison (+2 adjacent).',                 tone: 'poison', mult: 0.84, hits: 1, isMagic: true,  poisonAdd: 3, poisonSplash: 2 },
    atk_shield_slam: { id: 'atk_shield_slam', kind: 'ATK',   cost: 1, targetType: 'enemy', archetype: 'bastion', icon: '⛨',  chip: 'Slam',     name: 'Body Slam',      short: '85% +100% ⛨ DMG',         full: 'Roll 2d6: 85% ATK + 100% of current Shield.',                       tone: 'shield', mult: 0.85, hits: 1, isMagic: false, shieldSlamPct: 1.0 },
    atk_ember:       { id: 'atk_ember',       kind: 'ATK',   cost: 1, targetType: 'enemy', archetype: 'inferno', icon: '🔥', chip: 'Ember',    name: 'Ember Claw',     short: '90% +3 Burn',             full: 'Roll 2d6: 90% ATK + 3 Burn to target enemy.',                       tone: 'crit',   mult: 0.90, hits: 1, isMagic: false, burnAdd: 3 },
    atk_hellfire:    { id: 'atk_hellfire',    kind: 'ATK',   cost: 1, targetType: 'enemy', archetype: 'inferno', icon: '🔥', chip: 'Cleave',   name: 'Inferno Cleave', short: '94% +3🔥 +25% adj',       full: 'Roll 2d6: 94% ATK, +3 Burn, 25% splash to adjacent foes.',          tone: 'crit',   mult: 0.94, hits: 1, isMagic: false, burnAdd: 3, splashPct: 0.25 },
    atk_arcane:      { id: 'atk_arcane',      kind: 'ATK',   cost: 1, targetType: 'enemy', archetype: 'storm',   icon: '⚡', chip: 'Bolt',     name: 'Arcane Bolt',    short: '96% +4/Move',             full: 'Roll 2d6: 96% magic ATK (+4 per action used this turn).',           tone: 'magic',  mult: 0.96, hits: 1, isMagic: true,  stormDmgPer: 4 },
    atk_starfall:    { id: 'atk_starfall',    kind: 'ATK',   cost: 1, targetType: 'enemy', archetype: 'storm',   icon: '⚡', chip: 'Starfall', name: 'Starfall Storm', short: '102% (Crit 10+)',         full: 'Roll 2d6: 102% magic ATK (+5/action). Crits on 10–12.',             tone: 'magic',  mult: 1.02, hits: 1, isMagic: true,  stormDmgPer: 5, highCrit: true },
    atk_siphon:      { id: 'atk_siphon',      kind: 'ATK',   cost: 1, targetType: 'enemy', archetype: 'eclipse', icon: '🩸', chip: 'Siphon',   name: 'Soul Siphon',    short: '102% · Drain 50%',        full: 'Roll 2d6: 102% ATK; heals self for 50% of DMG (overheal→⛨).',      tone: 'heal',   mult: 1.02, hits: 1, isMagic: false, drainPct: 0.50 },
    atk_radiant:     { id: 'atk_radiant',     kind: 'ATK',   cost: 1, targetType: 'enemy', archetype: 'eclipse', icon: '🩸', chip: 'Lance',    name: 'Holy Lance',     short: '108% · Heal 42%',         full: 'Roll 2d6: 108% magic ATK; heals lowest ally 42% (→⛨).',            tone: 'gold',   mult: 1.08, hits: 1, isMagic: true,  healLowestPct: 0.42 },
    atk_draco:       { id: 'atk_draco',       kind: 'ATK',   cost: 1, targetType: 'enemy', archetype: 'tempo',   icon: '⚔',  chip: 'Draco',    name: 'Draco Tempest',  short: '118% (Crit 10+)',         full: 'Roll 2d6: 118% magic ATK. Crits on 10–12.',                         tone: 'crit',   mult: 1.18, hits: 1, isMagic: true,  highCrit: true },

    // ===== SKILL MOVES (⚡1, Active Targeted Skills — formerly PLAY slots) =====
    play_catalyst:     { id: 'play_catalyst',     kind: 'SKILL', cost: 1, targetType: 'enemy', archetype: 'venom',   icon: '☠',  chip: 'Cat ×2',   name: 'Catalyst',       short: '×2 Target Poison',        full: 'Double target enemy’s Poison (cap +80), or apply +4 Poison.',       tone: 'poison' },
    play_fumes:        { id: 'play_fumes',        kind: 'SKILL', cost: 1, targetType: 'enemy', archetype: 'venom',   icon: '☠',  chip: 'Fumes',    name: 'Noxious Fumes',  short: '+5 PSN (+3 adj.)',        full: 'Apply +5 Poison to target enemy and +3 Poison to other enemies.',   tone: 'poison' },
    play_fortify:      { id: 'play_fortify',      kind: 'SKILL', cost: 1, targetType: 'ally',  archetype: 'bastion', icon: '⛨',  chip: 'Wall',     name: 'Fortify Wall',   short: '+28 ⛨ (+12 adj.)',        full: 'Grant +28 Shield to target ally (+12 Shield to adjacent allies).',  tone: 'shield' },
    play_entrench:     { id: 'play_entrench',     kind: 'SKILL', cost: 1, targetType: 'ally',  archetype: 'bastion', icon: '⛨',  chip: 'Entrench', name: 'Entrench',       short: '×2 Target ⛨ (+26)',       full: 'Double target ally’s Shield (cap +100), or grant +26 Shield.',      tone: 'shield' },
    play_spark_draw:   { id: 'play_spark_draw',   kind: 'SKILL', cost: 1, targetType: 'ally',  archetype: 'storm',   icon: '⚡', chip: 'Draw+2',   name: 'Arcane Insight', short: 'Draw 2 · +12 ⛨',          full: 'Grant +12 Shield to target ally and Draw 2 cards.',                 tone: 'magic' },
    play_overcharge:   { id: 'play_overcharge',   kind: 'SKILL', cost: 1, targetType: 'enemy', archetype: 'storm',   icon: '⚡', chip: 'Surge',    name: 'Mana Surge',     short: '16 Zap · +2⚡',            full: 'Zap target enemy for 16 magic DMG and gain +2⚡ Energy.',           tone: 'magic' },
    play_war_cry:      { id: 'play_war_cry',      kind: 'SKILL', cost: 1, targetType: 'ally',  archetype: 'tempo',   icon: '⚔',  chip: 'WarCry',   name: 'War Cry',        short: '+12 ATK (+6 all)',        full: 'Grant +12 ATK to target ally (+6 ATK to other allies) this turn.',  tone: 'buff' },
    play_mark:         { id: 'play_mark',         kind: 'SKILL', cost: 1, targetType: 'enemy', archetype: 'tempo',   icon: '⚔',  chip: 'Mark',     name: 'Hunter’s Mark',  short: '10 DMG + Vuln 2t',        full: 'Deal 10 DMG and apply Vulnerable (+40% DMG, 2 turns) to enemy.',    tone: 'crit' },
    play_sky_dive:     { id: 'play_sky_dive',     kind: 'SKILL', cost: 1, targetType: 'enemy', archetype: 'tempo',   icon: '⚔',  chip: 'Dive',     name: 'Sky Dive',       short: '115% Strike',             full: 'Roll 2d6: Leap strike target enemy for 115% ATK.',                  tone: 'crit',   mult: 1.15, hits: 1, isMagic: false },
    play_ignite:       { id: 'play_ignite',       kind: 'SKILL', cost: 1, targetType: 'enemy', archetype: 'inferno', icon: '🔥', chip: 'Ignite',   name: 'Pyre Ignite',    short: '14 DMG +5 Burn',          full: 'Scorch target enemy for 14 magic DMG + 5 Burn.',                    tone: 'crit' },
    play_combust:      { id: 'play_combust',      kind: 'SKILL', cost: 1, targetType: 'enemy', archetype: 'inferno', icon: '🔥', chip: 'Combust',  name: 'Combust!',       short: '+3🔥 & Boom ×2.5',        full: 'Add +3 Burn to target, then detonate Burn ×2.5 on all burning foes.',tone: 'crit' },
    play_sanctuary:    { id: 'play_sanctuary',    kind: 'SKILL', cost: 1, targetType: 'ally',  archetype: 'eclipse', icon: '🩸', chip: 'Heal+30',  name: 'Sun Sanctuary',  short: '+30 HP (→⛨)',             full: 'Heal target ally +30 HP (excess healing becomes Shield ⛨).',        tone: 'gold' },
    play_blood_ritual: { id: 'play_blood_ritual', kind: 'SKILL', cost: 1, targetType: 'ally',  archetype: 'eclipse', icon: '🩸', chip: 'Ritual',   name: 'Blood Ritual',   short: '−8 HP → +2⚡ +10⚔',       full: 'Target ally pays up to 8 HP: gain +2⚡ Energy and +10 team ATK.',   tone: 'crit' },

    // ===== TECH MOVES (⚡1, Active Targeted Abilities — formerly passive TRIGGER slots) =====
    trg_toxic_aura:  { id: 'trg_toxic_aura',  kind: 'SKILL', cost: 1, targetType: 'enemy', archetype: 'venom',   icon: '☠',  chip: 'ToxBurst', name: 'Toxic Burst',    short: '70% +6 Poison',           full: 'Roll 2d6: Deal 70% ATK and apply +6 Poison to target enemy.',       tone: 'poison', mult: 0.70, hits: 1, isMagic: true,  poisonAdd: 6 },
    trg_barricade:   { id: 'trg_barricade',   kind: 'SKILL', cost: 1, targetType: 'ally',  archetype: 'bastion', icon: '⛨',  chip: 'Barric.',  name: 'Barricade',      short: '+32 ⛨ · +3 DEF',          full: 'Grant +32 permanent Shield and +3 DEF to target ally (no decay).',  tone: 'shield' },
    trg_thorns:      { id: 'trg_thorns',      kind: 'SKILL', cost: 1, targetType: 'enemy', archetype: 'bastion', icon: '⛨',  chip: 'Spike⛨',   name: 'Iron Thorns',    short: '+18⛨ & Bash ⛨',           full: 'Gain +18 Shield, then bash target enemy for 60% ATK + 50% Shield.', tone: 'shield', mult: 0.60, hits: 1, isMagic: false, preSelfShield: 18, shieldSlamPct: 0.50 },
    trg_counter:     { id: 'trg_counter',     kind: 'SKILL', cost: 1, targetType: 'ally',  archetype: 'bastion', icon: '⛨',  chip: 'Ward',     name: 'Counter Ward',   short: '+24 ⛨ · +6 ATK',          full: 'Grant +24 Shield and +6 permanent ATK to target ally.',             tone: 'shield' },
    trg_storm_zap:   { id: 'trg_storm_zap',   kind: 'SKILL', cost: 1, targetType: 'enemy', archetype: 'storm',   icon: '⚡', chip: 'Chain⚡',  name: 'Storm Conduit',  short: '85% +10 Splash',          full: 'Roll 2d6: 85% magic ATK to target + 10 Zap to adjacent foes.',      tone: 'magic',  mult: 0.85, hits: 1, isMagic: true,  flatSplash: 10 },
    trg_mirror:      { id: 'trg_mirror',      kind: 'SKILL', cost: 1, targetType: 'enemy', archetype: 'storm',   icon: '⚡', chip: 'CopyHit',  name: 'Mirror Echo',    short: '110% + Copy Move',        full: 'Roll 2d6: 110% magic ATK & copy target’s strongest move.',          tone: 'magic',  mult: 1.10, hits: 1, isMagic: true,  copyMove: true },
    trg_loaded_dice: { id: 'trg_loaded_dice', kind: 'SKILL', cost: 1, targetType: 'enemy', archetype: 'tempo',   icon: '⚔',  chip: 'LuckyHit', name: 'Loaded Strike',  short: '105% (2d6 +2)',           full: 'Roll 2d6 +2 (max 12): Deal 105% ATK to target enemy.',              tone: 'gold',   mult: 1.05, hits: 1, isMagic: false, rollBonus: 2 },
    trg_windstep:    { id: 'trg_windstep',    kind: 'SKILL', cost: 1, targetType: 'enemy', archetype: 'tempo',   icon: '⚔',  chip: 'Dash ×2',  name: 'Windstep',       short: '2× 68% · +2 SPD',         full: 'Roll 2d6: 2 hits × 68% ATK to target enemy and +2 SPD.',            tone: 'spd',    mult: 0.68, hits: 2, isMagic: false, selfSpdAdd: 2 },
    trg_fury:        { id: 'trg_fury',        kind: 'SKILL', cost: 1, targetType: 'ally',  archetype: 'inferno', icon: '🔥', chip: 'Fury+10',  name: 'Berserk Fury',   short: '+10 Perm ATK +12⛨',       full: 'Grant +10 permanent ATK (max +30) and +12 Shield to target ally.',  tone: 'buff' },
    trg_wildfire:    { id: 'trg_wildfire',    kind: 'SKILL', cost: 1, targetType: 'enemy', archetype: 'inferno', icon: '🔥', chip: 'BurnAll',  name: 'Wildfire',       short: '12 DMG +4🔥 ALL',         full: 'Deal 12 Fire DMG to target and apply +4 Burn to ALL enemies.',      tone: 'crit' },
    trg_overheal:    { id: 'trg_overheal',    kind: 'SKILL', cost: 1, targetType: 'ally',  archetype: 'eclipse', icon: '🩸', chip: 'Mend+26',  name: 'Immortal Mend',  short: '+26 HP (→⛨) +4⚔',         full: 'Heal target ally +26 HP (overheal→⛨) and +4 permanent ATK.',        tone: 'heal' },

    // ===== ULTIMATE MOVES (⚡2, Big Active Payoffs — Tier 4–6 & Crown Gear) =====
    ult_plague_burst:   { id: 'ult_plague_burst',   kind: 'ULT', cost: 2, targetType: 'enemy', archetype: 'venom',   icon: '☠',  chip: 'Detonate', name: 'Plague Detonate', short: '125% +5/PSN',           full: 'Roll 2d6: 125% magic ATK + 5 DMG per Poison (KO spreads Poison).',  tone: 'poison', mult: 1.25, hits: 1, isMagic: true,  poisonBurstPer: 5, koSpreadPoison: true },
    ult_fortress_slam:  { id: 'ult_fortress_slam',  kind: 'ULT', cost: 2, targetType: 'enemy', archetype: 'bastion', icon: '⛨',  chip: 'Cannon',   name: 'Fortress Cannon', short: '+20⛨ & 120%+Team⛨',     full: 'Roll 2d6: Gain +20 Shield, then deal 120% ATK + 80% team Shield.',  tone: 'shield', mult: 1.20, hits: 1, isMagic: false, preSelfShield: 20, teamShieldPct: 0.80 },
    ult_infinite_storm: { id: 'ult_infinite_storm', kind: 'ULT', cost: 2, targetType: 'enemy', archetype: 'storm',   icon: '⚡', chip: 'Overdrv',  name: 'Storm Overdrive', short: '2× 88% · Draw +1',      full: 'Roll 2d6: 2 hits × 88% magic ATK (+4/action) and Draw 1 card.',     tone: 'magic',  mult: 0.88, hits: 2, isMagic: true,  stormDmgPer: 4, drawOnCast: 1 },
    ult_crit_blender:   { id: 'ult_crit_blender',   kind: 'ULT', cost: 2, targetType: 'enemy', archetype: 'tempo',   icon: '⚔',  chip: 'Tempest',  name: 'Blade Tempest',   short: '3× 64% (Crit +1⚡)',    full: 'Roll 2d6: 3 hits × 64% ATK (Crits on 10+; Crit grants +1⚡).',      tone: 'crit',   mult: 0.64, hits: 3, isMagic: false, highCrit: true, critEnergy: 1 },
    ult_supernova:      { id: 'ult_supernova',      kind: 'ULT', cost: 2, targetType: 'enemy', archetype: 'inferno', icon: '🔥', chip: 'Nova',     name: 'Solar Supernova', short: '125% +4🔥 & ×2🔥',      full: 'Roll 2d6: 125% magic ATK, +4 Burn, double Burn & detonate ×1.5.',   tone: 'crit',   mult: 1.25, hits: 1, isMagic: true,  burnAdd: 4, supernovaBurst: true },
    ult_soul_harvest:   { id: 'ult_soul_harvest',   kind: 'ULT', cost: 2, targetType: 'enemy', archetype: 'eclipse', icon: '🩸', chip: 'Harvest',  name: 'Eclipse Harvest', short: '135% · Drain 65%',      full: 'Roll 2d6: 135% ATK, drain 65% HP (KO: +12 ATK & +24 Max HP).',      tone: 'gold',   mult: 1.35, hits: 1, isMagic: false, drainPct: 0.65, harvestOnKo: true },
  };

  function isAttackMove(slotObj) {
    return Boolean(slotObj && typeof slotObj.mult === 'number');
  }

  // ---------- 4-Stat Board Entity ----------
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
      this.noShieldDecay = false;
      this.poison = 0;
      this.burn = 0;
      this.vulnerable = 0;
      this.furyStacks = 0;
      this.tempAtkBuff = 0;
      this.hasAttacked = false;
      this.bonusStrikeUsed = false;
      this.usedMoveIds = [];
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
      const found = this.kit.find(id => KIT_SLOTS[id] && id.startsWith('play_'));
      return KIT_SLOTS[found] || this.getSlotObjs()[1] || KIT_SLOTS.play_war_cry;
    }

    resetTurnActions() {
      this.clearTempBuffs();
      this.hasAttacked = false;
      this.bonusStrikeUsed = false;
      this.usedMoveIds = [];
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

  // ---------- Multi-Slot Target Picker ----------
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
      if (u && u.hp > 1 && u.hp > bestHp) {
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

  // ---------- Preview Move Effect / Solid-2d6 Damage ----------
  function previewMoveOutcome(actor, target, slotId = null, stormCount = 0, friendlySlots = []) {
    const slotObj = (slotId && KIT_SLOTS[slotId]) || actor.getAttackSlot();
    if (!isAttackMove(slotObj)) {
      const id = slotObj.id;
      let label = `${slotObj.icon} ${slotObj.chip}`;
      if (id === 'play_catalyst' && target) label = target.poison > 0 ? `☠ ×2→${target.poison + Math.min(80, target.poison)}` : '☠ +4 PSN';
      else if (id === 'play_fumes') label = '☠ +5 PSN';
      else if (id === 'play_fortify') label = '⛨ +28';
      else if (id === 'play_entrench' && target) label = target.shield > 0 ? `⛨ ×2→${target.shield + Math.min(100, target.shield)}` : '⛨ +26';
      else if (id === 'play_spark_draw') label = '⚡ Draw 2';
      else if (id === 'play_overcharge') label = '⚡ 16 +2⚡';
      else if (id === 'play_war_cry') label = '⚔ +12 ATK';
      else if (id === 'play_mark') label = '🔻 10 +Vuln';
      else if (id === 'play_ignite') label = '🔥 14 +5🔥';
      else if (id === 'play_combust' && target) {
        const boom = Math.round(((target.burn || 0) + 3) * 2.5);
        label = `🔥 ~${boom}`;
      }
      else if (id === 'play_sanctuary') label = '🩸 +30 HP';
      else if (id === 'play_blood_ritual') label = '⚡ +2⚡ +10⚔';
      else if (id === 'trg_barricade') label = '⛨ +32 +3DEF';
      else if (id === 'trg_counter') label = '⛨ +24 +6⚔';
      else if (id === 'trg_fury') label = '🔥 +10⚔ +12⛨';
      else if (id === 'trg_wildfire') label = '🔥 12 +4🔥All';
      else if (id === 'trg_overheal') label = '🩸 +26 HP';
      return {
        isAttack: false,
        estDmg: 0,
        hits: 1,
        perHitEst: 0,
        prefix: slotObj.icon,
        amtLabel: label.replace(/^[^\s]+\s/, ''),
        badgeText: label,
        weakMult: 1,
        vulnMult: 1,
        execMult: 1,
        isSuper: false,
        reasons: [],
        atkSlot: slotObj,
        slotObj,
      };
    }

    const defVal = target ? target.def : 8;
    const weakMult = target && isSuperEffective(actor.affinity, target.affinity) ? 1.5 : 1.0;
    const vulnMult = target && target.vulnerable > 0 ? 1.4 : 1.0;
    const execMult = (slotObj.executeMult && target && target.hp < target.maxHp * 0.5) ? slotObj.executeMult : 1.0;
    const hits = slotObj.hits || 1;
    const stormPerHit = slotObj.stormDmgPer ? slotObj.stormDmgPer * stormCount : 0;
    const preSh = slotObj.preSelfShield || 0;
    const effSelfShield = actor.shield + preSh;
    const teamShield = (friendlySlots && friendlySlots.length)
      ? friendlySlots.reduce((s, u) => s + (u && u.hp > 0 ? u.shield : 0), 0) + preSh
      : effSelfShield;
    const shieldSlamBonus = (slotObj.shieldSlamPct ? Math.round(effSelfShield * slotObj.shieldSlamPct) : 0)
      + (slotObj.teamShieldPct ? Math.round(teamShield * slotObj.teamShieldPct) : 0);
    const poisonPayoffBonus = (slotObj.poisonBurstPer && target) ? target.poison * slotObj.poisonBurstPer : 0;
    // Loaded Strike (+2 on 2d6) averages 9 (STRONG ×1.25) instead of 7 (SOLID ×1.0)
    const rollMultEst = slotObj.rollBonus ? 1.25 : 1.0;

    let totalEst = 0;
    for (let h = 0; h < hits; h++) {
      const raw = actor.effectiveAtk * slotObj.mult
        + (h === 0 ? shieldSlamBonus : 0)
        + stormPerHit
        - defVal * (0.90 / hits);
      const d = Math.max(4, Math.round(raw * rollMultEst * weakMult * vulnMult * execMult))
        + (h === 0 ? poisonPayoffBonus : 0);
      totalEst += d;
    }

    const perHitEst = Math.round(totalEst / hits);
    const prefix = (slotObj.shieldSlamPct || slotObj.teamShieldPct) ? '⛨'
      : (slotObj.poisonAdd || slotObj.poisonBurstPer) ? '☠'
      : (slotObj.burnAdd || slotObj.supernovaBurst) ? '🔥'
      : slotObj.drainPct ? '🩸' : '⚔';
    const amtLabel = hits > 1 ? `${hits}×${perHitEst}` : `~${totalEst}`;
    const reasons = [];
    if (weakMult > 1) reasons.push('WEAK ×1.5');
    if (vulnMult > 1) reasons.push('VULN ×1.4');
    if (execMult > 1) reasons.push(`EXEC ×${execMult}`);
    const isSuper = reasons.length > 0;
    return {
      isAttack: true,
      estDmg: totalEst,
      hits,
      perHitEst,
      prefix,
      amtLabel,
      badgeText: `${prefix} ${amtLabel}`,
      weakMult,
      vulnMult,
      execMult,
      isSuper,
      reasons,
      atkSlot: slotObj,
      slotObj,
    };
  }

  function previewAttackDamage(attacker, target, stormCount = 0, slotId = null, friendlySlots = []) {
    return previewMoveOutcome(attacker, target, slotId, stormCount, friendlySlots);
  }

  // ---------- Telegraphed Enemy Intent ----------
  function previewEnemyIntent(enemy, enemySlotIdx, playerSlots, stormCount = 0) {
    if (!enemy || enemy.hp <= 0) return null;
    const tIdx = pickTargetSlot(enemySlotIdx, playerSlots);
    const target = tIdx >= 0 ? playerSlots[tIdx] : null;
    const atkSlot = enemy.getAttackSlot();
    const p = previewMoveOutcome(enemy, target, atkSlot.id, stormCount);
    const baseLabel = tIdx >= 0 ? `${p.prefix} ${p.amtLabel} → S${tIdx + 1}` : `${p.prefix} ${p.amtLabel}`;
    const label = baseLabel + (p.isSuper ? ' ▲' : '');
    const tooltip = `${enemy.name} (${atkSlot.name} ⚡${atkSlot.cost}) → ${tIdx >= 0 ? `S${tIdx + 1} (${target ? target.name : 'Empty'})` : 'No target'} · ~${p.estDmg} DMG on Solid 2d6${p.reasons.length ? ` · ${p.reasons.join(', ')}` : ''}`;
    return {
      targetSlotIdx: tIdx,
      estDmg: p.estDmg,
      hits: p.hits,
      label,
      isSuper: p.isSuper,
      reasons: p.reasons,
      tooltip,
    };
  }

  // ---------- Execute Active Targeted Skill (Non-2d6 Moves + Legacy applyPlaySlot Compat) ----------
  function executeTargetedSkill({
    actor, slotId, actorSlotIdx = 0, targetSlotIdx = -1,
    friendlySlots = [], enemySlots = [], drawFn, grantEnergyFn,
  }) {
    const slotObj = (slotId && KIT_SLOTS[slotId]) || (actor ? actor.getPlaySlot() : KIT_SLOTS.play_war_cry);
    const id = slotObj.id;
    const isAllySkill = slotObj.targetType === 'ally';

    let eIdx = targetSlotIdx;
    if (!isAllySkill && (eIdx < 0 || !enemySlots[eIdx] || enemySlots[eIdx].hp <= 0)) {
      eIdx = pickTargetSlot(actorSlotIdx >= 0 ? actorSlotIdx : 1, enemySlots);
    }
    let aIdx = targetSlotIdx;
    if (isAllySkill && (aIdx < 0 || !friendlySlots[aIdx] || friendlySlots[aIdx].hp <= 0)) {
      if (id === 'play_sanctuary' || id === 'trg_overheal') aIdx = _pickLowestHpSlot(friendlySlots);
      else if (id === 'play_entrench') {
        const topSh = _pickHighestShieldSlot(friendlySlots);
        aIdx = topSh >= 0 ? topSh : (actorSlotIdx >= 0 && friendlySlots[actorSlotIdx] ? actorSlotIdx : _pickLowestHpSlot(friendlySlots));
      } else if (id === 'play_blood_ritual') {
        aIdx = _pickHighestHpSlot(friendlySlots);
      } else {
        aIdx = (actorSlotIdx >= 0 && friendlySlots[actorSlotIdx] && friendlySlots[actorSlotIdx].hp > 0)
          ? actorSlotIdx
          : _pickLowestHpSlot(friendlySlots);
      }
    }

    const foe = eIdx >= 0 ? enemySlots[eIdx] : null;
    const ally = aIdx >= 0 ? friendlySlots[aIdx] : actor;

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
      const pFoe = foe;
      if (pFoe) {
        if (pFoe.poison > 0) {
          const added = Math.min(80, pFoe.poison);
          pFoe.poison += added;
          poisonDeltas.push({ slotIdx: eIdx, add: added, total: pFoe.poison, doubled: true });
          detail = `CATALYST ×2! ${pFoe.name} → ☠${pFoe.poison}!`;
        } else {
          pFoe.poison += 4;
          poisonDeltas.push({ slotIdx: eIdx, add: 4, total: pFoe.poison, doubled: false });
          detail = `+4 Poison → ${pFoe.name} (☠${pFoe.poison})!`;
        }
      } else {
        detail = 'No foes on board.';
      }
    } else if (id === 'play_fumes') {
      enemySlots.forEach((f, i) => {
        if (f && f.hp > 0) {
          const add = i === eIdx ? 5 : 3;
          f.poison += add;
          poisonDeltas.push({ slotIdx: i, add, total: f.poison, doubled: false });
        }
      });
      detail = poisonDeltas.length ? `+5 Poison (${foe ? foe.name : 'target'}) & +3 others!` : 'No foes to poison.';
    } else if (id === 'play_fortify') {
      if (ally) {
        const selfAmt = ally.addShield(28);
        if (aIdx >= 0) allySlotsHit.push({ slotIdx: aIdx, kind: 'shield', amount: selfAmt });
        [aIdx - 1, aIdx + 1].forEach(i => {
          if (friendlySlots[i] && friendlySlots[i].hp > 0) {
            const a = friendlySlots[i].addShield(12);
            allySlotsHit.push({ slotIdx: i, kind: 'shield', amount: a });
          }
        });
        detail = `+28 Shield → ${ally.name} (+12 adj.)!`;
      }
    } else if (id === 'play_entrench') {
      if (ally) {
        if (ally.shield > 0) {
          const add = Math.min(100, ally.shield);
          ally.addShield(add);
          if (aIdx >= 0) allySlotsHit.push({ slotIdx: aIdx, kind: 'shield', amount: add, doubled: true });
          detail = `ENTRENCH ×2! ${ally.name} → ⛨${ally.shield}!`;
        } else {
          const add = ally.addShield(26);
          if (aIdx >= 0) allySlotsHit.push({ slotIdx: aIdx, kind: 'shield', amount: add });
          detail = `+26 Shield → ${ally.name}!`;
        }
      }
    } else if (id === 'play_spark_draw') {
      if (ally) {
        const sh = ally.addShield(12);
        if (aIdx >= 0) allySlotsHit.push({ slotIdx: aIdx, kind: 'shield', amount: sh });
      }
      drawnCount = drawFn ? drawFn(2) : 0;
      detail = drawnCount > 0
        ? `+12 ⛨ & Drew +${drawnCount} card${drawnCount > 1 ? 's' : ''}!`
        : '+12 Shield (Hand full / deck empty).';
    } else if (id === 'play_overcharge') {
      energyGain = 2;
      if (grantEnergyFn) grantEnergyFn(2);
      if (foe) {
        const zRes = _applyDirectDamage(foe, 16, false);
        instantHits.push({ targetSlotIdx: eIdx, dmg: zRes.total, hpDmg: zRes.hpDmg, shielded: zRes.shielded, isMagic: true });
        enemySlotsHit.push(eIdx);
        detail = `${zRes.total} Zap → ${foe.name} & +2⚡ Energy!`;
      } else {
        detail = '+2⚡ Energy!';
      }
    } else if (id === 'play_war_cry') {
      friendlySlots.forEach((u, i) => {
        if (u && u.hp > 0) {
          const amt = i === aIdx ? 12 : 6;
          u.tempAtkBuff += amt;
          allySlotsHit.push({ slotIdx: i, kind: 'atk', amount: amt });
        }
      });
      detail = ally ? `+12 ATK → ${ally.name} (+6 other allies)!` : '+8 ATK to allies!';
    } else if (id === 'play_mark') {
      if (foe) {
        const dRes = _applyDirectDamage(foe, 10, false);
        foe.vulnerable = Math.max(foe.vulnerable, 2);
        instantHits.push({ targetSlotIdx: eIdx, dmg: dRes.total, hpDmg: dRes.hpDmg, shielded: dRes.shielded, isMagic: false });
        vulnSlotIdx = eIdx;
        enemySlotsHit.push(eIdx);
        detail = `10 DMG & Vulnerable (×1.4) → ${foe.name}!`;
      } else {
        detail = 'No foes on board.';
      }
    } else if (id === 'play_sky_dive') {
      if (foe && actor) {
        const weak = isSuperEffective(actor.affinity, foe.affinity) ? 1.5 : 1.0;
        const vuln = foe.vulnerable > 0 ? 1.4 : 1.0;
        const raw = Math.max(8, Math.round((actor.effectiveAtk * 1.15 - foe.def * 0.45) * weak * vuln));
        const dRes = _applyDirectDamage(foe, raw, false);
        instantHits.push({ targetSlotIdx: eIdx, dmg: dRes.total, hpDmg: dRes.hpDmg, shielded: dRes.shielded, isMagic: false });
        enemySlotsHit.push(eIdx);
        detail = `Sky Dive ${dRes.total} DMG → ${foe.name}!`;
      } else {
        detail = 'No foes on board.';
      }
    } else if (id === 'play_ignite') {
      if (foe) {
        const dRes = _applyDirectDamage(foe, 14, false);
        foe.burn += 5;
        instantHits.push({ targetSlotIdx: eIdx, dmg: dRes.total, hpDmg: dRes.hpDmg, shielded: dRes.shielded, isMagic: true });
        burnDeltas.push({ slotIdx: eIdx, add: 5, total: foe.burn });
        enemySlotsHit.push(eIdx);
        detail = `14 Fire DMG +5 Burn → ${foe.name}!`;
      } else {
        detail = 'No foes on board.';
      }
    } else if (id === 'play_combust') {
      if (!foe) {
        detail = 'No foes on board.';
      } else {
        foe.burn += 3;
        burnDeltas.push({ slotIdx: eIdx, add: 3, total: foe.burn });
        let totalBoom = 0;
        enemySlots.forEach((f, i) => {
          if (f && f.hp > 0 && f.burn > 0) {
            const boomDmg = Math.round(f.burn * 2.5);
            const dRes = _applyDirectDamage(f, boomDmg, false);
            totalBoom += dRes.total;
            instantHits.push({ targetSlotIdx: i, dmg: dRes.total, hpDmg: dRes.hpDmg, shielded: dRes.shielded, isMagic: true });
            enemySlotsHit.push(i);
          }
        });
        detail = `COMBUST! ${totalBoom} total Burn DMG!`;
      }
    } else if (id === 'play_sanctuary') {
      if (ally) {
        const res = ally.healWithOverheal(30, true);
        if (aIdx >= 0) {
          if (res.healed > 0) allySlotsHit.push({ slotIdx: aIdx, kind: 'heal', amount: res.healed });
          if (res.shielded > 0) allySlotsHit.push({ slotIdx: aIdx, kind: 'shield', amount: res.shielded });
        }
        detail = res.healed > 0 && res.shielded > 0
          ? `+${res.healed} HP & +${res.shielded} Overheal ⛨ → ${ally.name}!`
          : res.shielded > 0
            ? `+${res.shielded} Overheal ⛨ → ${ally.name}!`
            : `+${res.healed} HP → ${ally.name}!`;
      }
    } else if (id === 'play_blood_ritual') {
      const donor = ally;
      let paid = 0;
      if (donor) {
        paid = Math.min(8, Math.max(0, donor.hp - 1));
        if (paid > 0) {
          donor.hp -= paid;
          if (aIdx >= 0) allySlotsHit.push({ slotIdx: aIdx, kind: 'hpCost', amount: paid });
        }
      }
      energyGain = 2;
      if (grantEnergyFn) grantEnergyFn(2);
      friendlySlots.forEach((u, i) => {
        if (u && u.hp > 0) {
          u.tempAtkBuff += 10;
          allySlotsHit.push({ slotIdx: i, kind: 'atk', amount: 10 });
        }
      });
      detail = paid > 0 ? `−${paid} HP → +2⚡ & +10 All ATK!` : '+2⚡ & +10 All ATK!';
    } else if (id === 'trg_barricade') {
      if (ally) {
        const sh = ally.addShield(32);
        ally.def += 3;
        ally.noShieldDecay = true;
        if (aIdx >= 0) allySlotsHit.push({ slotIdx: aIdx, kind: 'shield', amount: sh });
        detail = `+32 Shield & +3 DEF → ${ally.name} (no decay)!`;
      }
    } else if (id === 'trg_counter') {
      if (ally) {
        const sh = ally.addShield(24);
        ally.atk += 6;
        if (aIdx >= 0) {
          allySlotsHit.push({ slotIdx: aIdx, kind: 'shield', amount: sh });
          allySlotsHit.push({ slotIdx: aIdx, kind: 'atk', amount: 6 });
        }
        detail = `+24 Shield & +6 ATK → ${ally.name}!`;
      }
    } else if (id === 'trg_fury') {
      if (ally) {
        const gainAtk = ally.furyStacks < 3 ? 10 : 4;
        ally.furyStacks++;
        ally.atk += gainAtk;
        const sh = ally.addShield(12);
        if (aIdx >= 0) {
          allySlotsHit.push({ slotIdx: aIdx, kind: 'atk', amount: gainAtk });
          allySlotsHit.push({ slotIdx: aIdx, kind: 'shield', amount: sh });
        }
        detail = `+${gainAtk} Perm ATK & +12 ⛨ → ${ally.name}!`;
      }
    } else if (id === 'trg_wildfire') {
      if (!foe) {
        detail = 'No foes on board.';
      } else {
        const dRes = _applyDirectDamage(foe, 12, false);
        instantHits.push({ targetSlotIdx: eIdx, dmg: dRes.total, hpDmg: dRes.hpDmg, shielded: dRes.shielded, isMagic: true });
        enemySlotsHit.push(eIdx);
        enemySlots.forEach((f, i) => {
          if (f && f.hp > 0) {
            f.burn += 4;
            burnDeltas.push({ slotIdx: i, add: 4, total: f.burn });
          }
        });
        detail = `12 Fire DMG → ${foe.name} & +4 Burn ALL foes!`;
      }
    } else if (id === 'trg_overheal') {
      if (ally) {
        const res = ally.healWithOverheal(26, true);
        ally.atk += 4;
        if (aIdx >= 0) {
          if (res.healed > 0) allySlotsHit.push({ slotIdx: aIdx, kind: 'heal', amount: res.healed });
          if (res.shielded > 0) allySlotsHit.push({ slotIdx: aIdx, kind: 'shield', amount: res.shielded });
          allySlotsHit.push({ slotIdx: aIdx, kind: 'atk', amount: 4 });
        }
        detail = res.healed > 0 && res.shielded > 0
          ? `+${res.healed} HP, +${res.shielded} ⛨ & +4 ATK → ${ally.name}!`
          : res.shielded > 0
            ? `+${res.shielded} Overheal ⛨ & +4 ATK → ${ally.name}!`
            : `+${res.healed} HP & +4 ATK → ${ally.name}!`;
      }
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
    };
  }

  // Legacy compatibility wrapper
  function applyPlaySlot(opts = {}) {
    const slotObj = opts.actor ? opts.actor.getPlaySlot() : null;
    return executeTargetedSkill({
      ...opts,
      slotId: opts.slotId || (slotObj && slotObj.id),
      targetSlotIdx: typeof opts.targetSlotIdx === 'number' ? opts.targetSlotIdx : -1,
    });
  }

  // ---------- Start-of-Side-Turn Status Ticks (Poison Only — Zero Passive Auto-Casts) ----------
  function triggerTurnStart(actor, side) {
    const events = [];
    if (actor.poison > 0 && actor.hp > 0) {
      const dmg = actor.poison * 3;
      actor.hp = Math.max(0, actor.hp - dmg);
      actor.poison = Math.max(0, actor.poison - 1);
      events.push({ side, actor, kind: 'poison', amount: dmg, remaining: actor.poison, tone: 'poison', summary: `Poison ticks for −${dmg} HP (☠${actor.poison} left).` });
    }
    return events;
  }

  // ---------- Active 2d6 Attack / Offensive Move Resolution (Zero Passive Auto-Procs) ----------
  function resolveAttack(attacker, defender, attackerSide, defenderSide, ctx = {}) {
    const stormCount = ctx.stormCount || 0;
    const friendlySlots = ctx.friendlySlots || [];
    const enemySlots = ctx.enemySlots || [];
    const atkSlot = (ctx.slotId && KIT_SLOTS[ctx.slotId] && isAttackMove(KIT_SLOTS[ctx.slotId]))
      ? KIT_SLOTS[ctx.slotId]
      : attacker.getAttackSlot();
    const abilityEvents = [];

    // Pre-hit active move effects (e.g. Iron Thorns / Fortress Cannon self-shield)
    let selfShieldGained = 0;
    if (atkSlot.preSelfShield) {
      selfShieldGained = attacker.addShield(atkSlot.preSelfShield);
    }
    if (atkSlot.selfSpdAdd) {
      attacker.spd += atkSlot.selfSpdAdd;
    }

    const roll = roll2d6();
    const loadedBonus = atkSlot.rollBonus || 0;
    const effectiveTotal = Math.min(12, roll.total + loadedBonus);
    const evalRoll = eval2d6(effectiveTotal, !!atkSlot.highCrit);

    const hitCount = atkSlot.hits || 1;
    const stormBonusPerHit = atkSlot.stormDmgPer ? atkSlot.stormDmgPer * stormCount : 0;
    const weakMult = isSuperEffective(attacker.affinity, defender.affinity) ? 1.5 : 1.0;
    const vulnMult = defender.vulnerable > 0 ? 1.4 : 1.0;
    const execMult = (atkSlot.executeMult && defender.hp < defender.maxHp * 0.5) ? atkSlot.executeMult : 1.0;

    const teamSh = friendlySlots.reduce((s, u) => s + (u && u.hp > 0 ? u.shield : 0), 0);
    const shieldSlamBonus = (atkSlot.shieldSlamPct ? Math.round(attacker.shield * atkSlot.shieldSlamPct) : 0)
      + (atkSlot.teamShieldPct ? Math.round(teamSh * atkSlot.teamShieldPct) : 0);
    const poisonPayoffBonus = atkSlot.poisonBurstPer ? defender.poison * atkSlot.poisonBurstPer : 0;

    let totalDamage = 0;
    let totalHpDamage = 0;
    let totalShieldAbsorbed = 0;
    let healTotal = 0;
    let shieldFromOverhealTotal = 0;
    let allyHealInfo = null;
    let poisonAdded = 0;
    let burnAdded = 0;
    const hitsDetail = [];

    for (let h = 0; h < hitCount; h++) {
      if (defender.hp <= 0 || attacker.hp <= 0) break;
      const rawPerHit = attacker.effectiveAtk * atkSlot.mult
        + (h === 0 ? shieldSlamBonus : 0)
        + stormBonusPerHit
        - defender.def * (0.90 / hitCount);
      let dmg = Math.max(4, Math.round(rawPerHit * evalRoll.mult * weakMult * vulnMult * execMult));
      if (h === 0 && poisonPayoffBonus > 0) {
        dmg += poisonPayoffBonus;
        abilityEvents.push({
          side: attackerSide, actor: attacker, slotId: atkSlot.id, name: atkSlot.name,
          tone: 'poison', toast: `+${poisonPayoffBonus} PSN BOOM!`, summary: `${atkSlot.name} dealt +${poisonPayoffBonus} Poison bonus DMG!`,
        });
      }

      const dRes = _applyDirectDamage(defender, dmg, false);
      totalDamage += dRes.total;
      totalHpDamage += dRes.hpDmg;
      totalShieldAbsorbed += dRes.shielded;
      hitsDetail.push({ dmg: dRes.total, hpDmg: dRes.hpDmg, shielded: dRes.shielded });

      if (h === 0 && atkSlot.poisonAdd) {
        defender.poison += atkSlot.poisonAdd;
        poisonAdded += atkSlot.poisonAdd;
      }
      if (h === 0 && atkSlot.burnAdd) {
        defender.burn += atkSlot.burnAdd;
        burnAdded += atkSlot.burnAdd;
      }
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

    // Splash damage (Inferno Cleave % or Storm Conduit flat)
    const splashHits = [];
    if ((atkSlot.splashPct || atkSlot.flatSplash) && enemySlots.length && totalDamage > 0) {
      const defIdx = enemySlots.indexOf(defender);
      const spDmg = atkSlot.flatSplash
        ? atkSlot.flatSplash
        : Math.max(4, Math.round(totalDamage * atkSlot.splashPct));
      [defIdx - 1, defIdx + 1].forEach(idx => {
        if (enemySlots[idx] && enemySlots[idx].hp > 0) {
          const r = _applyDirectDamage(enemySlots[idx], spDmg, false);
          splashHits.push({ slotIdx: idx, dmg: r.total });
        }
      });
    }

    // Drain healing (Soul Siphon / Eclipse Harvest)
    if (atkSlot.drainPct && totalDamage > 0 && attacker.hp > 0) {
      const drainAmt = Math.max(4, Math.round(totalDamage * atkSlot.drainPct));
      const hRes = attacker.healWithOverheal(drainAmt, true);
      healTotal += hRes.healed;
      shieldFromOverhealTotal += hRes.shielded;
    }

    // Holy Lance heal lowest ally
    if (atkSlot.healLowestPct && totalDamage > 0 && friendlySlots.length) {
      const lIdx = _pickLowestHpSlot(friendlySlots);
      if (lIdx >= 0) {
        const ally = friendlySlots[lIdx];
        const amt = Math.max(4, Math.round(totalDamage * atkSlot.healLowestPct));
        const hRes = ally.healWithOverheal(amt, true);
        if (hRes.healed > 0 || hRes.shielded > 0) {
          allyHealInfo = { slotIdx: lIdx, healed: hRes.healed, shielded: hRes.shielded };
        }
      }
    }

    // Mirror Echo move copy (explicitly part of using the Mirror Echo move!)
    let copiedSlotObj = null;
    if (atkSlot.copyMove && attacker.hp > 0) {
      const copyable = (defender.kit || []).filter(id => id !== 'trg_mirror' && KIT_SLOTS[id] && !attacker.hasSlot(id));
      if (copyable.length > 0) {
        const bestId = copyable.sort((a, b) => (KIT_SLOTS[b].cost || 1) - (KIT_SLOTS[a].cost || 1))[0];
        const mIdx = attacker.kit.indexOf('trg_mirror');
        if (mIdx >= 0) attacker.kit[mIdx] = bestId;
        attacker.copiedSlotId = bestId;
        copiedSlotObj = KIT_SLOTS[bestId];
        abilityEvents.push({
          side: attackerSide, actor: attacker, slotId: bestId, name: 'Mirror Echo',
          tone: 'magic', toast: `COPIED ${copiedSlotObj.name}!`, summary: `Mirror Echo copied ${copiedSlotObj.name}!`,
        });
      }
    }

    // Solar Supernova active detonate
    let supernovaHit = null;
    if (atkSlot.supernovaBurst && defender.hp > 0 && defender.burn > 0) {
      const dbl = Math.min(40, defender.burn);
      defender.burn += dbl;
      burnAdded += dbl;
      const boom = Math.round(defender.burn * 1.5);
      const bRes = _applyDirectDamage(defender, boom, false);
      supernovaHit = { dmg: bRes.total, burnTotal: defender.burn };
      abilityEvents.push({
        side: attackerSide, actor: attacker, slotId: atkSlot.id, name: 'Solar Supernova',
        tone: 'crit', toast: `SUPERNOVA −${bRes.total}!`, summary: `Solar Supernova doubled Burn→${defender.burn} and exploded for ${bRes.total}!`,
      });
    }

    // Plague Detonate KO spread
    const koPoisonSpreads = [];
    if (atkSlot.koSpreadPoison && defender.hp <= 0 && defender.poison > 1 && enemySlots.length) {
      const defIdx = enemySlots.indexOf(defender);
      const spread = Math.max(1, Math.floor(defender.poison / 2));
      [defIdx - 1, defIdx + 1].forEach(idx => {
        if (enemySlots[idx] && enemySlots[idx].hp > 0) {
          enemySlots[idx].poison += spread;
          koPoisonSpreads.push({ slotIdx: idx, add: spread, total: enemySlots[idx].poison });
        }
      });
    }

    // Eclipse Harvest on KO
    if (atkSlot.harvestOnKo && defender.hp <= 0 && attacker.hp > 0) {
      attacker.atk += 12;
      attacker.maxHp += 24;
      const hRes = attacker.healWithOverheal(38, true);
      healTotal += hRes.healed;
      shieldFromOverhealTotal += hRes.shielded;
      const gainParts = ['+12 ATK', '+24 Max HP'];
      if (hRes.healed > 0) gainParts.push(`+${hRes.healed} HP`);
      if (hRes.shielded > 0) gainParts.push(`+${hRes.shielded}⛨`);
      abilityEvents.push({
        side: attackerSide, actor: attacker, slotId: atkSlot.id, name: 'Eclipse Harvest',
        tone: 'gold', toast: '+12 ATK +24 MAX!', summary: `Eclipse Harvest claimed a soul (${gainParts.join(', ')})!`,
      });
    }

    // Blade Tempest Crit Energy refund (+1⚡ immediate!)
    const instantEnergyGain = (atkSlot.critEnergy && evalRoll.isCrit && attacker.hp > 0) ? atkSlot.critEnergy : 0;
    if (instantEnergyGain > 0) {
      abilityEvents.push({
        side: attackerSide, actor: attacker, slotId: atkSlot.id, name: 'Blade Tempest',
        tone: 'crit', toast: `+${instantEnergyGain}⚡ CRIT!`, summary: `Blade Tempest crit granted +${instantEnergyGain}⚡ Energy!`,
      });
    }

    const drawCount = atkSlot.drawOnCast || 0;

    return {
      attacker, defender, atkSlot,
      roll, effectiveTotal, loadedBonus, evalRoll,
      weakMult, vulnMult, execMult, shieldSlamBonus, poisonPayoffBonus, barricadeCut: 0,
      selfShieldGained,
      hitsDetail, totalDamage, totalHpDamage, totalShieldAbsorbed,
      reflectedTotal: 0, healTotal, shieldFromOverhealTotal, allyHealInfo,
      poisonAdded, burnAdded, poisonSplashHits, splashHits,
      supernovaHit, fortressCannonHit: null, koPoisonSpreads,
      copiedSlotObj, instantEnergyGain, drawCount,
      bonusEnergyEarned: 0, bonusStrikeFromUlt: false, windstepEv: null,
      abilityEvents,
    };
  }

  // ---------- End-of-Round Ticks (Burn, Vulnerable decay, Shield decay) ----------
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
      if (u.shield > 0 && !u.noShieldDecay) {
        const lost = Math.max(1, Math.round(u.shield * 0.30));
        u.shield = Math.max(0, u.shield - lost);
        events.push({ side, slotIdx: idx, actor: u, kind: 'shieldDecay', lost, remaining: u.shield });
      }
    });
    return events;
  }

  // ---------- Apply Gear Upgrade Card to an Entity ----------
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

  // ---------- Unified Opponent AI (Spends Same ⚡ Pool on Card Plays + Board Moves!) ----------
  function decideEnemyTurn({
    hand = [], energy = 0, friendlySlots = [], enemySlots = [],
    aiLevel = 1, stormCount = 0, allowMoves = true,
  }) {
    if (energy <= 0) return { action: 'end' };

    const openSlots = [];
    const livingAllies = [];
    const equippableAllies = [];
    for (let i = 0; i < 3; i++) {
      const u = friendlySlots[i];
      if (!u || u.hp <= 0) openSlots.push(i);
      else {
        livingAllies.push({ unit: u, slotIdx: i });
        if ((u.attachedItems || []).length < 3) equippableAllies.push({ unit: u, slotIdx: i });
      }
    }
    const livingFoes = [];
    for (let i = 0; i < 3; i++) {
      const f = enemySlots[i];
      if (f && f.hp > 0) livingFoes.push({ unit: f, slotIdx: i });
    }

    const candidates = [];

    // 1. Deploy Fighter to open lane (NO Combo Cast when full!)
    if (openSlots.length > 0) {
      hand.forEach((card, handIdx) => {
        if (!card || card.cardType === 'item') return;
        const cost = getBaseCost(card);
        if (cost > energy) return;
        let bestSlot = openSlots[0];
        let bestLaneBonus = 0;
        if (aiLevel >= 2) {
          let bestLs = -999;
          openSlots.forEach(sIdx => {
            const opp = enemySlots[sIdx];
            let ls = 0;
            if (opp && opp.hp > 0) {
              if (isSuperEffective(card.affinity, opp.affinity)) ls += 18;
              if (isSuperEffective(opp.affinity, card.affinity)) ls -= 10;
            }
            if (ls > bestLs) { bestLs = ls; bestSlot = sIdx; }
          });
          bestLaneBonus = Math.max(0, bestLs);
        }
        // Strongly prioritize deploying at least 1–2 fighters onto the board
        const boardUrgency = livingAllies.length === 0 ? 95 : livingAllies.length === 1 ? 38 : 16;
        const score = boardUrgency + card.rarityTier * 7 + bestLaneBonus + (aiLevel === 1 ? rollDie(6) : 0);
        candidates.push({ action: 'play', handIdx, slotIdx: bestSlot, cost, score });
      });
    }

    // 2. Equip Gear onto a living ally
    if (equippableAllies.length > 0) {
      hand.forEach((card, handIdx) => {
        if (!card || card.cardType !== 'item') return;
        const cost = getBaseCost(card);
        if (cost > energy) return;
        const up = card.upgrade || {};
        let bestAlly = equippableAllies[0].slotIdx;
        let bestSc = -999;
        equippableAllies.forEach(a => {
          let s = a.unit.effectiveAtk * 0.4 + a.unit.rarityTier * 5;
          if (up.grantSlotId && a.unit.kit.length < 4 && !a.unit.hasSlot(up.grantSlotId)) s += 26;
          if (a.unit.archetype === card.archetype) s += 14;
          if (up.heal && a.unit.hp < a.unit.maxHp * 0.75) s += 20;
          if (s > bestSc) { bestSc = s; bestAlly = a.slotIdx; }
        });
        candidates.push({ action: 'equip', handIdx, slotIdx: bestAlly, cost, score: 24 + bestSc * 0.5 });
      });
    }

    // 3. Use an active Move on a living board fighter (each move usable 1×/turn, costs ⚡)
    if (allowMoves && livingAllies.length > 0) {
      livingAllies.forEach(({ unit, slotIdx }) => {
        const used = unit.usedMoveIds || [];
        (unit.kit || []).forEach(slotId => {
          if (used.includes(slotId)) return;
          const sl = KIT_SLOTS[slotId];
          if (!sl) return;
          const cost = sl.cost || 1;
          if (cost > energy) return;

          if (sl.targetType === 'enemy') {
            if (livingFoes.length === 0) return;
            livingFoes.forEach(({ unit: foe, slotIdx: fIdx }) => {
              let sc = 22;
              if (isAttackMove(sl)) {
                const p = previewMoveOutcome(unit, foe, slotId, stormCount, friendlySlots);
                sc = 26 + p.estDmg * 0.55;
                if (p.estDmg >= foe.hp) sc += 55;
                if (p.weakMult > 1) sc += 18;
                if (fIdx === slotIdx) sc += 5;
              } else {
                const id = sl.id;
                if (id === 'play_overcharge') sc = 56;
                else if (id === 'play_catalyst') sc = foe.poison >= 4 ? 54 : 18;
                else if (id === 'play_fumes') sc = 28 + livingFoes.length * 7;
                else if (id === 'play_combust') sc = foe.burn >= 4 ? 52 : 24;
                else if (id === 'play_ignite') sc = 34;
                else if (id === 'play_mark') sc = foe.vulnerable > 0 ? 16 : 36;
                else if (id === 'trg_wildfire') sc = 32 + livingFoes.length * 6;
              }
              if (aiLevel === 1) sc += rollDie(6) - 3;
              candidates.push({
                action: 'move',
                actorSlotIdx: slotIdx,
                slotId,
                targetType: 'enemy',
                targetSlotIdx: fIdx,
                cost,
                score: sc,
              });
            });
          } else {
            // Ally-targeted move
            livingAllies.forEach(({ unit: ally, slotIdx: aIdx }) => {
              let sc = 20;
              const id = sl.id;
              if (id === 'play_blood_ritual') sc = (ally.hp > 38 && energy <= 2 && livingFoes.length > 0) ? 55 : -10;
              else if (id === 'play_spark_draw') sc = hand.length <= 2 ? 38 : 20;
              else if (id === 'play_sanctuary' || id === 'trg_overheal') {
                const missing = ally.maxHp - ally.hp;
                sc = missing > 20 ? 44 : 20;
              } else if (id === 'play_entrench') {
                sc = ally.shield >= 16 ? 46 : 24;
              } else if (id === 'play_fortify' || id === 'trg_barricade' || id === 'trg_counter') {
                sc = ally.shield < 20 ? 32 : 18;
              } else if (id === 'play_war_cry' || id === 'trg_fury') {
                sc = livingFoes.length > 0 ? 34 : 14;
              }
              if (aiLevel === 1) sc += rollDie(6) - 3;
              if (sc > 0) {
                candidates.push({
                  action: 'move',
                  actorSlotIdx: slotIdx,
                  slotId,
                  targetType: 'ally',
                  targetSlotIdx: aIdx,
                  cost,
                  score: sc,
                });
              }
            });
          }
        });
      });
    }

    if (candidates.length === 0) return { action: 'end' };
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0];
  }

  // ---------- Smart Synergy-Sequencing Player Auto Mode AI ----------
  function decideAutoTurn({
    hand = [], energy = 0, friendlySlots = [], enemySlots = [],
    stormCount = 0, prizes = 0,
  }) {
    if (energy <= 0) return { action: 'end' };

    const openSlots = [];
    const livingAllies = [];
    const equippableAllies = [];
    for (let i = 0; i < 3; i++) {
      const u = friendlySlots[i];
      if (!u || u.hp <= 0) openSlots.push(i);
      else {
        livingAllies.push({ unit: u, slotIdx: i });
        if ((u.attachedItems || []).length < 3) equippableAllies.push({ unit: u, slotIdx: i });
      }
    }
    const livingFoes = [];
    for (let i = 0; i < 3; i++) {
      const f = enemySlots[i];
      if (f && f.hp > 0) livingFoes.push({ unit: f, slotIdx: i });
    }

    // Inspect remaining unused moves across our board so setup moves fire BEFORE payoff moves
    const remainingSlots = new Set();
    let unusedAttackCount = 0;
    livingAllies.forEach(({ unit }) => {
      const used = unit.usedMoveIds || [];
      (unit.kit || []).forEach(id => {
        if (!used.includes(id) && KIT_SLOTS[id]) {
          remainingSlots.add(id);
          if (isAttackMove(KIT_SLOTS[id])) unusedAttackCount++;
        }
      });
    });

    const candidates = [];

    // 1. Deploy Fighter to optimal lane (prioritize board presence + affinity advantage)
    if (openSlots.length > 0) {
      hand.forEach((card, handIdx) => {
        if (!card || card.cardType === 'item') return;
        const cost = getBaseCost(card);
        if (cost > energy) return;
        let bestSlot = openSlots[0];
        let bestLs = -999;
        openSlots.forEach(sIdx => {
          const opp = enemySlots[sIdx];
          let ls = sIdx === 1 ? 2 : 0;
          if (opp && opp.hp > 0) {
            if (isSuperEffective(card.affinity, opp.affinity)) ls += 24;
            if (isSuperEffective(opp.affinity, card.affinity)) ls -= 14;
          }
          if (ls > bestLs) { bestLs = ls; bestSlot = sIdx; }
        });
        const boardUrgency = livingAllies.length === 0 ? 130 : livingAllies.length === 1 ? 52 : 24;
        // Extra bonus if we still have ⚡ left after deploying to immediately use one of its moves!
        const canActAfter = (energy - cost) >= 1 ? 14 : 0;
        const score = boardUrgency + card.rarityTier * 8 + Math.max(-8, bestLs) + canActAfter;
        candidates.push({ action: 'play', handIdx, slotIdx: bestSlot, cost, score });
      });
    }

    // 2. Equip Gear onto best living ally (especially before that ally attacks or when granting a new move)
    if (equippableAllies.length > 0) {
      hand.forEach((card, handIdx) => {
        if (!card || card.cardType !== 'item') return;
        const cost = getBaseCost(card);
        if (cost > energy) return;
        const up = card.upgrade || {};
        let bestAlly = equippableAllies[0].slotIdx;
        let bestSc = -999;
        equippableAllies.forEach(({ unit, slotIdx }) => {
          const used = unit.usedMoveIds || [];
          const hasUnusedAtk = (unit.kit || []).some(id => !used.includes(id) && isAttackMove(KIT_SLOTS[id]));
          let s = unit.effectiveAtk * 0.35 + unit.rarityTier * 5;
          if (up.grantSlotId && unit.kit.length < 4 && !unit.hasSlot(up.grantSlotId)) {
            s += (energy - cost >= 1) ? 42 : 26;
          }
          if (up.atk && hasUnusedAtk && energy - cost >= 1) s += 24;
          if (unit.archetype === card.archetype) s += 14;
          if (up.heal && unit.hp < unit.maxHp * 0.7) s += 28;
          if (up.shield && unit.hp < unit.maxHp * 0.6) s += 18;
          if (s > bestSc) { bestSc = s; bestAlly = slotIdx; }
        });
        candidates.push({ action: 'equip', handIdx, slotIdx: bestAlly, cost, score: 30 + bestSc * 0.55 });
      });
    }

    // 3. Execute active Moves with setup -> payoff sequencing and focus-fire lethal scoring
    if (livingAllies.length > 0) {
      livingAllies.forEach(({ unit, slotIdx }) => {
        const used = unit.usedMoveIds || [];
        (unit.kit || []).forEach(slotId => {
          if (used.includes(slotId)) return;
          const sl = KIT_SLOTS[slotId];
          if (!sl) return;
          const cost = sl.cost || 1;
          if (cost > energy) return;

          if (sl.targetType === 'enemy') {
            if (livingFoes.length === 0) return;
            livingFoes.forEach(({ unit: foe, slotIdx: fIdx }) => {
              let sc = 24;
              const id = sl.id;
              const missingRatio = 1 - (foe.hp / Math.max(1, foe.maxHp));
              if (isAttackMove(sl)) {
                const p = previewMoveOutcome(unit, foe, slotId, stormCount, friendlySlots);
                sc = 30 + p.estDmg * 0.62 + missingRatio * 16;
                if (p.estDmg >= foe.hp + foe.shield) {
                  sc += (prizes >= 2) ? 170 : 88; // Prioritize KO Star / match-winning KO!
                }
                if (p.weakMult > 1) sc += 20;
                if (p.vulnMult > 1) sc += 14;
                // Hold payoff detonators briefly if an affordable setup move can double them first!
                if (id === 'ult_plague_burst' && remainingSlots.has('play_catalyst') && energy >= cost + 1 && foe.poison >= 3) sc -= 28;
                if ((id === 'atk_shield_slam' || id === 'ult_fortress_slam') && remainingSlots.has('play_entrench') && energy >= cost + 1 && unit.shield >= 14) sc -= 26;
                if (id === 'ult_supernova' && (remainingSlots.has('play_ignite') || remainingSlots.has('trg_wildfire')) && energy >= cost + 1) sc -= 20;
                // Apply Poison/Burn before Catalyst/Combust
                if (sl.poisonAdd && (remainingSlots.has('play_catalyst') || remainingSlots.has('ult_plague_burst')) && energy >= 2) sc += 18;
                if (sl.burnAdd && (remainingSlots.has('play_combust') || remainingSlots.has('ult_supernova')) && energy >= 2) sc += 16;
              } else {
                if (id === 'play_overcharge') sc = 96; // +2⚡ net +1⚡ + 16 Zap: always fire early!
                else if (id === 'play_mark') {
                  sc = foe.vulnerable > 0 ? 18 : (energy >= 2 && unusedAttackCount > 0 ? 74 : 40);
                } else if (id === 'play_catalyst') {
                  sc = foe.poison >= 6 ? 82 : foe.poison >= 3 ? 60 : 20;
                } else if (id === 'play_fumes') {
                  sc = 34 + livingFoes.length * 10 + (remainingSlots.has('play_catalyst') && energy >= 2 ? 18 : 0);
                } else if (id === 'play_ignite') {
                  sc = 40 + (remainingSlots.has('play_combust') && energy >= 2 ? 22 : 0);
                } else if (id === 'trg_wildfire') {
                  sc = 38 + livingFoes.length * 9 + (remainingSlots.has('play_combust') && energy >= 2 ? 20 : 0);
                } else if (id === 'play_combust') {
                  const totalBurn = livingFoes.reduce((s, x) => s + x.unit.burn, 0) + 3;
                  sc = totalBurn >= 8 ? 80 : totalBurn >= 5 ? 56 : 26;
                }
              }
              candidates.push({
                action: 'move',
                actorSlotIdx: slotIdx,
                slotId,
                targetType: 'enemy',
                targetSlotIdx: fIdx,
                cost,
                score: sc,
              });
            });
          } else {
            // Ally-targeted move
            livingAllies.forEach(({ unit: ally, slotIdx: aIdx }) => {
              let sc = 20;
              const id = sl.id;
              const missing = ally.maxHp - ally.hp;
              if (id === 'play_blood_ritual') {
                sc = (ally.hp > 34 && livingFoes.length > 0) ? 92 : -15;
              } else if (id === 'play_war_cry') {
                sc = (livingFoes.length > 0 && energy >= 2 && unusedAttackCount > 0)
                  ? (aIdx === slotIdx || (ally.kit || []).some(k => !(ally.usedMoveIds || []).includes(k) && isAttackMove(KIT_SLOTS[k])) ? 72 : 58)
                  : 24;
              } else if (id === 'trg_fury') {
                const allyCanAtk = (ally.kit || []).some(k => !(ally.usedMoveIds || []).includes(k) && isAttackMove(KIT_SLOTS[k]));
                sc = (allyCanAtk && energy >= 2 ? 64 : 42) + ally.rarityTier * 2;
              } else if (id === 'play_spark_draw') {
                sc = hand.length <= 2 ? 56 : hand.length <= 3 ? 38 : 22;
              } else if (id === 'play_sanctuary' || id === 'trg_overheal') {
                sc = missing >= 32 ? 70 : missing >= 16 ? 48 : 26;
              } else if (id === 'play_fortify' || id === 'trg_barricade' || id === 'trg_counter') {
                const feedsSlam = (ally.hasSlot('atk_shield_slam') || remainingSlots.has('ult_fortress_slam') || remainingSlots.has('play_entrench')) && energy >= 2;
                sc = (ally.shield < 24 ? 42 : 26) + (feedsSlam ? 24 : 0) + (ally.hp < ally.maxHp * 0.5 ? 18 : 0);
              } else if (id === 'play_entrench') {
                const feedsSlam = (ally.hasSlot('atk_shield_slam') || remainingSlots.has('ult_fortress_slam')) && energy >= 2;
                sc = ally.shield >= 24 ? (74 + (feedsSlam ? 16 : 0)) : ally.shield >= 12 ? 48 : 24;
              }
              if (sc > 0) {
                candidates.push({
                  action: 'move',
                  actorSlotIdx: slotIdx,
                  slotId,
                  targetType: 'ally',
                  targetSlotIdx: aIdx,
                  cost,
                  score: sc,
                });
              }
            });
          }
        });
      });
    }

    if (candidates.length === 0) return { action: 'end' };
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0];
  }

  // ---------- Post-Battle Skill Grade ----------
  function computeSkillGrade({ victory, playerPrizes, enemyPrizes, peakPoison, peakShield, peakBurn, peakStorm, upgradesApplied = 0 }) {
    let score = 0;
    if (victory) score += 54;
    score += playerPrizes * 8;
    score -= enemyPrizes * 6;
    if (peakPoison >= 14) score += 16;
    else if (peakPoison >= 7) score += 8;
    if (peakShield >= 45) score += 16;
    else if (peakShield >= 25) score += 8;
    if (peakBurn >= 12) score += 16;
    else if (peakBurn >= 6) score += 8;
    if (peakStorm >= 4) score += 16;
    else if (peakStorm >= 3) score += 10;
    if (upgradesApplied >= 1) score += 8;

    let grade = 'C';
    if (victory && score >= 80) grade = 'S';
    else if (victory && score >= 62) grade = 'A';
    else if (score >= 42) grade = 'B';

    const highlights = [];
    if (victory && enemyPrizes === 0) highlights.push('3–0 Sweep');
    if (peakPoison >= 7) highlights.push(`☠${peakPoison} Peak PSN`);
    if (peakShield >= 25) highlights.push(`⛨${peakShield} Peak Shield`);
    if (peakBurn >= 6) highlights.push(`🔥${peakBurn} Peak Burn`);
    if (peakStorm >= 3) highlights.push(`⚡${peakStorm} Actions/Turn`);
    if (upgradesApplied >= 1) highlights.push(`⚙${upgradesApplied} Gear`);
    return { grade, score, summary: highlights.length ? highlights.join(' · ') : (victory ? 'Clean Duel!' : 'Try again.') };
  }

  // Backwards-compat no-op stubs so external callers never throw
  function triggerStormConduits() { return []; }
  function triggerMirrorEcho() { return null; }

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
    getSlotCost,
    isAttackMove,
    rollFateEnergyDie,
    eval2d6,
    KIT_SLOTS,
    Entity,
    pickTargetSlot,
    previewMoveOutcome,
    previewAttackDamage,
    previewEnemyIntent,
    executeTargetedSkill,
    applyPlaySlot,
    applyItemUpgrade,
    triggerStormConduits,
    triggerMirrorEcho,
    triggerTurnStart,
    resolveAttack,
    triggerRoundEnd,
    decideEnemyTurn,
    decideAutoTurn,
    computeSkillGrade,
  };
})(typeof window !== 'undefined' ? window : globalThis);
