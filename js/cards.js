/* =================================================================
   Pocket Arena — Collectible Cards, Rarity Scaling, Packs & Stages
   26 cards spanning 6 Pokémon TCG Pocket-inspired rarity tiers.
   ================================================================= */
(function (global) {
  'use strict';

  const CE = global.CombatEngine;

  // 6 Rarity Tiers — power scales monotonically with tier
  const RARITIES = {
    1: { tier: 1, key: 'common',       symbol: '◊',    label: 'Common',            mult: 0.85, craftCost: 35,  dustValue: 15,  weight: 44,  color: '#6E6659', accent: '#8E8475', fullArt: false, foil: 'none' },
    2: { tier: 2, key: 'uncommon',     symbol: '◊◊',   label: 'Uncommon',          mult: 1.02, craftCost: 70,  dustValue: 30,  weight: 28,  color: '#2E7A56', accent: '#4C9B74', fullArt: false, foil: 'satin' },
    3: { tier: 3, key: 'rare',         symbol: '◊◊◊',  label: 'Rare',              mult: 1.24, craftCost: 150, dustValue: 60,  weight: 15,  color: '#2B5B9E', accent: '#5B88C7', fullArt: false, foil: 'holo' },
    4: { tier: 4, key: 'double_rare',  symbol: '◊◊◊◊', label: 'Double Rare EX',    mult: 1.50, craftCost: 300, dustValue: 120, weight: 7.5, color: '#6E427A', accent: '#9B6DA6', fullArt: false, foil: 'prismatic' },
    5: { tier: 5, key: 'illustration', symbol: '★',    label: 'Illustration Rare', mult: 1.82, craftCost: 500, dustValue: 220, weight: 4.0, color: '#C4682A', accent: '#E0934C', fullArt: true,  foil: 'rainbow' },
    6: { tier: 6, key: 'crown',        symbol: '👑',   label: 'Crown Rare',        mult: 2.20, craftCost: 900, dustValue: 450, weight: 1.5, color: '#9E731A', accent: '#D9AE42', fullArt: true,  foil: 'crown' },
  };

  // 7 Natural Print-Ink Affinities
  const AFFINITIES = {
    martial:  { key: 'martial',  label: 'Martial',  color: '#C43E2F', soft: '#F4DFDC', weakTo: 'venom',    strongVs: 'arcane' },
    arcane:   { key: 'arcane',   label: 'Arcane',   color: '#2B5B9E', soft: '#DDE6F2', weakTo: 'martial',  strongVs: 'venom' },
    venom:    { key: 'venom',    label: 'Venom',    color: '#2E7A56', soft: '#DCECE4', weakTo: 'arcane',   strongVs: 'martial' },
    radiant:  { key: 'radiant',  label: 'Radiant',  color: '#B8841E', soft: '#F5EBD4', weakTo: 'infernal', strongVs: 'infernal' },
    infernal: { key: 'infernal', label: 'Infernal', color: '#8E2430', soft: '#F0DADF', weakTo: 'radiant',  strongVs: 'radiant' },
    colossal: { key: 'colossal', label: 'Colossal', color: '#8C5A32', soft: '#EDE2D8', weakTo: 'draconic', strongVs: 'draconic' },
    draconic: { key: 'draconic', label: 'Draconic', color: '#1D6F63', soft: '#D8EBE7', weakTo: 'colossal', strongVs: 'colossal' },
  };

  // 26 Collectible Cards (001/026 .. 026/026)
  // Base stats are multiplied by RARITIES[rarityTier].mult when computing live entity & CP.
  const CARD_CATALOG = [
    // --- Tier 1: Common (◊) --- 6 cards
    {
      id: 'c_001', setNum: '001/026', name: 'Risen Zombie', archetype: 'Zombie', artKey: 'zombie',
      rarityTier: 1, affinity: 'venom', packTags: ['iron', 'abyss'],
      stats: { hp: 72, mp: 55, pAtk: 88, pDef: 56, mAtk: 46, mDef: 52, spd: 58 },
      attacks: ['Strike', 'Poison Strike'], traits: [], attackStyle: 'Offensive',
      flavor: 'Staggers from the mossy crypt with ink-stained claws and relentless hunger.'
    },
    {
      id: 'c_002', setNum: '002/026', name: 'Wandering Squire', archetype: 'Human', artKey: 'human',
      rarityTier: 1, affinity: 'martial', packTags: ['iron'],
      stats: { hp: 90, mp: 70, pAtk: 84, pDef: 78, mAtk: 58, mDef: 72, spd: 86 },
      attacks: ['Strike', 'Smash'], traits: ['Helmet'], attackStyle: 'Offensive',
      flavor: 'Carries a notched broadsword and a folded map smudged with cedar rain.'
    },
    {
      id: 'c_003', setNum: '003/026', name: 'Iron Shieldbearer', archetype: 'Tanker', artKey: 'tanker',
      rarityTier: 1, affinity: 'colossal', packTags: ['iron', 'crown'],
      stats: { hp: 118, mp: 75, pAtk: 74, pDef: 96, mAtk: 52, mDef: 86, spd: 54 },
      attacks: ['Strike', 'Healing Strike'], traits: ['Armor'], attackStyle: 'Offensive',
      flavor: 'Holds the stone bridge alone until the lantern bell rings at dusk.'
    },
    {
      id: 'c_004', setNum: '004/026', name: 'Apprentice Mage', archetype: 'Wizard', artKey: 'wizard',
      rarityTier: 1, affinity: 'arcane', packTags: ['iron'],
      stats: { hp: 82, mp: 98, pAtk: 44, pDef: 68, mAtk: 96, mDef: 78, spd: 82 },
      attacks: ['Blast', 'Smash'], traits: ['Staff'], attackStyle: 'Mana Focused',
      flavor: 'Sketches indigo sigils in rice-paper margins between candle flickers.'
    },
    {
      id: 'c_005', setNum: '005/026', name: 'Plague Alchemist', archetype: 'Poisoner', artKey: 'poisoner',
      rarityTier: 1, affinity: 'venom', packTags: ['iron', 'abyss'],
      stats: { hp: 84, mp: 92, pAtk: 72, pDef: 70, mAtk: 82, mDef: 74, spd: 84 },
      attacks: ['Poison', 'Poison Strike'], traits: ['Boots'], attackStyle: 'Random',
      flavor: 'Bottles pine-resin toxins beside dried belladonna in lacquered vials.'
    },
    {
      id: 'c_006', setNum: '006/026', name: 'Fleet Scout', archetype: 'Speedster', artKey: 'speedster',
      rarityTier: 1, affinity: 'martial', packTags: ['iron', 'crown'],
      stats: { hp: 78, mp: 68, pAtk: 88, pDef: 64, mAtk: 46, mDef: 62, spd: 126 },
      attacks: ['Strike'], traits: ['Boots', 'Gloves'], attackStyle: 'Offensive',
      flavor: 'Crosses three terraced ridges before the morning mist lifts from the river.'
    },

    // --- Tier 2: Uncommon (◊◊) --- 6 cards
    {
      id: 'c_007', setNum: '007/026', name: 'Vanguard Fighter', archetype: 'Fighter', artKey: 'fighter',
      rarityTier: 2, affinity: 'martial', packTags: ['iron'],
      stats: { hp: 102, mp: 88, pAtk: 108, pDef: 86, mAtk: 56, mDef: 82, spd: 96 },
      attacks: ['Strike', 'Mega Strike', 'Reckless Strike'], traits: ['Sword', 'Armor'], attackStyle: 'Offensive',
      flavor: 'Bears a vermilion pennant scarred by a hundred courtyard duels.'
    },
    {
      id: 'c_008', setNum: '008/026', name: 'Arcane Scholar', archetype: 'Wizard', artKey: 'wizard',
      rarityTier: 2, affinity: 'arcane', packTags: ['iron', 'abyss'],
      stats: { hp: 94, mp: 118, pAtk: 52, pDef: 78, mAtk: 114, mDef: 92, spd: 94 },
      attacks: ['Blast', 'Mega Blast', 'Healing Blast'], traits: ['Healer 1'], attackStyle: 'Mana Focused',
      flavor: 'Reads constellations reflected in brass astrolabes above the archive roofs.'
    },
    {
      id: 'c_009', setNum: '009/026', name: 'Bastion Tanker', archetype: 'Tanker', artKey: 'tanker',
      rarityTier: 2, affinity: 'colossal', packTags: ['iron', 'crown'],
      stats: { hp: 142, mp: 90, pAtk: 88, pDef: 108, mAtk: 66, mDef: 102, spd: 62 },
      attacks: ['Healing Strike', 'Smash'], traits: ['Huge Defense', 'Armor'], attackStyle: 'Offensive',
      flavor: 'Every dent in his lamellar pauldrons marks a storm weathered unbroken.'
    },
    {
      id: 'c_010', setNum: '010/026', name: 'Venom Stalker', archetype: 'Poisoner', artKey: 'poisoner',
      rarityTier: 2, affinity: 'venom', packTags: ['iron', 'abyss'],
      stats: { hp: 98, mp: 112, pAtk: 92, pDef: 82, mAtk: 96, mDef: 84, spd: 106 },
      attacks: ['Poison', 'Poison Strike', 'Poison Mega Strike'], traits: ['Poison 1', 'Healer 1'], attackStyle: 'Random',
      flavor: 'A quiet breath through jade bamboo settles quarrels before blades clear leather.'
    },
    {
      id: 'c_011', setNum: '011/026', name: 'Gale Speedster', archetype: 'Speedster', artKey: 'speedster',
      rarityTier: 2, affinity: 'martial', packTags: ['iron', 'crown'],
      stats: { hp: 92, mp: 78, pAtk: 106, pDef: 76, mAtk: 50, mDef: 76, spd: 148 },
      attacks: ['Strike', 'Strenuous Strike'], traits: ['Huge Speed', "Merc's Boots"], attackStyle: 'Offensive',
      flavor: 'Strikes between thunderclaps, leaving only swirling maple leaves behind.'
    },
    {
      id: 'c_012', setNum: '012/026', name: 'Mirror Trickster', archetype: 'Trickster', artKey: 'trickster',
      rarityTier: 2, affinity: 'arcane', packTags: ['iron', 'abyss'],
      stats: { hp: 98, mp: 108, pAtk: 92, pDef: 86, mAtk: 92, mDef: 88, spd: 110 },
      attacks: ['Strike', 'Counter', 'Smash'], traits: ['Trait Copy'], attackStyle: 'Trickster',
      flavor: 'Wears a painted fox mask whose grin never matches the duelists’ reflection.'
    },

    // --- Tier 3: Rare (◊◊◊) --- 5 cards
    {
      id: 'c_013', setNum: '013/026', name: 'Berserker Champion', archetype: 'Fighter', artKey: 'fighter',
      rarityTier: 3, affinity: 'martial', packTags: ['iron'],
      stats: { hp: 116, mp: 104, pAtk: 128, pDef: 96, mAtk: 60, mDef: 92, spd: 106 },
      attacks: ['Mega Strike', 'Reckless Strike', 'Strenuous Strike'], traits: ['Huge Attack', 'Rage', "Sky Demon's Sword"], attackStyle: 'Offensive',
      flavor: 'The hotter the battle flares, the steadier his stance upon the scorched tatami.'
    },
    {
      id: 'c_014', setNum: '014/026', name: 'Archmage Luminary', archetype: 'Wizard', artKey: 'wizard',
      rarityTier: 3, affinity: 'arcane', packTags: ['iron', 'abyss'],
      stats: { hp: 108, mp: 140, pAtk: 60, pDef: 88, mAtk: 132, mDef: 108, spd: 108 },
      attacks: ['Mega Blast', 'Healing Blast', 'Mega Smash'], traits: ['Huge Magic Attack', 'Healer 1', "Sidd's Staff"], attackStyle: 'Mana Focused',
      flavor: 'Folds starlight through paper prisms to mend allies and shatter iron.'
    },
    {
      id: 'c_015', setNum: '015/026', name: 'Phantom Trickster', archetype: 'Trickster', artKey: 'trickster',
      rarityTier: 3, affinity: 'arcane', packTags: ['iron', 'abyss'],
      stats: { hp: 112, mp: 128, pAtk: 104, pDef: 98, mAtk: 104, mDef: 98, spd: 124 },
      attacks: ['Counter', 'Mega Smash', 'Poison Strike'], traits: ['Trait Copy', 'Counter Shield', "Monkey's Hairband"], attackStyle: 'Trickster',
      flavor: 'Steals your finest technique with a bow before turning the blade against you.'
    },
    {
      id: 'c_016', setNum: '016/026', name: 'Seraphic Angel', archetype: 'Angel', artKey: 'angel',
      rarityTier: 3, affinity: 'radiant', packTags: ['abyss'],
      stats: { hp: 114, mp: 124, pAtk: 106, pDef: 102, mAtk: 108, mDef: 104, spd: 108 },
      attacks: ['Holy Smash', 'Healing Blast'], traits: ['Healer 1', "Arthur's Armor"], attackStyle: 'Offensive',
      flavor: 'Gold-leaf wings hush the storm over the white shrine as morning breaks.'
    },
    {
      id: 'c_017', setNum: '017/026', name: 'Abyssal Demon', archetype: 'Demon', artKey: 'demon',
      rarityTier: 3, affinity: 'infernal', packTags: ['abyss'],
      stats: { hp: 114, mp: 124, pAtk: 114, pDef: 96, mAtk: 110, mDef: 94, spd: 110 },
      attacks: ['Demonic Smash', 'Reckless Strike'], traits: ['Rage', 'Mark of the Beast'], attackStyle: 'Offensive',
      flavor: 'Carved from lacquered basalt and hearth-ember, laughing into the ash wind.'
    },

    // --- Tier 4: Double Rare EX (◊◊◊◊) --- 4 cards
    {
      id: 'c_018', setNum: '018/026', name: 'Colossus Titan EX', archetype: 'Titan', artKey: 'titan',
      rarityTier: 4, affinity: 'colossal', packTags: ['crown'],
      stats: { hp: 132, mp: 120, pAtk: 128, pDef: 118, mAtk: 84, mDef: 108, spd: 86 },
      attacks: ['Titanic Strike', 'Mega Smash'], traits: ['Huge Defense', 'Titan Body'], attackStyle: 'Offensive',
      flavor: 'When it kneels to drink from the caldera, the valley forgets how to echo.'
    },
    {
      id: 'c_019', setNum: '019/026', name: 'Elder Wyrm EX', archetype: 'Dragon', artKey: 'dragon',
      rarityTier: 4, affinity: 'draconic', packTags: ['crown'],
      stats: { hp: 124, mp: 136, pAtk: 102, pDef: 104, mAtk: 132, mDef: 112, spd: 112 },
      attacks: ['Draco Blast', 'Mega Blast'], traits: ['Dragon Body', "Emperor's Claw"], attackStyle: 'Offensive',
      flavor: 'Coils around cedar peaks like painted mist, exhaling jade lightning.'
    },
    {
      id: 'c_020', setNum: '020/026', name: 'Radiant Archangel EX', archetype: 'Angel', artKey: 'angel',
      rarityTier: 4, affinity: 'radiant', packTags: ['abyss'],
      stats: { hp: 126, mp: 138, pAtk: 118, pDef: 114, mAtk: 120, mDef: 116, spd: 114 },
      attacks: ['Holy Smash', 'Holy Blast', 'Healing Blast'], traits: ['Holy Body', 'Healer 1'], attackStyle: 'Offensive',
      flavor: 'Holds an unblinking brass halo forged from a thousand vows of dawn.'
    },
    {
      id: 'c_021', setNum: '021/026', name: 'Hellfire Overlord EX', archetype: 'Demon', artKey: 'demon',
      rarityTier: 4, affinity: 'infernal', packTags: ['abyss'],
      stats: { hp: 126, mp: 138, pAtk: 124, pDef: 108, mAtk: 122, mDef: 106, spd: 116 },
      attacks: ['Demonic Smash', 'Demonic Strike', 'Reckless Mega Strike'], traits: ['Demon Body', 'Rage'], attackStyle: 'Offensive',
      flavor: 'Every step splits slate tiles into glowing cinnabar calligraphy.'
    },

    // --- Tier 5: Illustration Rare (★) --- 3 cards (Full Art)
    {
      id: 'c_022', setNum: '022/026', name: 'Sovereign Dragon ★', archetype: 'Dragon', artKey: 'dragon',
      rarityTier: 5, affinity: 'draconic', packTags: ['crown'],
      stats: { hp: 136, mp: 150, pAtk: 114, pDef: 116, mAtk: 144, mDef: 122, spd: 120 },
      attacks: ['Draco Blast', 'Draco Smash', 'Healing Blast'], traits: ['Dragon Body', 'Huge Magic Attack', "Emperor's Claw"], attackStyle: 'Offensive',
      flavor: 'Captured in a single master woodblock pulling ink straight from the monsoon clouds.'
    },
    {
      id: 'c_023', setNum: '023/026', name: 'Worldbreaker Titan ★', archetype: 'Titan', artKey: 'titan',
      rarityTier: 5, affinity: 'colossal', packTags: ['crown'],
      stats: { hp: 148, mp: 134, pAtk: 144, pDef: 128, mAtk: 96, mDef: 118, spd: 96 },
      attacks: ['Titanic Strike', 'Titanic Smash', 'Mega Strike'], traits: ['Titan Body', 'Huge Attack', "Arthur's Armor"], attackStyle: 'Offensive',
      flavor: 'Old maps end abruptly where its bronze footsteps sank into the sea.'
    },
    {
      id: 'c_024', setNum: '024/026', name: 'Astral Trickster ★', archetype: 'Trickster', artKey: 'trickster',
      rarityTier: 5, affinity: 'arcane', packTags: ['iron', 'abyss'],
      stats: { hp: 128, mp: 154, pAtk: 120, pDef: 114, mAtk: 124, mDef: 116, spd: 136 },
      attacks: ['Counter', 'Mega Smash', 'Holy Smash', 'Poison Mega Strike'], traits: ['Trait Copy', 'Counter Shield', 'Healer 1', "Monkey's Hairband"], attackStyle: 'Trickster',
      flavor: 'Dances along paper lanterns hanging between two moons, borrowing every legend.'
    },

    // --- Tier 6: Crown Rare (👑) --- 2 cards (Gold Filigree Full Art)
    {
      id: 'c_025', setNum: '025/026', name: 'Ascendant Demigod', archetype: 'Demigod', artKey: 'demigod',
      rarityTier: 6, affinity: 'radiant', packTags: ['crown', 'abyss'],
      stats: { hp: 142, mp: 148, pAtk: 138, pDef: 134, mAtk: 138, mDef: 134, spd: 134 },
      attacks: ['Mega Blast', 'Mega Strike', 'Holy Smash'], traits: ['Omniheal', 'Omniboost'], attackStyle: 'Offensive',
      flavor: 'Struck in liquid gold leaf over ivory washi — the summit of the pocket pantheon.'
    },
    {
      id: 'c_026', setNum: '026/026', name: 'Eclipse Sovereign', archetype: 'Demigod', artKey: 'eclipse',
      rarityTier: 6, affinity: 'infernal', packTags: ['crown', 'abyss'],
      stats: { hp: 144, mp: 152, pAtk: 142, pDef: 132, mAtk: 142, mDef: 132, spd: 136 },
      attacks: ['Demonic Smash', 'Draco Blast', 'Titanic Strike'], traits: ['Omniheal', 'Omniboost', 'Rage'], attackStyle: 'Offensive',
      flavor: 'Where the gilded sun yields to vermilion shadow, the sovereign rolls all sixes.'
    },
  ];

  const CARD_BY_ID = Object.fromEntries(CARD_CATALOG.map(c => [c.id, c]));

  function getScaledStats(card, flair = 0) {
    const rMult = RARITIES[card.rarityTier].mult;
    const fMult = 1 + Math.min(3, flair || 0) * 0.04;
    const m = rMult * fMult;
    const s = card.stats;
    return {
      hp:   Math.round(s.hp * m),
      mp:   Math.round(s.mp * m),
      pAtk: Math.round(s.pAtk * m),
      pDef: Math.round(s.pDef * m),
      mAtk: Math.round(s.mAtk * m),
      mDef: Math.round(s.mDef * m),
      spd:  Math.round(s.spd * m),
    };
  }

  function computeCardPower(card, flair = 0) {
    const s = getScaledStats(card, flair);
    const statScore = (s.hp * 0.9 + s.mp * 0.35 + s.pAtk * 1.15 + s.pDef * 0.8 + s.mAtk * 1.15 + s.mDef * 0.8 + s.spd * 0.85) * 0.6;
    const traitBonus = card.traits.reduce((acc, tr) => {
      if (tr === 'Omniboost') return acc + 180;
      if (tr === 'Omniheal') return acc + 140;
      if (tr.endsWith('Body')) return acc + 90;
      if (tr === 'Trait Copy' || tr === 'Rage') return acc + 45;
      if (tr === 'Healer 1' || tr.startsWith('Huge ')) return acc + 35;
      return acc + 20;
    }, 0);
    const atkBonus = card.attacks.reduce((acc, a) => {
      const def = CE.attacks_dict[a];
      if (!def) return acc;
      const dmg = (def.physical_damage + def.magic_damage) * 1.8;
      return acc + dmg;
    }, 0) / Math.max(1, card.attacks.length);
    return Math.round(statScore + traitBonus + atkBonus);
  }

  function cardToEntity(card, flair = 0) {
    const s = getScaledStats(card, flair);
    return new CE.Entity({
      name: card.name,
      cardId: card.id,
      rarityTier: card.rarityTier,
      affinity: card.affinity,
      artKey: card.artKey,
      physical_attack: s.pAtk,
      physical_defense: s.pDef,
      health: s.hp,
      mana: s.mp,
      magic_attack: s.mAtk,
      magic_defense: s.mDef,
      speed: s.spd,
      attacks: card.attacks.slice(),
      traits: card.traits.slice(),
      attack_style: card.attackStyle,
    });
  }

  // ---------- 3 Booster Pack Types ----------
  const PACK_TYPES = [
    {
      id: 'iron',
      name: 'Iron & Arcana',
      subtitle: 'Edition I • Martial, Arcane & Venom',
      description: 'Boosted odds for Berserker Champion, Archmage Luminary & Astral Trickster ★.',
      featuredCardId: 'c_024',
      palette: { bg: '#203F36', accent: '#D5B15B', trim: '#E8DEC7', ink: '#FBF9F4' },
    },
    {
      id: 'abyss',
      name: 'Celestial & Abyss',
      subtitle: 'Edition II • Radiant & Infernal',
      description: 'Boosted odds for Seraphic Angel, Abyssal Demon, EX pairs & Eclipse Sovereign 👑.',
      featuredCardId: 'c_020',
      palette: { bg: '#5B1E28', accent: '#E0BA62', trim: '#F4E9D6', ink: '#FBF9F4' },
    },
    {
      id: 'crown',
      name: 'Primordial Crown',
      subtitle: 'Edition III • Titan, Dragon & Demigod',
      description: 'Boosted odds for Colossus Titan, Sovereign Dragon ★ & Ascendant Demigod 👑.',
      featuredCardId: 'c_025',
      palette: { bg: '#1F2329', accent: '#E4BA4E', trim: '#F5E8C3', ink: '#FBF9F4' },
    },
  ];

  const PACK_BY_ID = Object.fromEntries(PACK_TYPES.map(p => [p.id, p]));

  function _pickCardOfTier(tier, packId) {
    const pool = CARD_CATALOG.filter(c => c.rarityTier === tier);
    if (pool.length === 0) return CARD_CATALOG[0];
    // Give 2.4× weight to cards featured in this pack
    const weights = pool.map(c => (c.packTags.includes(packId) ? 2.4 : 1.0));
    return CE.randChoices(pool, weights);
  }

  function _rollTier(minTier, maxTier, boostHigh = false) {
    const tiers = [];
    const weights = [];
    for (let t = minTier; t <= maxTier; t++) {
      tiers.push(t);
      let w = RARITIES[t].weight;
      if (boostHigh && t >= 4) w *= 1.85;
      if (boostHigh && t === 3) w *= 1.4;
      weights.push(w);
    }
    return CE.randChoices(tiers, weights);
  }

  /**
   * Opens a 5-card booster pack using pity counters & God Pack chance.
   * Returns { cards, isGodPack, newPityEx, newPityStar }
   */
  function openBoosterPack(packId, pityEx = 0, pityStar = 0) {
    const nextEx = pityEx + 1;
    const nextStar = pityStar + 1;
    const isGodPack = Math.random() < 0.02;

    if (isGodPack) {
      const cards = [
        _pickCardOfTier(4, packId),
        _pickCardOfTier(4, packId),
        _pickCardOfTier(5, packId),
        _pickCardOfTier(5, packId),
        _pickCardOfTier(Math.random() < 0.45 ? 6 : 5, packId),
      ];
      return { cards, isGodPack: true, newPityEx: 0, newPityStar: 0 };
    }

    const slots = [
      _pickCardOfTier(_rollTier(1, 2, false), packId),
      _pickCardOfTier(_rollTier(1, 2, false), packId),
      _pickCardOfTier(_rollTier(1, 3, false), packId),
      _pickCardOfTier(_rollTier(2, 4, false), packId),
    ];

    // Slot 5: Hit slot with pity protection
    let slot5Tier;
    if (nextStar >= 10) {
      slot5Tier = Math.random() < 0.25 ? 6 : 5;
    } else if (nextEx >= 5) {
      slot5Tier = _rollTier(4, 6, true);
    } else {
      slot5Tier = _rollTier(2, 6, true);
    }
    slots.push(_pickCardOfTier(slot5Tier, packId));

    const hitEx = slots.some(c => c.rarityTier >= 4);
    const hitStar = slots.some(c => c.rarityTier >= 5);

    return {
      cards: slots,
      isGodPack: false,
      newPityEx: hitEx ? 0 : nextEx,
      newPityStar: hitStar ? 0 : nextStar,
    };
  }

  // ---------- 7 Campaign Stages ----------
  const CAMPAIGN_STAGES = [
    {
      id: 'st_1', num: 1, title: 'Mossy Courtyard', subtitle: 'Starter Trial',
      enemyIds: ['c_001', 'c_002'],
      rewardDust: 60, rewardPacks: 1,
    },
    {
      id: 'st_2', num: 2, title: 'Alchemist’s Bridge', subtitle: 'Venom & Steel',
      enemyIds: ['c_005', 'c_003', 'c_004'],
      rewardDust: 90, rewardPacks: 1,
    },
    {
      id: 'st_3', num: 3, title: 'Lantern Duelists', subtitle: 'Uncommon Vanguard',
      enemyIds: ['c_007', 'c_008', 'c_012'],
      rewardDust: 120, rewardPacks: 1,
    },
    {
      id: 'st_4', num: 4, title: 'Ink & Shadow Shrine', subtitle: 'Rare Champions',
      enemyIds: ['c_013', 'c_014', 'c_015'],
      rewardDust: 160, rewardPacks: 1,
    },
    {
      id: 'st_5', num: 5, title: 'Dawn vs Abyss Gate', subtitle: 'Angel & Demon',
      enemyIds: ['c_016', 'c_017', 'c_020'],
      rewardDust: 220, rewardPacks: 2,
    },
    {
      id: 'st_6', num: 6, title: 'Caldera Summit', subtitle: 'Titan & Wyrm EX',
      enemyIds: ['c_018', 'c_019', 'c_022'],
      rewardDust: 300, rewardPacks: 2,
    },
    {
      id: 'st_7', num: 7, title: 'The Crown Pavilion', subtitle: 'Grand Finale',
      enemyIds: ['c_023', 'c_024', 'c_025'],
      rewardDust: 500, rewardPacks: 3,
    },
  ];

  // ---------- Classic Sandbox Matchups (Preserved from original repo!) ----------
  function makeOriginalEntity(type) {
    const map = {
      Fighter: () => new CE.Entity({
        name: 'Fighter', artKey: 'fighter', affinity: 'martial', rarityTier: 3,
        physical_attack: 150, physical_defense: 100, health: 100, mana: 100,
        magic_attack: 50, magic_defense: 100, speed: 100,
        attacks: ['Strike', 'Mega Strike', 'Reckless Strike', 'Strenuous Strike'],
        traits: ['Huge Attack', 'Rage', 'Helmet', 'Armor', 'Boots', 'Gloves', "Sky Demon's Sword"],
      }),
      Wizard: () => new CE.Entity({
        name: 'Wizard', artKey: 'wizard', affinity: 'arcane', rarityTier: 2,
        physical_attack: 50, physical_defense: 90, health: 100, mana: 120,
        magic_attack: 150, magic_defense: 90, speed: 100,
        attacks: ['Blast'], traits: ['Healer 1'],
      }),
      Speedster: () => new CE.Entity({
        name: 'Speedster', artKey: 'speedster', affinity: 'martial', rarityTier: 2,
        physical_attack: 160, physical_defense: 70, health: 100, mana: 50,
        magic_attack: 0, magic_defense: 70, speed: 250,
        attacks: ['Strike'], traits: ['Huge Speed', 'Huge Speed', 'Huge Speed'],
      }),
      Trickster: () => new CE.Entity({
        name: 'Trickster', artKey: 'trickster', affinity: 'arcane', rarityTier: 3,
        physical_attack: 100, physical_defense: 100, health: 100, mana: 100,
        magic_attack: 100, magic_defense: 100, speed: 100,
        traits: ['Trait Copy'], attacks: ['Strike', 'Counter'], attack_style: 'Trickster',
      }),
      Poisoner: () => new CE.Entity({
        name: 'Poisoner', artKey: 'poisoner', affinity: 'venom', rarityTier: 2,
        physical_attack: 100, physical_defense: 90, health: 100, mana: 120,
        magic_attack: 100, magic_defense: 90, speed: 100,
        traits: ['Poison 1', 'Healer 1'],
        attacks: ['Strike', 'Poison', 'Poison Strike', 'Poison Mega Strike'],
        attack_style: 'Random',
      }),
      Tanker: () => new CE.Entity({
        name: 'Tanker', artKey: 'tanker', affinity: 'colossal', rarityTier: 2,
        physical_attack: 100, physical_defense: 100, health: 175, mana: 100,
        magic_attack: 75, magic_defense: 100, speed: 50,
        attacks: ['Healing Strike'],
      }),
      Demigod: () => new CE.Entity({
        name: 'Demigod', artKey: 'demigod', affinity: 'radiant', rarityTier: 6,
        physical_attack: 130, physical_defense: 130, health: 130, mana: 130,
        magic_attack: 130, magic_defense: 130, speed: 130,
        traits: ['Omniheal', 'Omniboost'],
        attacks: ['Mega Blast', 'Mega Strike', 'Mega Smash'],
      }),
      Zombie: () => new CE.Entity({
        name: 'Zombie', artKey: 'zombie', affinity: 'venom', rarityTier: 1,
        physical_attack: 100, physical_defense: 50, health: 50, mana: 50,
        magic_attack: 50, magic_defense: 50, speed: 50,
        attacks: ['Poison Strike'],
      }),
      Angel: () => new CE.Entity({
        name: 'Angel', artKey: 'angel', affinity: 'radiant', rarityTier: 4,
        physical_attack: 100, physical_defense: 100, health: 100, mana: 100,
        magic_attack: 100, magic_defense: 100, speed: 100,
        attacks: ['Holy Smash'],
      }),
      Demon: () => new CE.Entity({
        name: 'Demon', artKey: 'demon', affinity: 'infernal', rarityTier: 4,
        physical_attack: 100, physical_defense: 100, health: 100, mana: 100,
        magic_attack: 100, magic_defense: 100, speed: 100,
        attacks: ['Demonic Smash'],
      }),
      Titan: () => new CE.Entity({
        name: 'Titan', artKey: 'titan', affinity: 'colossal', rarityTier: 4,
        physical_attack: 100, physical_defense: 100, health: 100, mana: 100,
        magic_attack: 100, magic_defense: 100, speed: 100,
        attacks: ['Titanic Strike'],
      }),
      Dragon: () => new CE.Entity({
        name: 'Dragon', artKey: 'dragon', affinity: 'draconic', rarityTier: 4,
        physical_attack: 100, physical_defense: 100, health: 100, mana: 100,
        magic_attack: 100, magic_defense: 100, speed: 100,
        attacks: ['Draco Blast'],
      }),
    };
    return map[type]();
  }

  const CLASSIC_MATCHUPS = [
    {
      id: 'zombies_fighter',
      title: '100 Zombies vs Fighter',
      subtitle: 'Classic Horde Endurance',
      build: () => [Array.from({ length: 100 }, () => makeOriginalEntity('Zombie')), [makeOriginalEntity('Fighter')]],
    },
    {
      id: 'angel_demon',
      title: 'Angel vs Demon',
      subtitle: 'Radiant / Infernal 2× Clash',
      build: () => [[makeOriginalEntity('Angel')], [makeOriginalEntity('Demon')]],
    },
    {
      id: 'titan_dragon',
      title: 'Titan vs Dragon',
      subtitle: 'Colossal / Draconic 2× Clash',
      build: () => [[makeOriginalEntity('Titan')], [makeOriginalEntity('Dragon')]],
    },
    {
      id: 'four_horsemen',
      title: 'Four Legends vs Demigod',
      subtitle: 'Dragon, Titan, Angel & Demon',
      build: () => [
        ['Dragon', 'Titan', 'Angel', 'Demon'].map(makeOriginalEntity),
        [makeOriginalEntity('Demigod')],
      ],
    },
    {
      id: 'party_demigod',
      title: 'Party of 6 vs Demigod',
      subtitle: 'Original Full Party Raid',
      build: () => [
        ['Poisoner', 'Fighter', 'Wizard', 'Speedster', 'Tanker', 'Trickster'].map(makeOriginalEntity),
        [makeOriginalEntity('Demigod')],
      ],
    },
  ];

  // Starter deck given to every new player
  const STARTER_CARD_IDS = ['c_002', 'c_003', 'c_004'];

  global.CardData = {
    RARITIES,
    AFFINITIES,
    CARD_CATALOG,
    CARD_BY_ID,
    PACK_TYPES,
    PACK_BY_ID,
    CAMPAIGN_STAGES,
    CLASSIC_MATCHUPS,
    STARTER_CARD_IDS,
    getScaledStats,
    computeCardPower,
    cardToEntity,
    openBoosterPack,
  };
})(typeof window !== 'undefined' ? window : globalThis);
