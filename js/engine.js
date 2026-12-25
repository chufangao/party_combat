/* =================================================================
   Pocket Arena — Streamlined 4-Stat Dice Combat Engine
   Stats: HP, ATK, DEF, SPD (zero MP/mana clutter).
   RNG:   100% dice-based via rollDie(sides) & roll2d6().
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
    return 1 + Math.floor(Math.random() * sides);
  }
  function roll2d6() {
    const d1 = rollDie(6);
    const d2 = rollDie(6);
    return { d1, d2, total: d1 + d2 };
  }

  // ---------- Affinity Weakness Matrix (1.5× DMG) ----------
  // Martial > Arcane > Venom > Martial; Radiant <-> Infernal; Colossal <-> Draconic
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

  // ---------- Clean 2d6 Attack Roll Brackets ----------
  function eval2d6(total, highCrit = false) {
    const critMin = highCrit ? 10 : 11;
    if (total === 2)      return { mult: 0.50, label: 'FUMBLE',   tone: 'fumble', isCrit: false, isFumble: true };
    if (total <= 5)       return { mult: 0.80, label: 'WEAK HIT', tone: 'weak',   isCrit: false, isFumble: false };
    if (total <= 8)       return { mult: 1.00, label: 'SOLID',    tone: '',       isCrit: false, isFumble: false };
    if (total < critMin)  return { mult: 1.25, label: 'STRONG',   tone: 'strong', isCrit: false, isFumble: false };
    return                       { mult: 1.50, label: 'CRITICAL', tone: 'crit',   isCrit: true,  isFumble: false };
  }

  // ---------- Simplified Move Catalog (every card has 2: Basic [1–3] & Sig [4–6]) ----------
  const MOVES = {
    // Basic (Roll 1–3)
    'Quick Strike':   { name: 'Quick Strike',   mult: 1.00, isMagic: false, effect: 'none',      shortDesc: 'Steady physical blow.' },
    'Arcane Bolt':    { name: 'Arcane Bolt',    mult: 1.00, isMagic: true,  effect: 'none',      shortDesc: 'Steady arcane pulse.' },
    'Shield Bash':    { name: 'Shield Bash',    mult: 0.90, isMagic: false, effect: 'guard',     shortDesc: 'Next hit taken −20%.' },
    'Venom Dart':     { name: 'Venom Dart',     mult: 0.85, isMagic: false, effect: 'poison',    shortDesc: '1d6 (4+): Poison foe.' },
    'Radiant Spark':  { name: 'Radiant Spark',  mult: 1.00, isMagic: true,  effect: 'none',      shortDesc: 'Crisp beam of dawn.' },
    'Ember Claw':     { name: 'Ember Claw',     mult: 1.05, isMagic: false, effect: 'none',      shortDesc: 'Scorching slash.' },
    'Stone Fist':     { name: 'Stone Fist',     mult: 1.00, isMagic: false, effect: 'none',      shortDesc: 'Heavy granite punch.' },
    'Jade Fang':      { name: 'Jade Fang',      mult: 1.00, isMagic: true,  effect: 'none',      shortDesc: 'Swift draconic bite.' },

    // Signature (Roll 4–6)
    'Heavy Cleave':   { name: 'Heavy Cleave',   mult: 1.32, isMagic: false, effect: 'highCrit',  shortDesc: 'Crits on 10–12 (2d6).' },
    'Siphon Strike':  { name: 'Siphon Strike',  mult: 1.12, isMagic: false, effect: 'lifesteal', shortDesc: 'Heals 30% of DMG dealt.' },
    'Starfall Blast': { name: 'Starfall Blast', mult: 1.28, isMagic: true,  effect: 'highCrit',  shortDesc: 'Crits on 10–12 (2d6).' },
    'Plague Flask':   { name: 'Plague Flask',   mult: 1.05, isMagic: true,  effect: 'poison',    shortDesc: '1d6 (4+): Poison foe.' },
    'Reckless Rush':  { name: 'Reckless Rush',  mult: 1.42, isMagic: false, effect: 'recoil',    shortDesc: 'Huge blow; −10% recoil.' },
    'Holy Lance':     { name: 'Holy Lance',     mult: 1.24, isMagic: true,  effect: 'lifesteal', shortDesc: 'Heals 30% of DMG dealt.' },
    'Hellfire Slam':  { name: 'Hellfire Slam',  mult: 1.38, isMagic: false, effect: 'recoil',    shortDesc: 'Fierce slam; −10% recoil.' },
    'Titan Crash':    { name: 'Titan Crash',    mult: 1.35, isMagic: false, effect: 'guard',     shortDesc: 'Crushing hit; −20% next.' },
    'Draco Tempest':  { name: 'Draco Tempest',  mult: 1.36, isMagic: true,  effect: 'highCrit',  shortDesc: 'Crits on 10–12 (2d6).' },
    'Crown Judgment': { name: 'Crown Judgment', mult: 1.38, isMagic: true,  effect: 'lifesteal', shortDesc: 'Heals 30% of DMG dealt.' },
    'Eclipse Ruin':   { name: 'Eclipse Ruin',   mult: 1.40, isMagic: true,  effect: 'highCrit',  shortDesc: 'Crits on 10–12 (2d6).' },
  };

  // ---------- 11 Crystal-Clear Named Abilities (1 per card) ----------
  const ABILITIES = {
    iron_guard: {
      id: 'iron_guard', name: 'Iron Guard', trigger: 'DEFEND', diceRule: 'Always',
      shortText: 'Take −25% DMG from attacks.',
      fullText: 'Stalwart plating reduces all incoming attack damage by 25%.',
      tone: 'shield',
    },
    battle_fury: {
      id: 'battle_fury', name: 'Battle Fury', trigger: 'TURN', diceRule: 'Always',
      shortText: '+4 ATK after each attack (max +16).',
      fullText: 'After attacking, permanently gains +4 ATK for the rest of the bout (up to +16 total).',
      tone: 'buff',
    },
    mend: {
      id: 'mend', name: 'Mend', trigger: 'TURN', diceRule: 'Always',
      shortText: 'Heal 12% Max HP each turn.',
      fullText: 'At the start of its turn, restores 12% of its Maximum HP.',
      tone: 'heal',
    },
    venom_fang: {
      id: 'venom_fang', name: 'Venom Fang', trigger: 'ON HIT', diceRule: '1d6: 4+',
      shortText: '1d6 (4+): Poison (−10% HP/turn).',
      fullText: 'After landing a hit, rolls 1d6. On 4–6, the foe becomes Poisoned and loses 10% Max HP each turn.',
      tone: 'poison',
    },
    windstep: {
      id: 'windstep', name: 'Windstep', trigger: 'TURN', diceRule: '1d6: 5+',
      shortText: '1d6 (5+): Take a bonus strike!',
      fullText: 'After attacking, rolls 1d6. On 5–6, takes an extra turn immediately (max 1 bonus turn in a row).',
      tone: 'spd',
    },
    mirror_mask: {
      id: 'mirror_mask', name: 'Mirror Mask', trigger: 'START', diceRule: '1d6: 3+',
      shortText: '1d6 (3+): Copy foe’s Ability.',
      fullText: 'At bout start, rolls 1d6. On 3–6, copies the opponent’s Ability for the rest of the bout.',
      tone: 'magic',
    },
    counter_ward: {
      id: 'counter_ward', name: 'Counter Ward', trigger: 'DEFEND', diceRule: '1d6: 4+',
      shortText: '1d6 (4+): Halve & reflect 50% hit.',
      fullText: 'When hit by an attack, rolls 1d6. On 4–6, cuts the damage in half and reflects 50% back at the attacker.',
      tone: 'shield',
    },
    titan_shell: {
      id: 'titan_shell', name: 'Titan Shell', trigger: 'START', diceRule: 'Always',
      shortText: 'Start with a 25% HP Shield.',
      fullText: 'At bout start, creates a stone shield worth 25% of Maximum HP that absorbs incoming hits first.',
      tone: 'shield',
    },
    dragon_breath: {
      id: 'dragon_breath', name: 'Dragon Breath', trigger: 'ON HIT', diceRule: '1d6: 4+',
      shortText: '1d6 (4+): +35% scorching DMG.',
      fullText: 'When attacking, rolls 1d6. On 4–6, scorching flames add +35% bonus damage to the hit.',
      tone: 'crit',
    },
    divine_aegis: {
      id: 'divine_aegis', name: 'Divine Aegis', trigger: 'START', diceRule: 'Always',
      shortText: '+15% ATK & DEF; heal 20% on KO.',
      fullText: 'At bout start, boosts ATK and DEF by +15%. Restores 20% Max HP upon defeating an opponent.',
      tone: 'gold',
    },
    eclipse_drain: {
      id: 'eclipse_drain', name: 'Eclipse Drain', trigger: 'ON HIT', diceRule: '1d6: 4+',
      shortText: '1d6 (4+): Drain 30% DMG & +3 ATK.',
      fullText: 'After landing a hit, rolls 1d6. On 4–6, drains 30% of damage dealt as HP and gains +3 ATK.',
      tone: 'crit',
    },
  };

  // ---------- Streamlined 4-Stat Entity ----------
  class Entity {
    constructor({
      name = 'Contender', hp = 100, atk = 34, def = 10, spd = 10,
      moves = ['Quick Strike', 'Heavy Cleave'],
      abilityId = 'iron_guard',
      cardId = null, rarityTier = 1, affinity = 'martial', artKey = 'human',
    } = {}) {
      this.name = name;
      this.cardId = cardId;
      this.rarityTier = rarityTier;
      this.affinity = affinity;
      this.artKey = artKey;

      this.hp = Math.round(hp);
      this.maxHp = Math.round(hp);
      this.atk = Math.round(atk);
      this.def = Math.round(def);
      this.spd = Math.round(spd);

      this.moves = moves.slice(0, 2);
      this.baseAbilityId = abilityId;
      this.activeAbilityId = abilityId;

      // Transient bout state
      this.shield = 0;
      this.maxShield = 0;
      this.poisoned = false;
      this.guardReady = false;
      this.furyStacks = 0;

      this.baseStats = { hp: this.maxHp, atk: this.atk, def: this.def, spd: this.spd };
    }

    get ability() {
      return ABILITIES[this.activeAbilityId] || ABILITIES.iron_guard;
    }

    resetForNextBout() {
      this.atk = this.baseStats.atk;
      this.def = this.baseStats.def;
      this.spd = this.baseStats.spd;
      this.shield = 0;
      this.maxShield = 0;
      this.guardReady = false;
      this.furyStacks = 0;
      this.poisoned = false;
      this.activeAbilityId = this.baseAbilityId;
      this.hp = clip(this.hp, 0, this.maxHp);
    }

    clone() {
      return new Entity({
        name: this.name,
        hp: this.maxHp,
        atk: this.baseStats.atk,
        def: this.baseStats.def,
        spd: this.baseStats.spd,
        moves: this.moves.slice(),
        abilityId: this.baseAbilityId,
        cardId: this.cardId,
        rarityTier: this.rarityTier,
        affinity: this.affinity,
        artKey: this.artKey,
      });
    }
  }

  // ---------- Initiative Roll: 1d20 + SPD ----------
  function rollInitiative(e1, e2) {
    const d1 = rollDie(20);
    const d2 = rollDie(20);
    const t1 = d1 + e1.spd;
    const t2 = d2 + e2.spd;
    let tieRoll = null;
    let winner;
    if (t1 > t2) winner = 'e1';
    else if (t2 > t1) winner = 'e2';
    else if (e1.spd !== e2.spd) winner = e1.spd > e2.spd ? 'e1' : 'e2';
    else {
      tieRoll = rollDie(6);
      winner = tieRoll >= 4 ? 'e1' : 'e2';
    }
    return { d1, d2, s1: e1.spd, s2: e2.spd, t1, t2, tieRoll, winner };
  }

  // ---------- Move Selection Roll: 1d6 (1–3 Basic, 4–6 Signature) ----------
  function rollMoveChoice(entity) {
    const die = rollDie(6);
    const idx = die <= 3 ? 0 : 1;
    const moveName = entity.moves[idx] || entity.moves[0];
    const move = MOVES[moveName] || MOVES['Quick Strike'];
    return { die, slot: idx === 0 ? 'Basic' : 'Signature', move };
  }

  // ---------- Start-of-Bout Ability Triggers ----------
  function triggerStartAbilities(e1, e2) {
    const events = [];
    const applyStart = (actor, foe, side) => {
      const ab = actor.ability;
      if (ab.id === 'mirror_mask') {
        const die = rollDie(6);
        if (die >= 3 && foe.baseAbilityId !== 'mirror_mask') {
          actor.activeAbilityId = foe.baseAbilityId;
          const copied = ABILITIES[actor.activeAbilityId];
          events.push({
            side, actor, abilityId: 'mirror_mask', abilityName: 'Mirror Mask',
            trigger: 'START', die, targetVal: 3, succeeded: true, tone: 'magic',
            summary: `d6=${die} (need 3+) → Copied ${copied.name}!`,
            toast: `Copied ${copied.name}!`,
          });
          // Apply copied START effect immediately if applicable
          if (copied.trigger === 'START') applyStart(actor, foe, side);
        } else {
          events.push({
            side, actor, abilityId: 'mirror_mask', abilityName: 'Mirror Mask',
            trigger: 'START', die, targetVal: 3, succeeded: false, tone: 'muted',
            summary: `d6=${die} (need 3+) → Failed to copy.`,
            toast: `Missed (d6=${die})`,
          });
        }
      } else if (ab.id === 'titan_shell') {
        const amt = Math.round(actor.maxHp * 0.25);
        actor.shield = amt;
        actor.maxShield = amt;
        events.push({
          side, actor, abilityId: ab.id, abilityName: ab.name,
          trigger: 'START', die: null, targetVal: null, succeeded: true, tone: 'shield',
          summary: `Raised a ${amt} HP Stone Shield (25% Max HP)!`,
          toast: `+${amt} Shield`,
        });
      } else if (ab.id === 'divine_aegis') {
        const atkGain = Math.max(2, Math.round(actor.atk * 0.15));
        const defGain = Math.max(1, Math.round(actor.def * 0.15));
        actor.atk += atkGain;
        actor.def += defGain;
        events.push({
          side, actor, abilityId: ab.id, abilityName: ab.name,
          trigger: 'START', die: null, targetVal: null, succeeded: true, tone: 'gold',
          summary: `Blessed with +${atkGain} ATK & +${defGain} DEF!`,
          toast: `+${atkGain} ATK / +${defGain} DEF`,
        });
      }
    };
    applyStart(e1, e2, 'player');
    applyStart(e2, e1, 'enemy');
    return events;
  }

  // ---------- Start-of-Turn Ability & Poison Ticks ----------
  function triggerTurnStart(actor, side) {
    const events = [];
    if (actor.poisoned && actor.hp > 0) {
      const dmg = Math.max(4, Math.round(actor.maxHp * 0.10));
      actor.hp = Math.max(0, actor.hp - dmg);
      events.push({
        side, actor, kind: 'poison', amount: dmg, tone: 'poison',
        summary: `Poison ticks for −${dmg} HP (10% Max HP).`,
        toast: `−${dmg} POISON`,
      });
    }
    if (actor.hp > 0 && actor.activeAbilityId === 'mend' && actor.hp < actor.maxHp) {
      const heal = Math.max(5, Math.round(actor.maxHp * 0.12));
      const actual = Math.min(actor.maxHp - actor.hp, heal);
      actor.hp += actual;
      events.push({
        side, actor, kind: 'ability', abilityId: 'mend', abilityName: 'Mend',
        trigger: 'TURN', die: null, succeeded: true, amount: actual, tone: 'heal',
        summary: `Mend restored +${actual} HP (12% Max HP).`,
        toast: `+${actual} HP`,
      });
    }
    return events;
  }

  // ---------- Full Dice-Based Attack Resolution ----------
  function resolveAttack(attacker, defender, attackerSide, defenderSide, forcedMoveChoice = null) {
    const moveChoice = forcedMoveChoice || rollMoveChoice(attacker);
    const move = moveChoice.move;
    const roll = roll2d6();
    const evalRoll = eval2d6(roll.total, move.effect === 'highCrit');

    // Transparent damage breakdown
    const baseDmg = Math.max(5, Math.round(attacker.atk * move.mult - defender.def));
    const weakMult = isSuperEffective(attacker.affinity, defender.affinity) ? 1.5 : 1.0;
    let dmg = Math.max(3, Math.round(baseDmg * evalRoll.mult * weakMult));

    const abilityEvents = [];
    let dragonBonus = 0;

    // Attacker ON HIT: Dragon Breath
    if (attacker.activeAbilityId === 'dragon_breath') {
      const die = rollDie(6);
      if (die >= 4) {
        dragonBonus = Math.round(dmg * 0.35);
        dmg += dragonBonus;
        abilityEvents.push({
          side: attackerSide, actor: attacker, abilityId: 'dragon_breath', abilityName: 'Dragon Breath',
          trigger: 'ON HIT', die, targetVal: 4, succeeded: true, tone: 'crit',
          summary: `d6=${die} (need 4+) → +${dragonBonus} scorching DMG (+35%)!`,
          toast: `+${dragonBonus} FIRE DMG`,
        });
      } else {
        abilityEvents.push({
          side: attackerSide, actor: attacker, abilityId: 'dragon_breath', abilityName: 'Dragon Breath',
          trigger: 'ON HIT', die, targetVal: 4, succeeded: false, tone: 'muted',
          summary: `d6=${die} (need 4+) → Embers fizzled.`,
          toast: `No bonus (d6=${die})`,
        });
      }
    }

    // Move Shield Bash guard reduction
    let guardCut = 0;
    if (defender.guardReady) {
      defender.guardReady = false;
      guardCut = Math.round(dmg * 0.20);
      dmg = Math.max(2, dmg - guardCut);
    }

    // Defender DEFEND: Iron Guard
    let ironGuardCut = 0;
    if (defender.activeAbilityId === 'iron_guard') {
      ironGuardCut = Math.round(dmg * 0.25);
      dmg = Math.max(2, dmg - ironGuardCut);
      abilityEvents.push({
        side: defenderSide, actor: defender, abilityId: 'iron_guard', abilityName: 'Iron Guard',
        trigger: 'DEFEND', die: null, targetVal: null, succeeded: true, tone: 'shield',
        summary: `Reduced hit by −25% (−${ironGuardCut} DMG).`,
        toast: `−${ironGuardCut} BLOCKED`,
      });
    }

    // Defender DEFEND: Counter Ward
    let reflectedDamage = 0;
    if (defender.activeAbilityId === 'counter_ward' && dmg > 0) {
      const die = rollDie(6);
      if (die >= 4) {
        reflectedDamage = Math.round(dmg * 0.50);
        dmg = Math.max(1, dmg - reflectedDamage);
        abilityEvents.push({
          side: defenderSide, actor: defender, abilityId: 'counter_ward', abilityName: 'Counter Ward',
          trigger: 'DEFEND', die, targetVal: 4, succeeded: true, tone: 'shield',
          summary: `d6=${die} (need 4+) → Cut hit 50% & reflected ${reflectedDamage} DMG!`,
          toast: `REFLECT ${reflectedDamage}`,
        });
      } else {
        abilityEvents.push({
          side: defenderSide, actor: defender, abilityId: 'counter_ward', abilityName: 'Counter Ward',
          trigger: 'DEFEND', die, targetVal: 4, succeeded: false, tone: 'muted',
          summary: `d6=${die} (need 4+) → Ward missed.`,
          toast: `Ward missed (d6=${die})`,
        });
      }
    }

    // Apply Shield first, then HP
    let shieldAbsorbed = 0;
    let hpDamage = dmg;
    if (defender.shield > 0) {
      shieldAbsorbed = Math.min(defender.shield, hpDamage);
      defender.shield -= shieldAbsorbed;
      hpDamage -= shieldAbsorbed;
    }
    defender.hp = Math.max(0, defender.hp - hpDamage);

    // Apply reflected & recoil damage to attacker
    let recoilDamage = 0;
    if (move.effect === 'recoil') {
      recoilDamage = Math.max(3, Math.round(dmg * 0.10));
    }
    if (reflectedDamage + recoilDamage > 0) {
      attacker.hp = Math.max(0, attacker.hp - (reflectedDamage + recoilDamage));
    }

    // Move secondary effects
    let healAmt = 0;
    let poisonedByMove = false;
    let moveEffectDie = null;
    if (move.effect === 'lifesteal' && dmg > 0 && attacker.hp > 0) {
      const want = Math.max(3, Math.round(dmg * 0.30));
      healAmt = Math.min(attacker.maxHp - attacker.hp, want);
      attacker.hp += healAmt;
    } else if (move.effect === 'guard') {
      attacker.guardReady = true;
    } else if (move.effect === 'poison' && defender.hp > 0) {
      moveEffectDie = rollDie(6);
      if (moveEffectDie >= 4 && !defender.poisoned) {
        defender.poisoned = true;
        poisonedByMove = true;
      }
    }

    // Attacker ON HIT: Venom Fang
    if (attacker.activeAbilityId === 'venom_fang' && defender.hp > 0 && !defender.poisoned) {
      const die = rollDie(6);
      if (die >= 4) {
        defender.poisoned = true;
        abilityEvents.push({
          side: attackerSide, actor: attacker, abilityId: 'venom_fang', abilityName: 'Venom Fang',
          trigger: 'ON HIT', die, targetVal: 4, succeeded: true, tone: 'poison',
          summary: `d6=${die} (need 4+) → Poisoned ${defender.name}!`,
          toast: `POISONED!`,
        });
      } else {
        abilityEvents.push({
          side: attackerSide, actor: attacker, abilityId: 'venom_fang', abilityName: 'Venom Fang',
          trigger: 'ON HIT', die, targetVal: 4, succeeded: false, tone: 'muted',
          summary: `d6=${die} (need 4+) → No poison.`,
          toast: `No poison (d6=${die})`,
        });
      }
    }

    // Attacker ON HIT: Eclipse Drain
    if (attacker.activeAbilityId === 'eclipse_drain' && dmg > 0 && attacker.hp > 0) {
      const die = rollDie(6);
      if (die >= 4) {
        const drain = Math.min(attacker.maxHp - attacker.hp, Math.max(3, Math.round(dmg * 0.30)));
        attacker.hp += drain;
        healAmt += drain;
        attacker.atk += 3;
        abilityEvents.push({
          side: attackerSide, actor: attacker, abilityId: 'eclipse_drain', abilityName: 'Eclipse Drain',
          trigger: 'ON HIT', die, targetVal: 4, succeeded: true, tone: 'crit',
          summary: `d6=${die} (need 4+) → Drained +${drain} HP & +3 ATK!`,
          toast: `+${drain} HP • +3 ATK`,
        });
      } else {
        abilityEvents.push({
          side: attackerSide, actor: attacker, abilityId: 'eclipse_drain', abilityName: 'Eclipse Drain',
          trigger: 'ON HIT', die, targetVal: 4, succeeded: false, tone: 'muted',
          summary: `d6=${die} (need 4+) → Drain missed.`,
          toast: `No drain (d6=${die})`,
        });
      }
    }

    // Attacker TURN (after attack): Battle Fury
    if (attacker.activeAbilityId === 'battle_fury' && attacker.hp > 0 && attacker.furyStacks < 4) {
      attacker.furyStacks++;
      attacker.atk += 4;
      abilityEvents.push({
        side: attackerSide, actor: attacker, abilityId: 'battle_fury', abilityName: 'Battle Fury',
        trigger: 'TURN', die: null, targetVal: null, succeeded: true, tone: 'buff',
        summary: `Gained +4 ATK (${attacker.furyStacks * 4}/16 bonus)!`,
        toast: `+4 ATK`,
      });
    }

    return {
      attacker, defender, moveChoice, move,
      roll, evalRoll,
      baseDmg, weakMult, finalDamage: dmg, hpDamage, shieldAbsorbed,
      guardCut, ironGuardCut, dragonBonus,
      reflectedDamage, recoilDamage, healAmt,
      poisonedByMove, moveEffectDie,
      abilityEvents,
    };
  }

  // ---------- Bonus Turn Check: Windstep (1d6: 5+) ----------
  function checkBonusTurn(attacker, side, alreadyTookBonus) {
    if (alreadyTookBonus || attacker.hp <= 0) return null;
    if (attacker.activeAbilityId !== 'windstep') return null;
    const die = rollDie(6);
    const succeeded = die >= 5;
    return {
      side, actor: attacker, abilityId: 'windstep', abilityName: 'Windstep',
      trigger: 'TURN', die, targetVal: 5, succeeded,
      tone: succeeded ? 'spd' : 'muted',
      summary: succeeded
        ? `d6=${die} (need 5+) → Bonus Strike earned!`
        : `d6=${die} (need 5+) → Normal turn order.`,
      toast: succeeded ? `BONUS TURN!` : `No bonus (d6=${die})`,
    };
  }

  // ---------- On-KO Ability: Divine Aegis heal ----------
  function checkOnKoHeal(winner, side) {
    if (winner.hp > 0 && winner.activeAbilityId === 'divine_aegis' && winner.hp < winner.maxHp) {
      const heal = Math.min(winner.maxHp - winner.hp, Math.round(winner.maxHp * 0.20));
      winner.hp += heal;
      return {
        side, actor: winner, abilityId: 'divine_aegis', abilityName: 'Divine Aegis',
        trigger: 'START', die: null, succeeded: true, tone: 'gold',
        summary: `Restored +${heal} HP after KO (20% Max HP)!`,
        toast: `+${heal} HP`,
      };
    }
    return null;
  }

  global.CombatEngine = {
    clip,
    deepcopy,
    rollDie,
    roll2d6,
    WEAKNESS_MAP,
    isSuperEffective,
    eval2d6,
    MOVES,
    ABILITIES,
    Entity,
    rollInitiative,
    rollMoveChoice,
    triggerStartAbilities,
    triggerTurnStart,
    resolveAttack,
    checkBonusTurn,
    checkOnKoHeal,
  };
})(typeof window !== 'undefined' ? window : globalThis);
