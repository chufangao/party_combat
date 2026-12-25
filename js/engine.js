/* =================================================================
   Pocket Arena — Combat & Dice Engine
   Faithful port of party_combat/index.html engine, decoupled from
   Phaser and enhanced with tabletop 2d6 / d20 / d6 dice mechanics.
   ================================================================= */
(function (global) {
  'use strict';

  function clip(x, aMin, aMax) {
    if (aMin != null && x < aMin) return aMin;
    if (aMax != null && x > aMax) return aMax;
    return x;
  }
  function randChoice(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }
  function randChoices(arr, weights) {
    const total = weights.reduce((a, b) => a + b, 0);
    if (total <= 0) return arr[Math.floor(Math.random() * arr.length)];
    let r = Math.random() * total;
    for (let i = 0; i < arr.length; i++) {
      r -= weights[i];
      if (r <= 0) return arr[i];
    }
    return arr[arr.length - 1];
  }
  function deepcopy(obj) {
    return JSON.parse(JSON.stringify(obj));
  }
  function fmt(n) {
    return Number(n).toFixed(1);
  }

  // ---------- Dice helpers ----------
  function rollDie(sides = 6) {
    return 1 + Math.floor(Math.random() * sides);
  }
  function roll2d6() {
    const d1 = rollDie(6);
    const d2 = rollDie(6);
    return { d1, d2, total: d1 + d2 };
  }

  // ---------- Base attacks dictionary ----------
  const attacks_dict = {
    'Struggle':  { physical_damage: 1,   magic_damage: 0,   mana_cost: 0,  accuracy: 1.0, types: ['struggle'] },
    'Strike':    { physical_damage: 10,  magic_damage: 0,   mana_cost: 5,  accuracy: 0.9, types: ['basic'] },
    'Blast':     { physical_damage: 0,   magic_damage: 10,  mana_cost: 5,  accuracy: 0.9, types: ['basic'] },
    'Smash':     { physical_damage: 5,   magic_damage: 5,   mana_cost: 5,  accuracy: 0.9, types: ['basic'] },
    'Explosion': { physical_damage: 100, magic_damage: 100, mana_cost: 50, accuracy: 0.5, types: ['self_sacrifice'] },
    'Counter':   { physical_damage: 0,   magic_damage: 0,   mana_cost: 20, accuracy: 1.0, types: ['counter'] },
    'Poison':    { physical_damage: 0,   magic_damage: 0,   mana_cost: 10, accuracy: 1.0, types: ['poison2'] },
  };

  // ---------- Base traits & relics dictionary ----------
  const traits_dict = {
    'Huge Attack':        { type: 'trait:prebattle', save_on_soft_reset: true,  value: 100,  desc: '+20% ATK, −20% SPD at battle start' },
    'Huge Defense':       { type: 'trait:prebattle', save_on_soft_reset: true,  value: 100,  desc: '+20% DEF, −20% SPD at battle start' },
    'Huge Magic Attack':  { type: 'trait:prebattle', save_on_soft_reset: true,  value: 100,  desc: '+20% mATK, −20% HP at battle start' },
    'Huge Magic Defense': { type: 'trait:prebattle', save_on_soft_reset: true,  value: 100,  desc: '+20% mDEF, −20% SPD at battle start' },
    'Huge Speed':         { type: 'trait:prebattle', save_on_soft_reset: true,  value: 100,  desc: '+20% SPD, −20% HP at battle start' },
    'Healer 1':           { type: 'trait:inbattle',  save_on_soft_reset: true,  value: 100,  desc: 'Each turn spends 5% MP to heal 5% Max MP as HP' },
    'Rage':               { type: 'trait:inbattle',  save_on_soft_reset: true,  value: 150,  desc: 'Each turn spends 5% MP for +ATK & +SPD' },
    'Trait Copy':         { type: 'trait:prebattle', save_on_soft_reset: false, value: 200,  desc: 'Rolls d6 to mirror a foe trait at start' },
    'Omniboost':          { type: 'trait:prebattle', save_on_soft_reset: true,  value: 1500, desc: '×1.5 to all combat stats at start' },
    'Omniheal':           { type: 'trait:prebattle', save_on_soft_reset: true,  value: 1000, desc: 'Restores HP & MP to maximum at start' },

    'Counter Shield':     { type: 'trait:prebattle', save_on_soft_reset: false, value: 0,    desc: 'Splits next incoming hit 50/50 with attacker' },
    'Poison 1':           { type: 'trait:inbattle',  save_on_soft_reset: true,  value: 0,    desc: 'Suffers 5% Max HP venom damage each turn' },

    'Holy Body':          { type: 'trait:prebattle', save_on_soft_reset: false, value: 0,    desc: 'Halves Holy cost, boosts ATK/DEF; weak to Demonic' },
    'Demon Body':         { type: 'trait:prebattle', save_on_soft_reset: false, value: 0,    desc: 'Halves Demonic cost, surges ATK; weak to Holy' },
    'Titan Body':         { type: 'trait:prebattle', save_on_soft_reset: false, value: 0,    desc: 'Halves Titanic cost, colossal ATK; weak to Draco' },
    'Dragon Body':        { type: 'trait:prebattle', save_on_soft_reset: false, value: 0,    desc: 'Halves Draco cost, surging mATK; weak to Titanic' },

    'Helmet': { type: 'item:head', save_on_soft_reset: true, value: 0,
      stat_mods: { physical_attack: 0, physical_defense: 5, health: 0, mana: 0, magic_attack: 0, magic_defense: 0, speed: 0 } },
    'Armor':  { type: 'item:body', save_on_soft_reset: true, value: 0,
      stat_mods: { physical_attack: 0, physical_defense: 5, health: 0, mana: 0, magic_attack: 0, magic_defense: 0, speed: 0 } },
    'Boots':  { type: 'item:legs', save_on_soft_reset: true, value: 0,
      stat_mods: { physical_attack: 0, physical_defense: 5, health: 0, mana: 0, magic_attack: 0, magic_defense: 0, speed: 0 } },
    'Gloves': { type: 'item:gloves', save_on_soft_reset: true, value: 0,
      stat_mods: { physical_attack: 0, physical_defense: 5, health: 0, mana: 0, magic_attack: 0, magic_defense: 0, speed: 0 } },
    'Sword':  { type: 'item:weapon', save_on_soft_reset: true, value: 0,
      stat_mods: { physical_attack: 5, physical_defense: 0, health: 0, mana: 0, magic_attack: 0, magic_defense: 0, speed: 0 } },
    'Staff':  { type: 'item:weapon', save_on_soft_reset: true, value: 0,
      stat_mods: { physical_attack: 0, physical_defense: 0, health: 0, mana: 0, magic_attack: 5, magic_defense: 0, speed: 0 } },

    "Monkey's Hairband": { type: 'item:head', save_on_soft_reset: true, value: 0,
      stat_mods: { physical_attack: 0, physical_defense: 60, health: 0, mana: 0, magic_attack: 0, magic_defense: 0, speed: 0 },
      flavor_text: '{} wears a hairband once bound to a fabled monkey king.' },
    "Arthur's Armor": { type: 'item:body', save_on_soft_reset: true, value: 0,
      stat_mods: { physical_attack: 0, physical_defense: 30, health: 0, mana: 0, magic_attack: 0, magic_defense: 30, speed: 0 },
      flavor_text: '{} dons mail forged for a round-table sovereign.' },
    "Merc's Boots": { type: 'item:legs', save_on_soft_reset: true, value: 0,
      stat_mods: { physical_attack: 0, physical_defense: 10, health: 0, mana: 0, magic_attack: 0, magic_defense: 10, speed: 40 },
      flavor_text: '{} laces boots worn by a tireless ancient courier.' },
    "Emperor's Claw": { type: 'item:gloves', save_on_soft_reset: true, value: 0,
      stat_mods: { physical_attack: 0, physical_defense: 20, health: 0, mana: 0, magic_attack: 20, magic_defense: 20, speed: 0 },
      flavor_text: '{} wields a gilded claw brimming with courtly arcana.' },
    "Sidd's Staff": { type: 'item:weapon', save_on_soft_reset: true, value: 0,
      stat_mods: { physical_attack: 0, physical_defense: 0, health: 0, mana: 0, magic_attack: 60, magic_defense: 0, speed: 0 },
      flavor_text: '{} channels a serene staff carried by a sage pacifist.' },
    "Sky Demon's Sword": { type: 'item:weapon', save_on_soft_reset: true, value: 0,
      stat_mods: { physical_attack: 60, physical_defense: 0, health: 0, mana: 0, magic_attack: 0, magic_defense: 0, speed: 0 },
      flavor_text: '{} draws a black-inked blade once feared across the clouds.' },
    'Mark of the Beast': { type: 'item:weapon', save_on_soft_reset: true, value: 0,
      stat_mods: { physical_attack: 30, physical_defense: -10, health: 0, mana: 30, magic_attack: 30, magic_defense: -10, speed: -10 },
      flavor_text: '{} bears a crimson woodblock seal across the shoulder.' },
  };

  function parse_item(itemBase, mods) {
    const item = deepcopy(traits_dict[itemBase]);
    for (const mod of mods) {
      switch (mod) {
        case 'Uncommon':         item.stat_mods.physical_attack *= 1.5; item.stat_mods.physical_defense *= 1.5; break;
        case 'Rare':             item.stat_mods.physical_attack *= 2;   item.stat_mods.physical_defense *= 2;   break;
        case 'Epic':             item.stat_mods.physical_attack *= 3;   item.stat_mods.physical_defense *= 3;   break;
        case 'Masterwork':       item.stat_mods.physical_attack *= 3.5; item.stat_mods.physical_defense *= 3.5; break;
        case 'Pseudo-Legendary': item.stat_mods.physical_attack *= 4.5; item.stat_mods.physical_defense *= 4.5; break;
        case 'Shabby':           item.stat_mods.physical_attack *= 0.5; item.stat_mods.physical_defense *= 0.5; break;
        case 'Worn':             item.stat_mods.physical_attack *= 0.6; item.stat_mods.physical_defense *= 0.6; break;
        case 'Decent':           item.stat_mods.physical_attack *= 0.7; item.stat_mods.physical_defense *= 0.7; break;
        case 'Well-Maintained':  item.stat_mods.physical_attack *= 0.8; item.stat_mods.physical_defense *= 0.8; break;
        case 'Pristine':         break;
        case 'Enchanted':
          // Fixed key names so Enchanted/Blessed magic bonuses actually apply
          item.stat_mods.magic_attack     = (item.stat_mods.magic_attack || 0) + item.stat_mods.physical_attack * 0.8;
          item.stat_mods.magic_defense    = (item.stat_mods.magic_defense || 0) + item.stat_mods.physical_defense * 0.8;
          item.stat_mods.physical_attack  *= 0.8;
          item.stat_mods.physical_defense *= 0.8;
          break;
        case 'Blessed':
          item.stat_mods.magic_attack     = (item.stat_mods.magic_attack || 0) + item.stat_mods.physical_attack;
          item.stat_mods.magic_defense    = (item.stat_mods.magic_defense || 0) + item.stat_mods.physical_defense;
          break;
        default:
          throw new Error(`Item Mod: ${mod} not implemented`);
      }
    }
    return item;
  }

  let _initialized = false;
  function process_items() {
    const prefixMods = ['Uncommon', 'Rare', 'Epic', 'Masterwork', 'Pseudo-Legendary'];
    const condMods = ['Shabby', 'Worn', 'Decent', 'Well-Maintained', 'Pristine'];
    const basicItems = ['Helmet', 'Armor', 'Boots', 'Gloves', 'Sword', 'Staff'];
    const physItems = ['Helmet', 'Armor', 'Boots', 'Gloves'];

    for (const m1 of prefixMods) {
      for (const m2 of condMods) {
        for (const base of basicItems) {
          traits_dict[`${m2} ${m1} ${base}`] = parse_item(base, [m1, m2]);
        }
      }
    }
    for (const m1 of prefixMods.slice(2)) {
      for (const m2 of condMods.slice(2)) {
        for (const base of physItems) {
          traits_dict[`Enchanted ${m2} ${m1} ${base}`] = parse_item(base, [m1, m2, 'Enchanted']);
          traits_dict[`Blessed ${m2} ${m1} ${base}`]   = parse_item(base, [m1, m2, 'Blessed']);
        }
      }
    }
  }

  function parse_attack(base, mods) {
    const attack = deepcopy(attacks_dict[base]);
    for (const mod of mods) {
      switch (mod) {
        case 'Mega':      attack.physical_damage *= 1.75; attack.magic_damage *= 1.75; attack.accuracy *= 0.9; attack.mana_cost *= 2; break;
        case 'Poison':    attack.physical_damage *= 0.75; attack.magic_damage *= 0.75; attack.types.push('poison1'); attack.mana_cost *= 3; break;
        case 'Reckless':  attack.physical_damage *= 2;    attack.magic_damage *= 2;    attack.types.push('self_damage'); attack.mana_cost *= 2; break;
        case 'Strenuous': attack.physical_damage *= 2;    attack.magic_damage *= 2;    attack.types.push('lower_attack'); attack.mana_cost *= 2; break;
        case 'Healing':   attack.types.push('life_steal'); attack.mana_cost *= 2.5; break;
        case 'Holy':      attack.types.push('holy');    attack.physical_damage *= 3; attack.magic_damage *= 3; attack.accuracy *= 1.1; attack.mana_cost *= 5; break;
        case 'Demonic':   attack.types.push('demonic'); attack.physical_damage *= 3; attack.magic_damage *= 3; attack.accuracy *= 1.1; attack.mana_cost *= 5; break;
        case 'Titanic':   attack.types.push('titanic'); attack.physical_damage *= 4; attack.mana_cost *= 5; attack.accuracy *= 0.8; break;
        case 'Draco':     attack.types.push('draco');   attack.magic_damage *= 4;    attack.mana_cost *= 5; attack.accuracy *= 0.8; break;
        default:
          throw new Error(`Attack Mod: ${mod} not implemented`);
      }
    }
    if (attack.types.length > 1 && attack.types.includes('basic')) {
      attack.types = attack.types.filter(t => t !== 'basic');
    }
    return attack;
  }

  function process_attacks() {
    const modsList = ['Mega', 'Poison', 'Reckless', 'Strenuous', 'Healing'];
    const basicAttacks = ['Strike', 'Blast', 'Smash'];
    for (const m1 of modsList) {
      for (const m2 of [...modsList, null]) {
        for (const base of basicAttacks) {
          const nameMods = [m1];
          let name;
          if (m2 !== null) {
            nameMods.push(m2);
            name = (m1 === m2) ? `Double ${m1} ${base}` : `${m1} ${m2} ${base}`;
          } else {
            name = `${m1} ${base}`;
          }
          attacks_dict[name] = parse_attack(base, nameMods);
        }
      }
    }
    for (const m1 of ['Holy', 'Demonic', 'Titanic', 'Draco']) {
      for (const base of basicAttacks) {
        attacks_dict[`${m1} ${base}`] = parse_attack(base, [m1]);
      }
    }
  }

  function ensureInitialized() {
    if (_initialized) return;
    _initialized = true;
    process_attacks();
    process_items();
  }
  ensureInitialized();

  // ---------- trait_apply ----------
  function trait_apply(attacker, traitName, defender = null, events = null) {
    const t = traits_dict[traitName];
    if (!t) return attacker;
    const emit = (msg, cls = 'trait', meta = {}) => {
      if (events) events.push({ msg, cls, trait: traitName, ...meta });
    };

    if (t.type && t.type.startsWith('item:')) {
      const m = t.stat_mods;
      attacker.physical_attack  = clip(attacker.physical_attack  + (m.physical_attack  || 0), 0, null);
      attacker.physical_defense = clip(attacker.physical_defense + (m.physical_defense || 0), 0, null);
      attacker.health           = clip(attacker.health           + (m.health           || 0), 0, attacker.original_health);
      attacker.mana             = clip(attacker.mana             + (m.mana             || 0), 0, attacker.original_mana);
      attacker.magic_attack     = clip(attacker.magic_attack     + (m.magic_attack     || 0), 0, null);
      attacker.magic_defense    = clip(attacker.magic_defense    + (m.magic_defense    || 0), 0, null);
      attacker.speed            = clip(attacker.speed            + (m.speed            || 0), 0, null);
      if (t.flavor_text) emit(t.flavor_text.replace('{}', attacker.name), 'info');
      return attacker;
    }

    if (traitName === 'Huge Attack') {
      attacker.physical_attack *= 1.2; attacker.speed *= 0.8;
      emit(`${attacker.name}'s Huge Attack surged (+20% ATK, −20% SPD)!`);
    } else if (traitName === 'Huge Defense') {
      attacker.physical_defense *= 1.2; attacker.speed *= 0.8;
      emit(`${attacker.name}'s Huge Defense fortified (+20% DEF, −20% SPD)!`);
    } else if (traitName === 'Huge Magic Attack') {
      attacker.magic_attack *= 1.2; attacker.health *= 0.8;
      emit(`${attacker.name}'s Huge Magic Attack flared (+20% mATK, −20% HP)!`);
    } else if (traitName === 'Huge Magic Defense') {
      attacker.magic_defense *= 1.2; attacker.speed *= 0.8;
      emit(`${attacker.name}'s Huge Magic Defense braced (+20% mDEF, −20% SPD)!`);
    } else if (traitName === 'Huge Speed') {
      attacker.speed *= 1.2; attacker.health *= 0.8;
      emit(`${attacker.name}'s Huge Speed quickened (+20% SPD, −20% HP)!`);
    } else if (traitName === 'Healer 1') {
      const amt = attacker.original_mana / 20;
      if (attacker.mana >= amt && attacker.health < attacker.original_health) {
        attacker.health = clip(attacker.health + amt, 0, attacker.original_health);
        attacker.mana   = clip(attacker.mana   - amt, 0, null);
        emit(`${attacker.name}'s Healer 1 restored ${fmt(amt)} HP!`, 'heal', { heal: amt, target: attacker });
      }
    } else if (traitName === 'Rage') {
      const amt = attacker.original_mana / 20;
      if (attacker.mana >= amt) {
        attacker.physical_attack += amt;
        attacker.speed           += amt;
        attacker.mana = clip(attacker.mana - amt, 0, null);
        emit(`${attacker.name}'s Rage raised ATK & SPD by +${fmt(amt)}!`, 'trait');
      }
    } else if (traitName === 'Omniboost') {
      attacker.physical_attack  *= 1.5;
      attacker.physical_defense *= 1.5;
      attacker.magic_attack     *= 1.5;
      attacker.magic_defense    *= 1.5;
      attacker.speed            *= 1.5;
      emit(`${attacker.name}'s Omniboost awakened (×1.5 all stats)!`, 'trait');
    } else if (traitName === 'Omniheal') {
      const prevH = attacker.health, prevM = attacker.mana;
      attacker.health = clip(attacker.health * 2, null, attacker.original_health);
      attacker.mana   = clip(attacker.mana   * 2, null, attacker.original_mana);
      emit(`${attacker.name}'s Omniheal restored ${fmt(attacker.health - prevH)} HP & ${fmt(attacker.mana - prevM)} MP!`, 'heal', { heal: attacker.health - prevH, target: attacker });
    } else if (traitName === 'Trait Copy') {
      if (defender) {
        const copyable = defender.traits.filter(tr => tr !== 'Trait Copy' && tr !== 'Poison 1');
        if (copyable.length > 0) {
          const die = rollDie(6);
          const chosen = copyable[(die - 1) % copyable.length];
          attacker.add_trait(chosen);
          emit(`${attacker.name} rolled d6=${die} and copied ${chosen} from ${defender.name}!`, 'trait', { procDie: die });
          trait_apply(attacker, chosen, defender, events);
        } else {
          emit(`${attacker.name} found no trait to copy from ${defender.name}.`, 'faint');
        }
      }
      attacker.remove_trait('Trait Copy');
    } else if (traitName === 'Counter Shield') {
      // handled inside attack_apply
    } else if (traitName === 'Poison 1') {
      const dmg = attacker.original_health / 20;
      attacker.health = Math.max(0, attacker.health - dmg);
      emit(`${attacker.name} suffered ${fmt(dmg)} poison damage!`, 'damage', { poisonDamage: dmg, target: attacker });
    } else if (traitName === 'Holy Body') {
      attacker.physical_attack  += attacker.original_health / 3;
      attacker.magic_attack     += attacker.original_health / 3;
      attacker.physical_defense += attacker.original_health / 2;
      attacker.magic_defense    += attacker.original_health / 2;
      emit(`${attacker.name}'s Holy Body radiates protective light!`, 'trait');
    } else if (traitName === 'Demon Body') {
      attacker.physical_attack  += attacker.original_health / 2;
      attacker.magic_attack     += attacker.original_health / 2;
      attacker.physical_defense += attacker.original_health / 3;
      attacker.magic_defense    += attacker.original_health / 3;
      emit(`${attacker.name}'s Demon Body burns with abyssal power!`, 'trait');
    } else if (traitName === 'Titan Body') {
      attacker.physical_attack  += attacker.original_health;
      attacker.physical_defense += attacker.original_health / 3;
      attacker.magic_defense    += attacker.original_health / 3;
      emit(`${attacker.name}'s Titan Body grows colossal!`, 'trait');
    } else if (traitName === 'Dragon Body') {
      attacker.magic_attack     += attacker.original_health;
      attacker.physical_defense += attacker.original_health / 3;
      attacker.magic_defense    += attacker.original_health / 3;
      emit(`${attacker.name}'s Dragon Body scales blaze with draconic force!`, 'trait');
    }
    return attacker;
  }

  // ---------- attack_apply with 2d6 + d6 dice mechanics ----------
  function attack_apply(attacker, attackName, defender) {
    const events = [];
    let actualName = attackName;
    let attack = attacks_dict[attackName] || attacks_dict['Strike'];
    let manaCost;

    if (attack.mana_cost <= attacker.mana) {
      manaCost = attack.mana_cost;
      if (attack.types.includes('holy') && attacker.traits.includes('Holy Body')) {
        manaCost /= 2;
        events.push({ msg: `${attacker.name}'s Holy Body halved MP cost.`, cls: 'trait' });
      }
      if (attack.types.includes('demonic') && attacker.traits.includes('Demon Body')) {
        manaCost /= 2;
        events.push({ msg: `${attacker.name}'s Demon Body halved MP cost.`, cls: 'trait' });
      }
      if (attack.types.includes('titanic') && attacker.traits.includes('Titan Body')) {
        manaCost /= 2;
        events.push({ msg: `${attacker.name}'s Titan Body halved MP cost.`, cls: 'trait' });
      }
      if (attack.types.includes('draco') && attacker.traits.includes('Dragon Body')) {
        manaCost /= 2;
        events.push({ msg: `${attacker.name}'s Dragon Body halved MP cost.`, cls: 'trait' });
      }
    } else {
      actualName = 'Struggle';
      attack = attacks_dict['Struggle'];
      manaCost = 0;
      events.push({ msg: `${attacker.name} is low on MP — uses Struggle!`, cls: 'info' });
    }

    // 2d6 attack roll
    const roll = roll2d6();
    let accuracyRoll;
    let isCrit = false;
    let isFumble = false;

    const baseAcc = Math.min(1.0, Math.max(0.45, attack.accuracy));
    if (roll.total === 2) {
      isFumble = true;
      accuracyRoll = baseAcc * 0.8;
    } else if (roll.total >= 11) {
      isCrit = true;
      accuracyRoll = 1.0;
    } else {
      // Linear map 3..10 onto [baseAcc, 1.0]
      const t = (roll.total - 3) / 7;
      accuracyRoll = baseAcc + t * (1.0 - baseAcc);
    }

    const pDef = Math.max(10, defender.physical_defense);
    const mDef = Math.max(10, defender.magic_defense);
    const isMagic = attack.magic_damage > attack.physical_damage;

    let totalDamage =
      attack.physical_damage * (attacker.physical_attack * accuracyRoll / pDef) +
      attack.magic_damage    * (attacker.magic_attack    * accuracyRoll / mDef);
    totalDamage = clip(totalDamage, 0, null);

    if (isCrit) {
      totalDamage *= 1.5;
      events.push({ msg: `CRITICAL 2d6 (${roll.d1}+${roll.d2}=${roll.total})! ×1.5 damage!`, cls: 'win' });
    } else if (isFumble) {
      events.push({ msg: `FUMBLE 2d6 (1+1=2)! Glancing blow!`, cls: 'faint' });
    }

    let selfDamage = 0;
    let procDie = null;
    let superEffective = false;
    let shielded = false;

    for (const attackType of attack.types) {
      if (attackType === 'holy' && defender.traits.includes('Demon Body')) {
        totalDamage *= 2; superEffective = true;
        events.push({ msg: 'Holy strike deals 2× damage to Demon Body!', cls: 'info' });
      }
      if (attackType === 'demonic' && defender.traits.includes('Holy Body')) {
        totalDamage *= 2; superEffective = true;
        events.push({ msg: 'Demonic strike deals 2× damage to Holy Body!', cls: 'info' });
      }
      if (attackType === 'draco' && defender.traits.includes('Titan Body')) {
        totalDamage *= 2; superEffective = true;
        events.push({ msg: 'Draco blast deals 2× damage to Titan Body!', cls: 'info' });
      }
      if (attackType === 'titanic' && defender.traits.includes('Dragon Body')) {
        totalDamage *= 2; superEffective = true;
        events.push({ msg: 'Titanic blow deals 2× damage to Dragon Body!', cls: 'info' });
      }

      if (defender.traits.includes('Counter Shield') && totalDamage > 0) {
        const orig = totalDamage;
        totalDamage = orig / 2;
        selfDamage += orig / 2;
        shielded = true;
        defender.remove_trait('Counter Shield');
        events.push({ msg: `${defender.name}'s Counter Shield reflected ${fmt(orig / 2)} damage!`, cls: 'trait' });
      }

      if (attackType === 'basic') {
        // no extra effect
      } else if (attackType === 'struggle') {
        totalDamage += 1;
        selfDamage += 1;
      } else if (attackType === 'lower_attack') {
        attacker.physical_attack *= 0.9;
        attacker.magic_attack    *= 0.9;
        events.push({ msg: `${attacker.name}'s attack stats dropped 10%.`, cls: 'info' });
      } else if (attackType === 'self_damage') {
        const recoil = totalDamage / 5;
        selfDamage += recoil;
        events.push({ msg: `${attacker.name} takes ${fmt(recoil)} recoil damage!`, cls: 'damage' });
      } else if (attackType === 'self_sacrifice') {
        procDie = rollDie(6);
        if (procDie >= 4) {
          events.push({ msg: `Explosion die d6=${procDie} (4+) — FULL DETONATION!`, cls: 'damage' });
        } else {
          totalDamage *= 0.4;
          events.push({ msg: `Explosion die d6=${procDie} (1–3) — glances for 40% blast!`, cls: 'info' });
        }
        attacker.health = 0;
        events.push({ msg: `${attacker.name} sacrificed itself!`, cls: 'damage' });
      } else if (attackType === 'poison1') {
        procDie = rollDie(6);
        if (procDie >= 5) {
          if (!defender.traits.includes('Poison 1')) defender.add_trait('Poison 1');
          events.push({ msg: `Venom die d6=${procDie} (5+) — Poisoned ${defender.name}!`, cls: 'trait' });
        } else {
          events.push({ msg: `Venom die d6=${procDie} (need 5+) — no poison.`, cls: 'faint' });
        }
      } else if (attackType === 'poison2') {
        if (!defender.traits.includes('Poison 1')) defender.add_trait('Poison 1');
        events.push({ msg: `Poison applied to ${defender.name}!`, cls: 'trait' });
      } else if (attackType === 'life_steal') {
        const heal = totalDamage / 5;
        selfDamage -= heal;
        events.push({ msg: `${attacker.name} drained +${fmt(heal)} HP!`, cls: 'heal' });
      } else if (attackType === 'counter') {
        if (!attacker.traits.includes('Counter Shield')) {
          attacker.add_trait('Counter Shield');
          shielded = true;
          events.push({ msg: `${attacker.name} raised a Counter Shield!`, cls: 'trait' });
        }
      } else if (attackType === 'holy') {
        if (!attacker.traits.includes('Holy Body')) {
          attacker.add_trait('Holy Body');
          trait_apply(attacker, 'Holy Body', defender, events);
        }
      } else if (attackType === 'demonic') {
        if (!attacker.traits.includes('Demon Body')) {
          attacker.add_trait('Demon Body');
          trait_apply(attacker, 'Demon Body', defender, events);
        }
      } else if (attackType === 'titanic') {
        if (!attacker.traits.includes('Titan Body')) {
          attacker.add_trait('Titan Body');
          trait_apply(attacker, 'Titan Body', defender, events);
        }
      } else if (attackType === 'draco') {
        if (!attacker.traits.includes('Dragon Body')) {
          attacker.add_trait('Dragon Body');
          trait_apply(attacker, 'Dragon Body', defender, events);
        }
      }
    }

    defender.health = clip(defender.health - totalDamage, 0, defender.original_health);
    attacker.health = clip(attacker.health - selfDamage,  0, attacker.original_health);
    attacker.mana   = clip(attacker.mana   - manaCost,    0, attacker.original_mana);

    return {
      attacker,
      defender,
      attackName: actualName,
      attackTypes: attack.types.slice(),
      totalDamage,
      selfDamage,
      manaCost,
      roll,
      procDie,
      isCrit,
      isFumble,
      isMagic,
      superEffective,
      shielded,
      events,
    };
  }

  // ---------- Initiative roll (d20 + SPD/10) ----------
  function rollInitiative(e1, e2) {
    const d1 = rollDie(20);
    const d2 = rollDie(20);
    const b1 = Math.round(e1.speed / 10);
    const b2 = Math.round(e2.speed / 10);
    const t1 = d1 + b1;
    const t2 = d2 + b2;
    const winner = t1 === t2 ? (e1.speed >= e2.speed ? 'e1' : 'e2') : (t1 > t2 ? 'e1' : 'e2');
    return { d1, d2, b1, b2, t1, t2, winner };
  }

  // ---------- Entity class ----------
  class Entity {
    constructor({
      name = 'Human', physical_attack = 100, physical_defense = 100,
      health = 100, mana = 100, magic_attack = 100, magic_defense = 100,
      speed = 100, traits = null, attacks = null, attack_style = 'Offensive',
      cardId = null, rarityTier = 1, affinity = 'martial', artKey = 'human'
    } = {}) {
      this.name = name;
      this.cardId = cardId;
      this.rarityTier = rarityTier;
      this.affinity = affinity;
      this.artKey = artKey;

      this.physical_attack = physical_attack;
      this.physical_defense = physical_defense;
      this.mana = mana;
      this.health = health;
      this.magic_attack = magic_attack;
      this.magic_defense = magic_defense;
      this.speed = speed;
      this.traits = traits === null ? [] : traits.slice();
      this.attacks = attacks === null ? ['Strike'] : attacks.slice();
      this.attack_style = attack_style;
      this.original_health = health;
      this.original_mana = mana;

      this.original = deepcopy({
        name: this.name,
        physical_attack: this.physical_attack,
        physical_defense: this.physical_defense,
        mana: this.mana,
        health: this.health,
        magic_attack: this.magic_attack,
        magic_defense: this.magic_defense,
        speed: this.speed,
        traits: this.traits,
        attacks: this.attacks,
        attack_style: this.attack_style,
        original_health: this.original_health,
        original_mana: this.original_mana,
      });

      this.prebattle_traits = [];
      this.inbattle_traits = [];
      this._build_trait_dicts();
    }

    choose_attack() {
      const valid = this.attacks.filter(a => attacks_dict[a] && attacks_dict[a].mana_cost <= this.mana && a !== 'Struggle');
      if (valid.length === 0) return 'Struggle';

      if (this.attack_style === 'Random') {
        return randChoice(valid);
      } else if (this.attack_style === 'Offensive') {
        const vals = valid.map(x =>
          attacks_dict[x].physical_damage * this.physical_attack +
          attacks_dict[x].magic_damage    * this.magic_attack + 1);
        return randChoices(valid, vals);
      } else if (this.attack_style === 'Mana Focused') {
        const vals = valid.map(x => Math.max(1, attacks_dict[x].mana_cost));
        return randChoices(valid, vals);
      } else if (this.attack_style === 'Trickster') {
        const noCounter = valid.filter(a => a !== 'Counter');
        if (this.attacks.includes('Counter') &&
            !this.traits.includes('Counter Shield') &&
            attacks_dict['Counter'].mana_cost <= this.mana &&
            Math.random() < 0.5) {
          return 'Counter';
        }
        return randChoice(noCounter.length ? noCounter : valid);
      }
      return randChoice(valid);
    }

    reset(resetType = 'soft') {
      const prevHealth = this.health;
      const prevMana = this.mana;
      const o = deepcopy(this.original);
      this.name = o.name;
      this.physical_attack = o.physical_attack;
      this.physical_defense = o.physical_defense;
      this.mana = o.mana;
      this.health = o.health;
      this.magic_attack = o.magic_attack;
      this.magic_defense = o.magic_defense;
      this.speed = o.speed;
      this.attacks = o.attacks;
      this.attack_style = o.attack_style;
      this.original_health = o.original_health;
      this.original_mana = o.original_mana;

      if (resetType === 'soft') {
        this.health = clip(prevHealth, 0, this.original_health);
        this.mana   = clip(prevMana,   0, this.original_mana);
        this.traits = this.traits.filter(t => traits_dict[t] && traits_dict[t].save_on_soft_reset);
      } else {
        this.traits = o.traits;
      }
      this._build_trait_dicts();
    }

    _build_trait_dicts() {
      this.prebattle_traits = [];
      this.inbattle_traits = [];
      for (const t of this.traits) this._add_to_battle_dicts(t);
    }

    _add_to_battle_dicts(traitName) {
      const def = traits_dict[traitName];
      if (!def) return;
      const tp = def.type;
      if (tp === 'trait:prebattle' || (tp && tp.startsWith('item:'))) {
        this.prebattle_traits.push(traitName);
      } else if (tp === 'trait:inbattle') {
        this.inbattle_traits.push(traitName);
      }
    }

    add_trait(traitName) {
      const def = traits_dict[traitName];
      if (!def) return;
      if (def.type && def.type.startsWith('item:')) {
        const ownedTypes = new Set(this.traits.map(tr => traits_dict[tr] && traits_dict[tr].type));
        if (ownedTypes.has(def.type)) return;
      }
      this.traits.push(traitName);
      this._add_to_battle_dicts(traitName);
    }

    remove_trait(traitName) {
      const i = this.traits.indexOf(traitName);
      if (i !== -1) this.traits.splice(i, 1);
      const j = this.prebattle_traits.indexOf(traitName);
      if (j !== -1) this.prebattle_traits.splice(j, 1);
      const k = this.inbattle_traits.indexOf(traitName);
      if (k !== -1) this.inbattle_traits.splice(k, 1);
    }

    clone() {
      const n = new Entity({
        name: this.name,
        physical_attack: this.physical_attack,
        physical_defense: this.physical_defense,
        health: this.health,
        mana: this.mana,
        magic_attack: this.magic_attack,
        magic_defense: this.magic_defense,
        speed: this.speed,
        traits: this.traits.slice(),
        attacks: this.attacks.slice(),
        attack_style: this.attack_style,
        cardId: this.cardId,
        rarityTier: this.rarityTier,
        affinity: this.affinity,
        artKey: this.artKey,
      });
      n.original = deepcopy(this.original);
      n.original_health = this.original_health;
      n.original_mana = this.original_mana;
      n._build_trait_dicts();
      return n;
    }
  }

  global.CombatEngine = {
    clip,
    randChoice,
    randChoices,
    deepcopy,
    fmt,
    rollDie,
    roll2d6,
    rollInitiative,
    attacks_dict,
    traits_dict,
    process_items,
    process_attacks,
    attack_apply,
    trait_apply,
    Entity,
  };
})(typeof window !== 'undefined' ? window : globalThis);
