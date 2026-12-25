/* =================================================================
   Pocket Arena — Slay the Spire × Pokémon Pocket Dice Engine
   Stats:   HP, ATK, DEF, SPD
   Deck:    10-card deck, Energy (3 + Fate d6), Resonance discounts,
            On-Play Affinity effects, Combo Cast (full board), Combo Surge!
   RNG:     100% dice-based via rollDie(sides) & roll2d6().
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

  // ---------- Energy Costs & Resonance Discount ----------
  function getBaseCost(rarityTier) {
    if (rarityTier <= 1) return 1;
    if (rarityTier <= 3) return 2;
    return 3;
  }
  function getEffectiveCost(cardOrTier, friendlySlots = []) {
    const tier = typeof cardOrTier === 'number' ? cardOrTier : cardOrTier.rarityTier;
    const aff = typeof cardOrTier === 'object' ? cardOrTier.affinity : null;
    const base = getBaseCost(tier);
    if (!aff) return base;
    const hasMatch = friendlySlots.some(u => u && u.hp > 0 && u.affinity === aff);
    return hasMatch ? Math.max(1, base - 1) : base;
  }
  function rollFateEnergyDie() {
    const die = rollDie(6);
    const bonus = die >= 5 ? 1 : 0;
    return { die, bonus, total: 3 + bonus };
  }

  // ---------- On-Play Affinity Combo Effects ----------
  const ON_PLAY_EFFECTS = {
    martial:  { name: 'War Cry',     short: '+5 All ATK',      desc: 'Buffs all friendly board cards with +5 ATK.', tone: 'buff' },
    arcane:   { name: 'Insight',     short: 'Draw +1',         desc: 'Immediately draw 1 extra card from your deck.', tone: 'magic' },
    venom:    { name: 'Venom Mist',  short: 'Poison Foe',      desc: 'Poisons the opposite (or nearest) enemy (−10% HP/turn).', tone: 'poison' },
    radiant:  { name: 'Sun Ward',    short: '+18 ⛨ & +10 HP',  desc: 'Grants +18 Shield & heals +10 HP on your lowest-HP board ally.', tone: 'gold' },
    infernal: { name: 'Ember Burst', short: '14 DMG +4 ATK',   desc: 'Deals 14 instant fire DMG to foe & +4 ATK (all allies on Combo Cast).', tone: 'crit' },
    colossal: { name: 'Bastion',     short: '+18/+10 Shield',  desc: 'Deploy: +18 self & +10 adj. Shield. Combo Cast: +14 Shield to all allies.', tone: 'shield' },
    draconic: { name: 'Sky Dive',    short: 'Free 65% Hit',    desc: 'Immediately strikes opposite/nearest foe for 65% ATK.', tone: 'crit' },
  };

  // ---------- Clean 2d6 Attack Roll Brackets ----------
  function eval2d6(total, highCrit = false) {
    const critMin = highCrit ? 10 : 11;
    if (total === 2)      return { mult: 0.50, label: 'FUMBLE',   tone: 'fumble', isCrit: false, isFumble: true };
    if (total <= 5)       return { mult: 0.80, label: 'WEAK HIT', tone: 'weak',   isCrit: false, isFumble: false };
    if (total <= 8)       return { mult: 1.00, label: 'SOLID',    tone: '',       isCrit: false, isFumble: false };
    if (total < critMin)  return { mult: 1.25, label: 'STRONG',   tone: 'strong', isCrit: false, isFumble: false };
    return                       { mult: 1.50, label: 'CRITICAL', tone: 'crit',   isCrit: true,  isFumble: false };
  }

  // ---------- Move Catalog (1–3 Basic, 4–6 Signature) ----------
  const MOVES = {
    'Quick Strike':   { name: 'Quick Strike',   mult: 1.00, isMagic: false, effect: 'none',      shortDesc: 'Steady physical blow.' },
    'Arcane Bolt':    { name: 'Arcane Bolt',    mult: 1.00, isMagic: true,  effect: 'none',      shortDesc: 'Steady arcane pulse.' },
    'Shield Bash':    { name: 'Shield Bash',    mult: 0.90, isMagic: false, effect: 'guard',     shortDesc: 'Next hit taken −20%.' },
    'Venom Dart':     { name: 'Venom Dart',     mult: 0.85, isMagic: false, effect: 'poison',    shortDesc: '1d6 (4+): Poison foe.' },
    'Radiant Spark':  { name: 'Radiant Spark',  mult: 1.00, isMagic: true,  effect: 'none',      shortDesc: 'Crisp beam of dawn.' },
    'Ember Claw':     { name: 'Ember Claw',     mult: 1.05, isMagic: false, effect: 'none',      shortDesc: 'Scorching slash.' },
    'Stone Fist':     { name: 'Stone Fist',     mult: 1.00, isMagic: false, effect: 'none',      shortDesc: 'Heavy granite punch.' },
    'Jade Fang':      { name: 'Jade Fang',      mult: 1.00, isMagic: true,  effect: 'none',      shortDesc: 'Swift draconic bite.' },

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

  // ---------- 11 Clear Named Abilities ----------
  const ABILITIES = {
    iron_guard:    { id: 'iron_guard',    name: 'Iron Guard',    trigger: 'DEFEND', diceRule: 'Always',   shortText: 'Take −25% DMG.',               fullText: 'Stalwart plating reduces all incoming attack damage by 25%.', tone: 'shield' },
    battle_fury:   { id: 'battle_fury',   name: 'Battle Fury',   trigger: 'TURN',   diceRule: 'Always',   shortText: '+4 ATK on hit (max +16).',     fullText: 'After attacking, permanently gains +4 ATK for the battle (up to +16).', tone: 'buff' },
    mend:          { id: 'mend',          name: 'Mend',          trigger: 'TURN',   diceRule: 'Always',   shortText: 'Heal 12% Max HP.',             fullText: 'At the start of its turn, restores 12% of its Maximum HP.', tone: 'heal' },
    venom_fang:    { id: 'venom_fang',    name: 'Venom Fang',    trigger: 'ON HIT', diceRule: '1d6: 4+',  shortText: '1d6 (4+): Poison foe.',        fullText: 'After landing a hit, rolls 1d6. On 4–6, inflicts Poison (−10% HP/turn).', tone: 'poison' },
    windstep:      { id: 'windstep',      name: 'Windstep',      trigger: 'TURN',   diceRule: '1d6: 5+',  shortText: '1d6 (5+): Bonus strike!',      fullText: 'After attacking, rolls 1d6. On 5–6, strikes again immediately (max 1 bonus).', tone: 'spd' },
    mirror_mask:   { id: 'mirror_mask',   name: 'Mirror Mask',   trigger: 'START',  diceRule: '1d6: 3+',  shortText: '1d6 (3+): Copy foe Ability.',  fullText: 'On deploy, rolls 1d6. On 3–6, copies an enemy’s Ability.', tone: 'magic' },
    counter_ward:  { id: 'counter_ward',  name: 'Counter Ward',  trigger: 'DEFEND', diceRule: '1d6: 4+',  shortText: '1d6 (4+): Reflect 50% hit.',   fullText: 'When hit, rolls 1d6. On 4–6, cuts hit in half and reflects 50% back.', tone: 'shield' },
    titan_shell:   { id: 'titan_shell',   name: 'Titan Shell',   trigger: 'START',  diceRule: 'Always',   shortText: '25% Max HP Shield.',           fullText: 'On deploy, raises a Stone Shield equal to 25% of Maximum HP.', tone: 'shield' },
    dragon_breath: { id: 'dragon_breath', name: 'Dragon Breath', trigger: 'ON HIT', diceRule: '1d6: 4+',  shortText: '1d6 (4+): +35% fire DMG.',     fullText: 'When attacking, rolls 1d6. On 4–6, scorching flames add +35% DMG.', tone: 'crit' },
    divine_aegis:  { id: 'divine_aegis',  name: 'Divine Aegis',  trigger: 'START',  diceRule: 'Always',   shortText: '+15% ATK/DEF; heal on KO.',    fullText: 'On deploy, boosts ATK & DEF +15%. Restores 20% Max HP upon a KO.', tone: 'gold' },
    eclipse_drain: { id: 'eclipse_drain', name: 'Eclipse Drain', trigger: 'ON HIT', diceRule: '1d6: 4+',  shortText: '1d6 (4+): Drain 30%, +3 ATK.', fullText: 'After landing a hit, rolls 1d6. On 4–6, drains 30% DMG as HP and +3 ATK.', tone: 'crit' },
  };

  // ---------- 4-Stat Board Entity (with Shield & Statuses) ----------
  let entitySeq = 0;

  class Entity {
    constructor({
      name = 'Contender', hp = 100, atk = 34, def = 10, spd = 10,
      moves = ['Quick Strike', 'Heavy Cleave'],
      abilityId = 'iron_guard',
      cardId = null, rarityTier = 1, affinity = 'martial', artKey = 'human', plate = 'std',
    } = {}) {
      this.uid = 'ent_' + (++entitySeq);
      this.name = name;
      this.cardId = cardId;
      this.rarityTier = rarityTier;
      this.affinity = affinity;
      this.artKey = artKey;
      this.plate = plate;

      this.hp = Math.round(hp);
      this.maxHp = Math.round(hp);
      this.atk = Math.round(atk);
      this.def = Math.round(def);
      this.spd = Math.round(spd);

      this.moves = moves.slice(0, 2);
      this.baseAbilityId = abilityId;
      this.activeAbilityId = abilityId;

      this.shield = 0;
      this.maxShield = 0;
      this.poisoned = false;
      this.guardReady = false;
      this.furyStacks = 0;
      this.tempAtkBuff = 0;
      this.baseStats = { hp: this.maxHp, atk: this.atk, def: this.def, spd: this.spd };
    }

    get ability() {
      return ABILITIES[this.activeAbilityId] || ABILITIES.iron_guard;
    }

    get effectiveAtk() {
      return Math.max(1, this.atk + this.tempAtkBuff);
    }

    addShield(amount) {
      const amt = Math.max(0, Math.round(amount));
      if (amt <= 0) return 0;
      this.shield += amt;
      this.maxShield = Math.max(this.maxShield, this.shield, Math.round(this.maxHp * 0.25));
      return amt;
    }

    clearTempBuffs() {
      this.tempAtkBuff = 0;
    }

    clone() {
      return new Entity({
        name: this.name,
        hp: this.maxHp, atk: this.baseStats.atk, def: this.baseStats.def, spd: this.baseStats.spd,
        moves: this.moves.slice(), abilityId: this.baseAbilityId,
        cardId: this.cardId, rarityTier: this.rarityTier, affinity: this.affinity,
        artKey: this.artKey, plate: this.plate,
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

  function previewEnemyIntent(enemy, enemySlotIdx, playerSlots) {
    if (!enemy || enemy.hp <= 0) return null;
    const tIdx = pickTargetSlot(enemySlotIdx, playerSlots);
    const target = tIdx >= 0 ? playerSlots[tIdx] : null;
    const defVal = target ? target.def : 8;
    const mult = target && isSuperEffective(enemy.affinity, target.affinity) ? 1.5 : 1.0;
    const estDmg = Math.max(5, Math.round((enemy.effectiveAtk * 1.15 - defVal) * mult));
    return {
      targetSlotIdx: tIdx,
      estDmg,
      label: tIdx >= 0 ? `⚔ ~${estDmg} → S${tIdx + 1}` : `⚔ ~${estDmg}`,
      isSuper: mult > 1,
    };
  }

  // ---------- Apply On-Play Affinity Combo Effect (Deploy OR Combo Cast) ----------
  function applyOnPlayEffect({ actor, effectAffinity, actorSlotIdx = 1, isSupportCast = false, friendlySlots = [], enemySlots = [], drawFn }) {
    const aff = effectAffinity || actor.affinity;
    const eff = ON_PLAY_EFFECTS[aff] || ON_PLAY_EFFECTS.martial;
    const targetIdx = pickTargetSlot(actorSlotIdx >= 0 ? actorSlotIdx : 1, enemySlots);
    const foe = targetIdx >= 0 ? enemySlots[targetIdx] : null;
    let detail = eff.short;
    let instantHit = null;
    const allySlotsHit = [];
    let poisonedFoe = false;
    let drawnCount = 0;

    if (aff === 'martial') {
      friendlySlots.forEach((u, idx) => {
        if (u && u.hp > 0) {
          u.tempAtkBuff += 5;
          allySlotsHit.push({ slotIdx: idx, kind: 'atk', amount: 5 });
        }
      });
      detail = '+5 ATK to all allies!';
    } else if (aff === 'arcane') {
      drawnCount = drawFn ? drawFn(1) : 0;
      detail = drawnCount > 0 ? 'Drew +1 card!' : 'Deck empty (no draw).';
    } else if (aff === 'venom' && foe) {
      foe.poisoned = true;
      poisonedFoe = true;
      detail = `Poisoned ${foe.name}!`;
    } else if (aff === 'radiant') {
      let lowest = null;
      let lowestIdx = -1;
      friendlySlots.forEach((u, idx) => {
        if (u && u.hp > 0 && (!lowest || (u.hp / u.maxHp) < (lowest.hp / lowest.maxHp))) {
          lowest = u;
          lowestIdx = idx;
        }
      });
      if (!lowest) { lowest = actor; lowestIdx = actorSlotIdx; }
      if (lowest) {
        lowest.addShield(18);
        const healAmt = Math.min(lowest.maxHp - lowest.hp, 10);
        if (healAmt > 0) lowest.hp += healAmt;
        if (lowestIdx >= 0) {
          allySlotsHit.push({ slotIdx: lowestIdx, kind: 'shield', amount: 18 });
          if (healAmt > 0) allySlotsHit.push({ slotIdx: lowestIdx, kind: 'heal', amount: healAmt });
        }
        detail = healAmt > 0 ? `+18 ⛨ & +${healAmt} HP → ${lowest.name}!` : `+18 ⛨ → ${lowest.name}!`;
      }
    } else if (aff === 'infernal') {
      if (isSupportCast) {
        friendlySlots.forEach((u, idx) => {
          if (u && u.hp > 0) {
            u.tempAtkBuff += 4;
            allySlotsHit.push({ slotIdx: idx, kind: 'atk', amount: 4 });
          }
        });
      } else {
        actor.tempAtkBuff += 4;
        if (actorSlotIdx >= 0) allySlotsHit.push({ slotIdx: actorSlotIdx, kind: 'atk', amount: 4 });
      }
      if (foe) {
        let dmg = 14;
        if (foe.shield > 0) {
          const abs = Math.min(foe.shield, dmg);
          foe.shield -= abs; dmg -= abs;
        }
        foe.hp = Math.max(0, foe.hp - dmg);
        instantHit = { targetSlotIdx: targetIdx, dmg: 14, isMagic: true };
        detail = isSupportCast ? `14 Fire DMG → ${foe.name} (+4 All ATK)!` : `14 Fire DMG → ${foe.name} (+4 ATK)!`;
      } else {
        detail = isSupportCast ? '+4 ATK to all allies!' : '+4 ATK!';
      }
    } else if (aff === 'colossal') {
      if (isSupportCast) {
        friendlySlots.forEach((u, idx) => {
          if (u && u.hp > 0) {
            u.addShield(14);
            allySlotsHit.push({ slotIdx: idx, kind: 'shield', amount: 14 });
          }
        });
        detail = '+14 Shield to all allies!';
      } else {
        actor.addShield(18);
        if (actorSlotIdx >= 0) allySlotsHit.push({ slotIdx: actorSlotIdx, kind: 'shield', amount: 18 });
        [actorSlotIdx - 1, actorSlotIdx + 1].forEach(idx => {
          if (friendlySlots[idx] && friendlySlots[idx].hp > 0) {
            friendlySlots[idx].addShield(10);
            allySlotsHit.push({ slotIdx: idx, kind: 'shield', amount: 10 });
          }
        });
        detail = '+18 Shield (+10 adj.)!';
      }
    } else if (aff === 'draconic' && foe) {
      const raw = Math.max(8, Math.round(actor.effectiveAtk * 0.65 - foe.def * 0.5));
      const weak = isSuperEffective(aff, foe.affinity) ? 1.5 : 1.0;
      let total = Math.round(raw * weak);
      let rem = total;
      if (foe.shield > 0) {
        const abs = Math.min(foe.shield, rem);
        foe.shield -= abs; rem -= abs;
      }
      foe.hp = Math.max(0, foe.hp - rem);
      instantHit = { targetSlotIdx: targetIdx, dmg: total, isMagic: false };
      detail = `Sky Dive ${total} DMG → ${foe.name}!`;
    }

    return {
      affinity: aff,
      name: eff.name,
      short: eff.short,
      detail,
      tone: eff.tone,
      instantHit,
      allySlotsHit,
      enemyTargetIdx: targetIdx,
      poisonedFoe,
      drawnCount,
      isSupportCast,
    };
  }

  // ---------- Start / Deploy Abilities ----------
  function triggerDeployAbility(actor, foeSlots, side) {
    const ab = actor.ability;
    const copyableEntries = [];
    foeSlots.forEach((f, idx) => {
      if (f && f.hp > 0 && f.baseAbilityId !== 'mirror_mask') {
        copyableEntries.push({ unit: f, slotIdx: idx });
      }
    });
    if (ab.id === 'mirror_mask') {
      const die = rollDie(6);
      if (die >= 3 && copyableEntries.length > 0) {
        const picked = copyableEntries[rollDie(copyableEntries.length) - 1];
        actor.activeAbilityId = picked.unit.baseAbilityId;
        const copied = ABILITIES[actor.activeAbilityId];
        return {
          side, actor, abilityId: 'mirror_mask', abilityName: 'Mirror Mask',
          trigger: 'START', die, targetVal: 3, succeeded: true, tone: 'magic',
          copiedFromSlotIdx: picked.slotIdx,
          summary: `d6=${die} (need 3+) → Copied ${copied.name}!`,
          toast: `Copied ${copied.name}`,
        };
      }
      return {
        side, actor, abilityId: 'mirror_mask', abilityName: 'Mirror Mask',
        trigger: 'START', die, targetVal: 3, succeeded: false, tone: 'muted',
        copiedFromSlotIdx: -1,
        summary: `d6=${die} (need 3+) → Missed.`,
        toast: `Missed (d6=${die})`,
      };
    }
    if (ab.id === 'titan_shell') {
      const amt = actor.addShield(actor.maxHp * 0.25);
      return {
        side, actor, abilityId: ab.id, abilityName: ab.name,
        trigger: 'START', die: null, targetVal: null, succeeded: true, tone: 'shield',
        summary: `Raised +${amt} HP Stone Shield!`,
        toast: `+${amt} Shield`,
      };
    }
    if (ab.id === 'divine_aegis') {
      const atkGain = Math.max(2, Math.round(actor.atk * 0.15));
      const defGain = Math.max(1, Math.round(actor.def * 0.15));
      actor.atk += atkGain;
      actor.def += defGain;
      return {
        side, actor, abilityId: ab.id, abilityName: ab.name,
        trigger: 'START', die: null, targetVal: null, succeeded: true, tone: 'gold',
        summary: `Blessed +${atkGain} ATK & +${defGain} DEF!`,
        toast: `+${atkGain} ATK / +${defGain} DEF`,
      };
    }
    return null;
  }

  function triggerTurnStart(actor, side) {
    const events = [];
    if (actor.poisoned && actor.hp > 0) {
      const dmg = Math.max(4, Math.round(actor.maxHp * 0.10));
      actor.hp = Math.max(0, actor.hp - dmg);
      events.push({ side, actor, kind: 'poison', amount: dmg, tone: 'poison', summary: `Poison ticks for −${dmg} HP.` });
    }
    if (actor.hp > 0 && actor.activeAbilityId === 'mend' && actor.hp < actor.maxHp) {
      const heal = Math.min(actor.maxHp - actor.hp, Math.max(5, Math.round(actor.maxHp * 0.12)));
      actor.hp += heal;
      events.push({
        side, actor, kind: 'ability', abilityId: 'mend', abilityName: 'Mend',
        trigger: 'TURN', die: null, succeeded: true, amount: heal, tone: 'heal',
        summary: `Healed +${heal} HP (12% Max).`,
        toast: `+${heal} HP`,
      });
    }
    return events;
  }

  function rollMoveChoice(entity) {
    const die = rollDie(6);
    const idx = die <= 3 ? 0 : 1;
    const moveName = entity.moves[idx] || entity.moves[0];
    return { die, idx, slot: idx === 0 ? 'Basic' : 'Signature', move: MOVES[moveName] || MOVES['Quick Strike'] };
  }

  function resolveAttack(attacker, defender, attackerSide, defenderSide, forcedMoveChoice = null) {
    const moveChoice = forcedMoveChoice || rollMoveChoice(attacker);
    const move = moveChoice.move;
    const roll = roll2d6();
    const evalRoll = eval2d6(roll.total, move.effect === 'highCrit');

    const baseDmg = Math.max(5, Math.round(attacker.effectiveAtk * move.mult - defender.def));
    const weakMult = isSuperEffective(attacker.affinity, defender.affinity) ? 1.5 : 1.0;
    let dmg = Math.max(3, Math.round(baseDmg * evalRoll.mult * weakMult));

    const abilityEvents = [];
    let dragonBonus = 0;

    if (attacker.activeAbilityId === 'dragon_breath') {
      const die = rollDie(6);
      if (die >= 4) {
        dragonBonus = Math.round(dmg * 0.35);
        dmg += dragonBonus;
        abilityEvents.push({
          side: attackerSide, actor: attacker, abilityId: 'dragon_breath', abilityName: 'Dragon Breath',
          trigger: 'ON HIT', die, targetVal: 4, succeeded: true, tone: 'crit',
          summary: `d6=${die} (4+) → +${dragonBonus} fire DMG!`,
          toast: `+${dragonBonus} FIRE`,
        });
      }
    }

    let guardCut = 0;
    if (defender.guardReady) {
      defender.guardReady = false;
      guardCut = Math.round(dmg * 0.20);
      dmg = Math.max(2, dmg - guardCut);
    }

    let ironGuardCut = 0;
    if (defender.activeAbilityId === 'iron_guard') {
      ironGuardCut = Math.round(dmg * 0.25);
      dmg = Math.max(2, dmg - ironGuardCut);
      abilityEvents.push({
        side: defenderSide, actor: defender, abilityId: 'iron_guard', abilityName: 'Iron Guard',
        trigger: 'DEFEND', die: null, targetVal: null, succeeded: true, tone: 'shield',
        summary: `Blocked −${ironGuardCut} DMG (−25%).`,
        toast: `−${ironGuardCut} BLOCKED`,
      });
    }

    let reflectedDamage = 0;
    if (defender.activeAbilityId === 'counter_ward' && dmg > 0) {
      const die = rollDie(6);
      if (die >= 4) {
        reflectedDamage = Math.round(dmg * 0.50);
        dmg = Math.max(1, dmg - reflectedDamage);
        abilityEvents.push({
          side: defenderSide, actor: defender, abilityId: 'counter_ward', abilityName: 'Counter Ward',
          trigger: 'DEFEND', die, targetVal: 4, succeeded: true, tone: 'shield',
          summary: `d6=${die} (4+) → Reflected ${reflectedDamage} DMG!`,
          toast: `REFLECT ${reflectedDamage}`,
        });
      }
    }

    let shieldAbsorbed = 0;
    let hpDamage = dmg;
    if (defender.shield > 0) {
      shieldAbsorbed = Math.min(defender.shield, hpDamage);
      defender.shield -= shieldAbsorbed;
      hpDamage -= shieldAbsorbed;
    }
    defender.hp = Math.max(0, defender.hp - hpDamage);

    let recoilDamage = move.effect === 'recoil' ? Math.max(3, Math.round(dmg * 0.10)) : 0;
    if (reflectedDamage + recoilDamage > 0) {
      attacker.hp = Math.max(0, attacker.hp - (reflectedDamage + recoilDamage));
    }

    let healAmt = 0;
    let poisonedByMove = false;
    let moveEffectDie = null;
    if (move.effect === 'lifesteal' && dmg > 0 && attacker.hp > 0) {
      healAmt = Math.min(attacker.maxHp - attacker.hp, Math.max(3, Math.round(dmg * 0.30)));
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

    if (attacker.activeAbilityId === 'venom_fang' && defender.hp > 0 && !defender.poisoned) {
      const die = rollDie(6);
      if (die >= 4) {
        defender.poisoned = true;
        abilityEvents.push({
          side: attackerSide, actor: attacker, abilityId: 'venom_fang', abilityName: 'Venom Fang',
          trigger: 'ON HIT', die, targetVal: 4, succeeded: true, tone: 'poison',
          summary: `d6=${die} (4+) → Poisoned ${defender.name}!`,
          toast: `POISONED!`,
        });
      }
    }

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
          summary: `d6=${die} (4+) → +${drain} HP & +3 ATK!`,
          toast: `+${drain} HP / +3 ATK`,
        });
      }
    }

    if (attacker.activeAbilityId === 'battle_fury' && attacker.hp > 0 && attacker.furyStacks < 4) {
      attacker.furyStacks++;
      attacker.atk += 4;
      abilityEvents.push({
        side: attackerSide, actor: attacker, abilityId: 'battle_fury', abilityName: 'Battle Fury',
        trigger: 'TURN', die: null, targetVal: null, succeeded: true, tone: 'buff',
        summary: `+4 ATK (${attacker.furyStacks * 4}/16)!`,
        toast: `+4 ATK`,
      });
    }

    if (defender.hp <= 0 && attacker.hp > 0 && attacker.activeAbilityId === 'divine_aegis') {
      const heal = Math.min(attacker.maxHp - attacker.hp, Math.round(attacker.maxHp * 0.20));
      attacker.hp += heal;
      healAmt += heal;
      abilityEvents.push({
        side: attackerSide, actor: attacker, abilityId: 'divine_aegis', abilityName: 'Divine Aegis',
        trigger: 'START', die: null, targetVal: null, succeeded: true, tone: 'gold',
        summary: `KO Blessing: +${heal} HP!`,
        toast: `+${heal} HP`,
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

  function checkBonusTurn(attacker, side, alreadyTookBonus) {
    if (alreadyTookBonus || attacker.hp <= 0 || attacker.activeAbilityId !== 'windstep') return null;
    const die = rollDie(6);
    const succeeded = die >= 5;
    return {
      side, actor: attacker, abilityId: 'windstep', abilityName: 'Windstep',
      trigger: 'TURN', die, targetVal: 5, succeeded,
      tone: succeeded ? 'spd' : 'muted',
      summary: succeeded ? `d6=${die} (5+) → Bonus Strike!` : `d6=${die} (5+) → No bonus.`,
      toast: succeeded ? `BONUS TURN!` : `No bonus`,
    };
  }

  global.CombatEngine = {
    clip,
    deepcopy,
    rollDie,
    roll2d6,
    shuffleWithDice,
    WEAKNESS_MAP,
    isSuperEffective,
    getBaseCost,
    getEffectiveCost,
    rollFateEnergyDie,
    ON_PLAY_EFFECTS,
    eval2d6,
    MOVES,
    ABILITIES,
    Entity,
    pickTargetSlot,
    previewEnemyIntent,
    applyOnPlayEffect,
    triggerDeployAbility,
    triggerTurnStart,
    rollMoveChoice,
    resolveAttack,
    checkBonusTurn,
  };
})(typeof window !== 'undefined' ? window : globalThis);
