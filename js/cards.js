/* =================================================================
   Pocket Arena — 156 Unique Balanced Cards & d100 Dice Packs
   Set: First Edition (001/156 – 156/156) across 6 rarity tiers
   and 28 woodblock archetypes (35 hand-painted artworks).
   Zero Math.random() — every pull uses CombatEngine.rollDie().
   ================================================================= */
(function (global) {
  'use strict';

  const CE = global.CombatEngine;

  const RARITIES = {
    1: { tier: 1, key: 'common',       symbol: '◊',    label: 'Common',            mult: 0.90, craftCost: 35,  dustValue: 15,  color: '#6E6659', accent: '#8E8475', fullArt: false, foil: 'none' },
    2: { tier: 2, key: 'uncommon',     symbol: '◊◊',   label: 'Uncommon',          mult: 1.04, craftCost: 70,  dustValue: 30,  color: '#2E7A56', accent: '#4C9B74', fullArt: false, foil: 'satin' },
    3: { tier: 3, key: 'rare',         symbol: '◊◊◊',  label: 'Rare',              mult: 1.18, craftCost: 150, dustValue: 60,  color: '#2B5B9E', accent: '#5B88C7', fullArt: false, foil: 'holo' },
    4: { tier: 4, key: 'double_rare',  symbol: '◊◊◊◊', label: 'Double Rare EX',    mult: 1.32, craftCost: 300, dustValue: 120, color: '#6E427A', accent: '#9B6DA6', fullArt: false, foil: 'prismatic' },
    5: { tier: 5, key: 'illustration', symbol: '★',    label: 'Illustration Rare', mult: 1.48, craftCost: 500, dustValue: 220, color: '#C4682A', accent: '#E0934C', fullArt: true,  foil: 'rainbow' },
    6: { tier: 6, key: 'crown',        symbol: '👑',   label: 'Crown Rare',        mult: 1.65, craftCost: 900, dustValue: 450, color: '#9E731A', accent: '#D9AE42', fullArt: true,  foil: 'crown' },
  };

  const AFFINITIES = {
    martial:  { key: 'martial',  label: 'Martial',  color: '#C43E2F', soft: '#F4DFDC', weakTo: 'venom',    strongVs: 'arcane' },
    arcane:   { key: 'arcane',   label: 'Arcane',   color: '#2B5B9E', soft: '#DDE6F2', weakTo: 'martial',  strongVs: 'venom' },
    venom:    { key: 'venom',    label: 'Venom',    color: '#2E7A56', soft: '#DCECE4', weakTo: 'arcane',   strongVs: 'martial' },
    radiant:  { key: 'radiant',  label: 'Radiant',  color: '#B8841E', soft: '#F5EBD4', weakTo: 'infernal', strongVs: 'infernal' },
    infernal: { key: 'infernal', label: 'Infernal', color: '#8E2430', soft: '#F0DADF', weakTo: 'radiant',  strongVs: 'radiant' },
    colossal: { key: 'colossal', label: 'Colossal', color: '#8C5A32', soft: '#EDE2D8', weakTo: 'draconic', strongVs: 'draconic' },
    draconic: { key: 'draconic', label: 'Draconic', color: '#1D6F63', soft: '#D8EBE7', weakTo: 'colossal', strongVs: 'colossal' },
  };

  // Preserved original 26 cards (IDs c_001..c_026 keep existing saves compatible!)
  const CORE_26 = [
    { id: 'c_001', name: 'Risen Zombie',          artKey: 'zombie',    rarityTier: 1, affinity: 'venom',    plate: 'std',      packTags: ['iron', 'abyss'],  stats: { hp: 88,  atk: 30, def: 6,  spd: 6  }, moves: ['Quick Strike', 'Plague Flask'],   abilityId: 'venom_fang',    flavor: 'Shuffles out of the crypt half-asleep, still munching a midnight onigiri.' },
    { id: 'c_002', name: 'Wandering Squire',      artKey: 'human',     rarityTier: 1, affinity: 'martial',  plate: 'std',      packTags: ['iron'],           stats: { hp: 96,  atk: 31, def: 8,  spd: 9  }, moves: ['Quick Strike', 'Heavy Cleave'],   abilityId: 'battle_fury',   flavor: 'Holding her map upside-down with 200% confidence and zero sense of direction.' },
    { id: 'c_003', name: 'Iron Shieldbearer',     artKey: 'tanker',    rarityTier: 1, affinity: 'colossal', plate: 'std',      packTags: ['iron', 'crown'],  stats: { hp: 112, atk: 27, def: 11, spd: 5  }, moves: ['Shield Bash', 'Siphon Strike'],   abilityId: 'iron_guard',    flavor: 'Tiny smug fortress gremlin peeking over a door-sized shield: “Nice try, pal.”' },
    { id: 'c_004', name: 'Apprentice Mage',       artKey: 'wizard',    rarityTier: 1, affinity: 'arcane',   plate: 'std',      packTags: ['iron'],           stats: { hp: 86,  atk: 33, def: 7,  spd: 8  }, moves: ['Arcane Bolt', 'Starfall Blast'],  abilityId: 'mend',          flavor: 'Panics whenever her spellbook floats away—which is roughly every four minutes.' },
    { id: 'c_005', name: 'Plague Alchemist',      artKey: 'poisoner',  rarityTier: 1, affinity: 'venom',    plate: 'std',      packTags: ['iron', 'abyss'],  stats: { hp: 90,  atk: 30, def: 7,  spd: 8  }, moves: ['Venom Dart', 'Plague Flask'],     abilityId: 'venom_fang',    flavor: 'Giggles like a raccoon while shaking mysterious bubbling green jars.' },
    { id: 'c_006', name: 'Fleet Scout',           artKey: 'speedster', rarityTier: 1, affinity: 'martial',  plate: 'std',      packTags: ['iron', 'crown'],  stats: { hp: 84,  atk: 31, def: 6,  spd: 13 }, moves: ['Quick Strike', 'Reckless Rush'],  abilityId: 'windstep',      flavor: 'Late for morning roll-call again—scroll in mouth, scarf at Mach 3.' },

    { id: 'c_007', name: 'Vanguard Fighter',      artKey: 'fighter',   rarityTier: 2, affinity: 'martial',  plate: 'std',      packTags: ['iron'],           stats: { hp: 102, atk: 35, def: 9,  spd: 9  }, moves: ['Quick Strike', 'Reckless Rush'],  abilityId: 'battle_fury',   flavor: 'Solves 99% of tactical puzzles by yelling louder and waving her flag.' },
    { id: 'c_008', name: 'Arcane Scholar',        artKey: 'wizard',    rarityTier: 2, affinity: 'arcane',   plate: 'aizuri',   packTags: ['iron', 'abyss'],  stats: { hp: 94,  atk: 36, def: 8,  spd: 9  }, moves: ['Arcane Bolt', 'Starfall Blast'],  abilityId: 'mend',          flavor: 'Pulls dramatic all-nighters studying constellations and forgetting her shoes.' },
    { id: 'c_009', name: 'Bastion Tanker',        artKey: 'tanker',    rarityTier: 2, affinity: 'colossal', plate: 'sepia',    packTags: ['iron', 'crown'],  stats: { hp: 120, atk: 30, def: 13, spd: 6  }, moves: ['Shield Bash', 'Siphon Strike'],   abilityId: 'iron_guard',    flavor: 'Flashes peace signs from behind three tons of riveted oak and brass.' },
    { id: 'c_010', name: 'Venom Stalker',         artKey: 'poisoner',  rarityTier: 2, affinity: 'venom',    plate: 'jade',     packTags: ['iron', 'abyss'],  stats: { hp: 98,  atk: 33, def: 8,  spd: 10 }, moves: ['Venom Dart', 'Plague Flask'],     abilityId: 'venom_fang',    flavor: 'Insists the neon-green foam is “just extra-spicy matcha tea.”' },
    { id: 'c_011', name: 'Gale Speedster',        artKey: 'speedster', rarityTier: 2, affinity: 'martial',  plate: 'benizuri', packTags: ['iron', 'crown'],  stats: { hp: 92,  atk: 34, def: 7,  spd: 14 }, moves: ['Quick Strike', 'Heavy Cleave'],   abilityId: 'windstep',      flavor: 'Steals your maple leaves and your turn order before you blink.' },
    { id: 'c_012', name: 'Mirror Trickster',      artKey: 'trickster', rarityTier: 2, affinity: 'arcane',   plate: 'std',      packTags: ['iron', 'abyss'],  stats: { hp: 96,  atk: 33, def: 9,  spd: 11 }, moves: ['Arcane Bolt', 'Heavy Cleave'],    abilityId: 'mirror_mask',   flavor: 'Smugly hides three extra aces behind her crooked fox mask.' },

    { id: 'c_013', name: 'Berserker Champion',    artKey: 'fighter',   rarityTier: 3, affinity: 'martial',  plate: 'benizuri', packTags: ['iron'],           stats: { hp: 108, atk: 39, def: 10, spd: 10 }, moves: ['Quick Strike', 'Reckless Rush'],  abilityId: 'battle_fury',   flavor: 'Nose bandage freshly taped, spirit gauge permanently stuck at 1000%.' },
    { id: 'c_014', name: 'Archmage Luminary',     artKey: 'wizard',    rarityTier: 3, affinity: 'arcane',   plate: 'twilight', packTags: ['iron', 'abyss'],  stats: { hp: 102, atk: 40, def: 9,  spd: 10 }, moves: ['Arcane Bolt', 'Starfall Blast'],  abilityId: 'mend',          flavor: 'Finally kept her hat straight—for about six whole seconds.' },
    { id: 'c_015', name: 'Phantom Trickster',     artKey: 'trickster', rarityTier: 3, affinity: 'arcane',   plate: 'aizuri',   packTags: ['iron', 'abyss'],  stats: { hp: 104, atk: 36, def: 10, spd: 12 }, moves: ['Arcane Bolt', 'Heavy Cleave'],    abilityId: 'counter_ward',  flavor: 'Turns serious duels into lantern-bridge comedy routines.' },
    { id: 'c_016', name: 'Seraphic Angel',        artKey: 'angel',     rarityTier: 3, affinity: 'radiant',  plate: 'std',      packTags: ['abyss'],          stats: { hp: 106, atk: 36, def: 11, spd: 10 }, moves: ['Radiant Spark', 'Holy Lance'],    abilityId: 'mend',          flavor: 'Lopsided halo, spotless enthusiasm, feathers clogging the shrine roof.' },
    { id: 'c_017', name: 'Abyssal Demon',         artKey: 'demon',     rarityTier: 3, affinity: 'infernal', plate: 'std',      packTags: ['abyss'],          stats: { hp: 106, atk: 39, def: 9,  spd: 10 }, moves: ['Ember Claw', 'Hellfire Slam'],    abilityId: 'battle_fury',   flavor: '“Fufufu! Behold my sealed left eye—actually wait, I blinked into smoke.”' },

    { id: 'c_018', name: 'Colossus Titan EX',     artKey: 'titan',     rarityTier: 4, affinity: 'colossal', plate: 'std',      packTags: ['crown'],          stats: { hp: 124, atk: 37, def: 13, spd: 7  }, moves: ['Stone Fist', 'Titan Crash'],      abilityId: 'titan_shell',   flavor: 'Could flatten a mountain, chooses instead to go cross-eyed at a tiny sparrow.' },
    { id: 'c_019', name: 'Elder Wyrm EX',         artKey: 'dragon',    rarityTier: 4, affinity: 'draconic', plate: 'std',      packTags: ['crown'],          stats: { hp: 112, atk: 41, def: 10, spd: 11 }, moves: ['Jade Fang', 'Draco Tempest'],     abilityId: 'dragon_breath', flavor: 'Coils over misty peaks strictly to hog the shiniest orb for herself.' },
    { id: 'c_020', name: 'Radiant Archangel EX',  artKey: 'angel',     rarityTier: 4, affinity: 'radiant',  plate: 'sepia',    packTags: ['abyss'],          stats: { hp: 116, atk: 38, def: 12, spd: 11 }, moves: ['Radiant Spark', 'Holy Lance'],    abilityId: 'divine_aegis',  flavor: 'Practiced her heroic sky entrance all week and still tripped on a cloud.' },
    { id: 'c_021', name: 'Hellfire Overlord EX',  artKey: 'demon',     rarityTier: 4, affinity: 'infernal', plate: 'benizuri', packTags: ['abyss'],          stats: { hp: 114, atk: 42, def: 10, spd: 11 }, moves: ['Ember Claw', 'Hellfire Slam'],    abilityId: 'eclipse_drain', flavor: 'Maximum dramatic cape billow powered by pure chuunibyou conviction.' },

    { id: 'c_022', name: 'Sovereign Dragon ★',    artKey: 'dragon',    rarityTier: 5, affinity: 'draconic', plate: 'std',      packTags: ['crown'],          stats: { hp: 118, atk: 43, def: 11, spd: 12 }, moves: ['Jade Fang', 'Draco Tempest'],     abilityId: 'dragon_breath', flavor: '“My orb! No touching! Unless you brought spicy ramen.”' },
    { id: 'c_023', name: 'Worldbreaker Titan ★',  artKey: 'titan',     rarityTier: 5, affinity: 'colossal', plate: 'std',      packTags: ['crown'],          stats: { hp: 130, atk: 40, def: 14, spd: 8  }, moves: ['Stone Fist', 'Titan Crash'],      abilityId: 'titan_shell',   flavor: 'Towering mountain goddess flashing a cheerful two-story peace sign.' },
    { id: 'c_024', name: 'Astral Trickster ★',    artKey: 'trickster', rarityTier: 5, affinity: 'arcane',   plate: 'std',      packTags: ['iron', 'abyss'],  stats: { hp: 114, atk: 40, def: 11, spd: 14 }, moves: ['Arcane Bolt', 'Starfall Blast'],  abilityId: 'mirror_mask',   flavor: 'Definitely did NOT swap your good dice while jumping that lantern bridge.' },

    { id: 'c_025', name: 'Ascendant Demigod',     artKey: 'demigod',   rarityTier: 6, affinity: 'radiant',  plate: 'std',      packTags: ['crown', 'abyss'], stats: { hp: 124, atk: 43, def: 13, spd: 13 }, moves: ['Radiant Spark', 'Crown Judgment'],abilityId: 'divine_aegis',  flavor: 'Supreme goddess of pocket chaos — literally rains golden d6s from heaven.' },
    { id: 'c_026', name: 'Eclipse Sovereign',     artKey: 'eclipse',   rarityTier: 6, affinity: 'infernal', plate: 'std',      packTags: ['crown', 'abyss'], stats: { hp: 122, atk: 45, def: 12, spd: 13 }, moves: ['Ember Claw', 'Eclipse Ruin'],     abilityId: 'eclipse_drain', flavor: '“Behold, mortals: double sixes! Yes, I totally rolled them fair.”' },
  ];

  // Compact tuple specs for the 130 expansion plates (c_027..c_156)
  // [name, artKey, tier, affinity, plate, packTag, [hp,atk,def,spd], [basic,sig], abilityId, flavor]
  const EXPANSION_SPECS = [
    // ---- Tier 1 Common (42 new -> 48 total) ----
    ['Ashland Ronin', 'samurai', 1, 'martial', 'std', 'iron', [94,32,7,9], ['Quick Strike','Heavy Cleave'], 'battle_fury', 'Walks the plum-blossom pass with a patched scabbard.'],
    ['Pinecliff Archer', 'archer', 1, 'martial', 'std', 'iron', [86,31,6,11], ['Quick Strike','Reckless Rush'], 'windstep', 'Measures wind speed by the drift of cedar needles.'],
    ['Courtyard Monk', 'monk', 1, 'radiant', 'std', 'abyss', [98,28,9,8], ['Radiant Spark','Siphon Strike'], 'mend', 'Sweeps temple stone each dawn before ringing the bell.'],
    ['Eave Runner', 'assassin', 1, 'infernal', 'std', 'abyss', [82,32,6,13], ['Ember Claw','Heavy Cleave'], 'windstep', 'Leaves no footprints upon frost-slicked roof tiles.'],
    ['Lantern Medium', 'necromancer', 1, 'venom', 'std', 'abyss', [88,30,7,7], ['Venom Dart','Plague Flask'], 'venom_fang', 'Guides lost wisps back to mossy hillside shrines.'],
    ['Moss Tender', 'druid', 1, 'venom', 'std', 'iron', [96,28,9,7], ['Venom Dart','Siphon Strike'], 'mend', 'Knows every healing root hidden beneath river ferns.'],
    ['Stone Sentry', 'golem', 1, 'colossal', 'std', 'crown', [110,28,11,5], ['Stone Fist','Titan Crash'], 'iron_guard', 'Sleeps upright beside flooded stepping-stones for centuries.'],
    ['Tide Hatchling', 'serpent', 1, 'draconic', 'std', 'crown', [90,30,8,9], ['Jade Fang','Draco Tempest'], 'dragon_breath', 'Skims warm harbor breakers beneath paper lantern boats.'],
    ['Cinder Fledgling', 'phoenix', 1, 'radiant', 'std', 'abyss', [84,32,6,11], ['Radiant Spark','Holy Lance'], 'mend', 'Warms autumn roosts with soft ochre spark feathers.'],
    ['Cedar Crow', 'tengu', 1, 'martial', 'std', 'iron', [86,31,7,12], ['Quick Strike','Heavy Cleave'], 'windstep', 'Mocks clumsy travelers from high mountain branches.'],
    ['Shrine Squire', 'paladin', 1, 'radiant', 'std', 'abyss', [102,29,10,6], ['Shield Bash','Holy Lance'], 'iron_guard', 'Polishes a brass sun shield until dusk settles in.'],
    ['Charm Apprentice', 'witch', 1, 'arcane', 'std', 'iron', [88,32,7,9], ['Arcane Bolt','Starfall Blast'], 'mirror_mask', 'Folds paper talismans into lucky cranes before class.'],
    ['Ogre Bruiser', 'oni', 1, 'infernal', 'std', 'abyss', [104,32,8,6], ['Ember Claw','Hellfire Slam'], 'battle_fury', 'Breaks river boulders just to test a new iron club.'],
    ['Marsh Ghoul', 'zombie', 1, 'venom', 'jade', 'abyss', [92,29,7,5], ['Venom Dart','Plague Flask'], 'venom_fang', 'Wanders knee-deep in reed fog chasing swamp lights.'],
    ['Dusty Traveler', 'human', 1, 'martial', 'sepia', 'iron', [94,30,8,9], ['Quick Strike','Siphon Strike'], 'battle_fury', 'Trades parchment sketches for rice balls at wayside inns.'],
    ['Bridge Halberdier', 'tanker', 1, 'colossal', 'aizuri', 'crown', [114,26,11,5], ['Shield Bash','Titan Crash'], 'iron_guard', 'Never yields a single flagstone when the river swells.'],
    ['Ink Scribe', 'wizard', 1, 'arcane', 'sepia', 'iron', [86,33,6,9], ['Arcane Bolt','Starfall Blast'], 'mend', 'Grinds pine soot for crisp evening calligraphy spells.'],
    ['Herb Mixer', 'poisoner', 1, 'venom', 'sepia', 'iron', [88,30,7,8], ['Venom Dart','Plague Flask'], 'venom_fang', 'Tests bitter mountain tonics on dry stone mortars.'],
    ['Ridge Messenger', 'speedster', 1, 'martial', 'aizuri', 'crown', [82,30,6,14], ['Quick Strike','Reckless Rush'], 'windstep', 'Delivers sealed scrolls faster than mountain swallows fly.'],
    ['Paper Mask', 'trickster', 1, 'arcane', 'sepia', 'iron', [90,30,7,11], ['Arcane Bolt','Heavy Cleave'], 'mirror_mask', 'Sells painted fox masks beside festival goldfish stalls.'],
    ['Valley Spearman', 'samurai', 1, 'martial', 'sepia', 'iron', [96,31,8,8], ['Quick Strike','Heavy Cleave'], 'iron_guard', 'Guards terraced rice paddies against boar and mist.'],
    ['Bamboo Bowman', 'archer', 1, 'venom', 'jade', 'iron', [86,30,7,11], ['Venom Dart','Heavy Cleave'], 'venom_fang', 'Coats goose-feather arrows in cool pine resin.'],
    ['Incense Acolyte', 'monk', 1, 'radiant', 'aizuri', 'abyss', [96,28,9,8], ['Radiant Spark','Holy Lance'], 'mend', 'Watches pale sandalwood smoke curl past wooden eaves.'],
    ['Roof Scout', 'assassin', 1, 'arcane', 'twilight', 'iron', [84,31,6,13], ['Arcane Bolt','Reckless Rush'], 'windstep', 'Balances along cedar beams silent as falling snow.'],
    ['Crypt Lantern', 'necromancer', 1, 'infernal', 'sepia', 'abyss', [90,31,7,7], ['Ember Claw','Plague Flask'], 'venom_fang', 'Keeps blue ghost-fire burning inside a bronze cage.'],
    ['Ginkgo Herbalist', 'druid', 1, 'venom', 'benizuri', 'iron', [98,27,9,7], ['Venom Dart','Siphon Strike'], 'mend', 'Gathers golden autumn leaves to brew calming teas.'],
    ['Pebble Warden', 'golem', 1, 'colossal', 'sepia', 'crown', [112,26,12,5], ['Stone Fist','Titan Crash'], 'iron_guard', 'Stacked by village elders to bless the spring crossing.'],
    ['Harbor Eel', 'serpent', 1, 'draconic', 'aizuri', 'crown', [88,31,7,10], ['Jade Fang','Draco Tempest'], 'dragon_breath', 'Darts between stone piers as morning tides turn jade.'],
    ['Ember Sparrow', 'phoenix', 1, 'infernal', 'benizuri', 'abyss', [82,33,6,11], ['Ember Claw','Hellfire Slam'], 'battle_fury', 'Sparks tiny maple lanterns as it dives through dusk.'],
    ['Mist Flapper', 'tengu', 1, 'draconic', 'aizuri', 'crown', [88,30,7,11], ['Jade Fang','Heavy Cleave'], 'windstep', 'Fans cool valley gusts through narrow cedar ravines.'],
    ['Dawn Acolyte', 'paladin', 1, 'radiant', 'sepia', 'abyss', [100,29,10,6], ['Radiant Spark','Shield Bash'], 'iron_guard', 'Carries a folded white banner stamped with golden rays.'],
    ['Paper Witch', 'witch', 1, 'arcane', 'benizuri', 'iron', [86,32,7,9], ['Arcane Bolt','Starfall Blast'], 'mirror_mask', 'Steers paper butterflies over sleeping orchard fences.'],
    ['Club Novice', 'oni', 1, 'colossal', 'sepia', 'crown', [104,31,9,5], ['Stone Fist','Hellfire Slam'], 'battle_fury', 'Hauls heavy oak kegs uphill without spilling a drop.'],
    ['Barrow Corpse', 'zombie', 1, 'infernal', 'twilight', 'abyss', [92,30,6,6], ['Ember Claw','Plague Flask'], 'venom_fang', 'Still clutches a rusted bell buried three winters ago.'],
    ['Village Recruit', 'human', 1, 'martial', 'jade', 'iron', [94,30,8,8], ['Quick Strike','Shield Bash'], 'iron_guard', 'Borrowed his uncle’s tin helmet for his first tournament.'],
    ['Oak Shield', 'tanker', 1, 'colossal', 'jade', 'crown', [110,27,11,5], ['Shield Bash','Siphon Strike'], 'iron_guard', 'Stands steady beneath rain drumming on seasoned oak.'],
    ['Lantern Mage', 'wizard', 1, 'radiant', 'benizuri', 'abyss', [88,32,7,8], ['Radiant Spark','Starfall Blast'], 'mend', 'Illuminates night ferries with warm amber light orbs.'],
    ['Vial Runner', 'poisoner', 1, 'arcane', 'aizuri', 'iron', [88,31,7,9], ['Venom Dart','Starfall Blast'], 'venom_fang', 'Sprints past market carts with corked jade flasks.'],
    ['Maple Runner', 'speedster', 1, 'infernal', 'sepia', 'abyss', [84,31,6,13], ['Ember Claw','Reckless Rush'], 'windstep', 'Leaves red autumn leaves spinning down cobbled alleys.'],
    ['Festival Juggler', 'trickster', 1, 'martial', 'benizuri', 'iron', [90,31,7,10], ['Quick Strike','Heavy Cleave'], 'mirror_mask', 'Hides bamboo dice inside wide woven festival sleeves.'],
    ['Shrine Guard', 'angel', 1, 'radiant', 'sepia', 'abyss', [96,30,9,8], ['Radiant Spark','Holy Lance'], 'iron_guard', 'Keeps quiet vigil beneath snow-dusted cedar eaves.'],
    ['Ash Imp', 'demon', 1, 'infernal', 'sepia', 'abyss', [88,33,6,9], ['Ember Claw','Hellfire Slam'], 'battle_fury', 'Tosses warm charcoal pebbles from kiln rooftops.'],

    // ---- Tier 2 Uncommon (34 new -> 40 total) ----
    ['Sakura Blademaster', 'samurai', 2, 'martial', 'benizuri', 'iron', [100,35,9,10], ['Quick Strike','Heavy Cleave'], 'battle_fury', 'Slices drifting petals in half before they touch moss.'],
    ['Crane Longbow', 'archer', 2, 'martial', 'aizuri', 'iron', [92,36,7,12], ['Quick Strike','Heavy Cleave'], 'windstep', 'Fires twin feathered shafts across cloudy valleys.'],
    ['Bronze Staff Monk', 'monk', 2, 'colossal', 'sepia', 'crown', [108,31,11,8], ['Stone Fist','Siphon Strike'], 'iron_guard', 'Each ring chime steadies allies against looming storms.'],
    ['Midnight Shinobi', 'assassin', 2, 'infernal', 'twilight', 'abyss', [88,37,7,14], ['Ember Claw','Reckless Rush'], 'windstep', 'Vanishes into temple incense before lanterns relight.'],
    ['Bone Lanternist', 'necromancer', 2, 'venom', 'twilight', 'abyss', [96,34,8,8], ['Venom Dart','Plague Flask'], 'venom_fang', 'Herds restless wisps along forgotten stone causeways.'],
    ['Elder Fern Druid', 'druid', 2, 'venom', 'jade', 'iron', [106,32,10,8], ['Venom Dart','Siphon Strike'], 'mend', 'Binds moss and cedar bark over cracked shrine roofs.'],
    ['River Guardian', 'golem', 2, 'colossal', 'aizuri', 'crown', [120,31,13,6], ['Stone Fist','Titan Crash'], 'titan_shell', 'Kneels calmly as turquoise rapids spill past its hands.'],
    ['Reef Serpent', 'serpent', 2, 'draconic', 'jade', 'crown', [98,35,9,11], ['Jade Fang','Draco Tempest'], 'dragon_breath', 'Wreathes coastal reefs in curling seafoam rings.'],
    ['Maple Phoenix', 'phoenix', 2, 'radiant', 'benizuri', 'abyss', [94,37,7,12], ['Radiant Spark','Holy Lance'], 'mend', 'Each wingbeat scatters bright saffron sparks at dusk.'],
    ['Gorge Tengu', 'tengu', 2, 'martial', 'sepia', 'iron', [96,36,8,13], ['Quick Strike','Reckless Rush'], 'windstep', 'Calls roaring gusts through steep mossy cliffs.'],
    ['Banner Paladin', 'paladin', 2, 'radiant', 'aizuri', 'abyss', [112,33,12,7], ['Shield Bash','Holy Lance'], 'iron_guard', 'Plants white silk flags firmly upon scorched tiles.'],
    ['Crescent Witch', 'witch', 2, 'arcane', 'twilight', 'iron', [94,37,8,10], ['Arcane Bolt','Starfall Blast'], 'counter_ward', 'Balances glowing moon charms atop delicate fingers.'],
    ['Storm Oni', 'oni', 2, 'infernal', 'benizuri', 'abyss', [110,37,9,7], ['Ember Claw','Hellfire Slam'], 'battle_fury', 'Drums thunder off volcanic ridges with every swing.'],
    ['Silver Valkyrie', 'valkyrie', 2, 'radiant', 'std', 'abyss', [104,35,10,11], ['Radiant Spark','Holy Lance'], 'mend', 'Descends through sunlit alpine mist with quiet resolve.'],
    ['Moss Revenant', 'zombie', 2, 'venom', 'twilight', 'abyss', [102,34,8,6], ['Venom Dart','Plague Flask'], 'venom_fang', 'Wears thick grave-lichen thicker than iron mail.'],
    ['Wayfarer Captain', 'human', 2, 'martial', 'aizuri', 'iron', [102,34,9,10], ['Quick Strike','Siphon Strike'], 'battle_fury', 'Leads ragged scouts safely over high winter passes.'],
    ['Wall Breaker', 'fighter', 2, 'colossal', 'sepia', 'crown', [108,35,10,8], ['Stone Fist','Reckless Rush'], 'battle_fury', 'Cracks oak palisades with one bare shoulder charge.'],
    ['Tome Keeper', 'wizard', 2, 'arcane', 'sepia', 'iron', [94,37,8,9], ['Arcane Bolt','Starfall Blast'], 'counter_ward', 'Locks star maps behind ink-drawn barrier seals.'],
    ['Pine Apothecary', 'poisoner', 2, 'venom', 'sepia', 'iron', [100,33,9,10], ['Venom Dart','Plague Flask'], 'mend', 'Carries remedies and venoms tucked in the same sash.'],
    ['Roof Acrobat', 'speedster', 2, 'arcane', 'twilight', 'iron', [90,35,7,14], ['Arcane Bolt','Heavy Cleave'], 'windstep', 'Vaults festival ropes holding painted paper kites.'],
    ['Painted Kitsune', 'trickster', 2, 'arcane', 'benizuri', 'iron', [96,34,9,12], ['Arcane Bolt','Heavy Cleave'], 'mirror_mask', 'Swaps wooden dice before rivals finish blinking.'],
    ['Cloud Messenger', 'angel', 2, 'radiant', 'aizuri', 'abyss', [102,34,10,10], ['Radiant Spark','Holy Lance'], 'mend', 'Delivers gilded decrees above misty pine crowns.'],
    ['Cinder Brute', 'demon', 2, 'infernal', 'sepia', 'abyss', [102,37,8,9], ['Ember Claw','Hellfire Slam'], 'battle_fury', 'Breathes red embers into cracked temple braziers.'],
    ['Jade Wyrmling', 'dragon', 2, 'draconic', 'std', 'crown', [100,36,9,10], ['Jade Fang','Draco Tempest'], 'dragon_breath', 'Circles bamboo terraces chasing pale full moons.'],
    ['Caldera Golem', 'titan', 2, 'colossal', 'sepia', 'crown', [118,32,12,6], ['Stone Fist','Titan Crash'], 'titan_shell', 'Carries tiny cedar trees sprouting along its brow.'],
    ['Autumn Ronin', 'samurai', 2, 'infernal', 'sepia', 'abyss', [100,36,9,9], ['Ember Claw','Reckless Rush'], 'battle_fury', 'Swears no oath beyond the warmth of his own steel.'],
    ['Reed Archer', 'archer', 2, 'venom', 'std', 'iron', [92,35,8,12], ['Venom Dart','Heavy Cleave'], 'venom_fang', 'Waits motionless in tall marsh grass at sunrise.'],
    ['Lantern Monk', 'monk', 2, 'radiant', 'benizuri', 'abyss', [106,32,10,9], ['Radiant Spark','Siphon Strike'], 'mend', 'Paints protective glyphs across wooden footbridges.'],
    ['Fog Assassin', 'assassin', 2, 'venom', 'jade', 'iron', [90,36,7,13], ['Venom Dart','Reckless Rush'], 'windstep', 'Moves inside thick valley steam without stirring moss.'],
    ['Crypt Caller', 'necromancer', 2, 'arcane', 'aizuri', 'abyss', [96,35,8,9], ['Arcane Bolt','Plague Flask'], 'counter_ward', 'Summons soft blue lanterns from quiet hillside graves.'],
    ['Grove Sentinel', 'druid', 2, 'colossal', 'std', 'crown', [110,32,11,7], ['Stone Fist','Siphon Strike'], 'iron_guard', 'Commands gnarled oak roots to shield tiny shrines.'],
    ['Wave Dancer', 'serpent', 2, 'draconic', 'twilight', 'crown', [96,36,8,12], ['Jade Fang','Draco Tempest'], 'windstep', 'Leaps cleanly over curling indigo ocean crests.'],
    ['Amber Herald', 'paladin', 2, 'radiant', 'benizuri', 'abyss', [110,34,11,8], ['Shield Bash','Holy Lance'], 'iron_guard', 'Raises brass shields gleaming against storm clouds.'],
    ['Twilight Mystic', 'witch', 2, 'arcane', 'aizuri', 'iron', [94,36,8,11], ['Arcane Bolt','Starfall Blast'], 'mirror_mask', 'Reads omens inside floating indigo ink ripples.'],

    // ---- Tier 3 Rare (25 new -> 30 total) ----
    ['Dusk Swordsman', 'samurai', 3, 'martial', 'twilight', 'iron', [108,39,10,11], ['Quick Strike','Heavy Cleave'], 'battle_fury', 'Draws once beneath falling sakura; whispers never echo.'],
    ['Skyline Archer', 'archer', 3, 'radiant', 'benizuri', 'abyss', [98,40,8,13], ['Radiant Spark','Heavy Cleave'], 'windstep', 'Pins falling maple leaves to distant cedar posts.'],
    ['Temple Master', 'monk', 3, 'radiant', 'sepia', 'abyss', [112,35,12,9], ['Radiant Spark','Siphon Strike'], 'mend', 'Balances iron staff rings still as mountain glass.'],
    ['Moonblade Shinobi', 'assassin', 3, 'arcane', 'aizuri', 'iron', [96,41,8,14], ['Arcane Bolt','Reckless Rush'], 'windstep', 'Strikes in the silver blink between drifting clouds.'],
    ['Hitodama Keeper', 'necromancer', 3, 'venom', 'std', 'abyss', [104,38,9,9], ['Venom Dart','Plague Flask'], 'venom_fang', 'Commands a ring of pale jade spirits through pine fog.'],
    ['Antler Sage', 'druid', 3, 'venom', 'twilight', 'iron', [112,35,11,9], ['Venom Dart','Siphon Strike'], 'mend', 'Calls blooming emerald vines out of ancient basalt.'],
    ['Shrine Colossus', 'golem', 3, 'colossal', 'std', 'crown', [126,35,14,6], ['Stone Fist','Titan Crash'], 'titan_shell', 'Hears every prayer murmured beside its mossy knees.'],
    ['Tidal Wyrm', 'serpent', 3, 'draconic', 'aizuri', 'crown', [106,39,10,11], ['Jade Fang','Draco Tempest'], 'dragon_breath', 'Turns coastal bays to ink-blue whirlpools at midnight.'],
    ['Dawn Phoenix', 'phoenix', 3, 'radiant', 'std', 'abyss', [102,41,8,13], ['Radiant Spark','Holy Lance'], 'mend', 'Rises from ash embers trailing saffron ribbon plumes.'],
    ['Peak Tengu', 'tengu', 3, 'draconic', 'benizuri', 'crown', [104,39,9,13], ['Jade Fang','Reckless Rush'], 'windstep', 'Splits alpine storm clouds with a single leaf-fan snap.'],
    ['Sunbound Paladin', 'paladin', 3, 'radiant', 'std', 'abyss', [118,36,13,8], ['Shield Bash','Holy Lance'], 'divine_aegis', 'Shines cleanly across white shrine banners at noon.'],
    ['Lantern Enchantress', 'witch', 3, 'arcane', 'std', 'iron', [100,40,9,11], ['Arcane Bolt','Starfall Blast'], 'counter_ward', 'Wears a wide woven brim rimmed in spinning paper charms.'],
    ['Crimson Oni', 'oni', 3, 'infernal', 'std', 'abyss', [116,41,10,8], ['Ember Claw','Hellfire Slam'], 'battle_fury', 'Shatters stone watchtowers with spiked iron fury.'],
    ['Frost Valkyrie', 'valkyrie', 3, 'radiant', 'aizuri', 'abyss', [110,38,11,11], ['Radiant Spark','Holy Lance'], 'iron_guard', 'Guards high alpine ridges behind feathered steel wings.'],
    ['Crypt Sovereign', 'zombie', 3, 'venom', 'sepia', 'abyss', [112,37,9,7], ['Venom Dart','Plague Flask'], 'venom_fang', 'Wears moss-heavy silk once draped over ancient rulers.'],
    ['Gale Courier', 'speedster', 3, 'martial', 'jade', 'iron', [96,39,8,15], ['Quick Strike','Heavy Cleave'], 'windstep', 'Leaves red scarf ribbons snapping above slate tiles.'],
    ['Venom Apothecary', 'poisoner', 3, 'venom', 'twilight', 'iron', [104,37,10,11], ['Venom Dart','Plague Flask'], 'venom_fang', 'Brews jade elixirs strong enough to crack iron pots.'],
    ['Bastion Warden', 'tanker', 3, 'colossal', 'twilight', 'crown', [126,33,14,7], ['Shield Bash','Siphon Strike'], 'iron_guard', 'Defends the bridge until morning cranes cross the sky.'],
    ['Jade Dragon', 'dragon', 3, 'draconic', 'jade', 'crown', [108,40,10,11], ['Jade Fang','Draco Tempest'], 'dragon_breath', 'Coils silently around moonlit cedar mountain peaks.'],
    ['Moss Titan', 'titan', 3, 'colossal', 'jade', 'crown', [124,36,13,7], ['Stone Fist','Titan Crash'], 'titan_shell', 'Carries miniature pine groves across misty valleys.'],
    ['Vanguard Ronin', 'fighter', 3, 'infernal', 'twilight', 'abyss', [108,40,10,10], ['Ember Claw','Reckless Rush'], 'battle_fury', 'Fights best where glowing charcoal embers cloud the floor.'],
    ['Mirror Oracle', 'wizard', 3, 'arcane', 'jade', 'iron', [102,40,9,11], ['Arcane Bolt','Starfall Blast'], 'mirror_mask', 'Turns incoming spells aside with silk-smooth geometry.'],
    ['Shrine Striker', 'human', 3, 'radiant', 'benizuri', 'abyss', [106,38,10,10], ['Radiant Spark','Siphon Strike'], 'battle_fury', 'Carries a blessed oak shield warmed by morning rays.'],
    ['Abyssal Oni', 'oni', 3, 'infernal', 'twilight', 'abyss', [114,41,9,9], ['Ember Claw','Hellfire Slam'], 'eclipse_drain', 'Haunts red volcanic calderas under blackened moons.'],
    ['Sky Seraph', 'angel', 3, 'radiant', 'benizuri', 'abyss', [108,38,11,11], ['Radiant Spark','Holy Lance'], 'divine_aegis', 'Draws crisp golden halos behind mist-veiled peaks.'],

    // ---- Tier 4 Double Rare EX (14 new -> 18 total) ----
    ['Kensei Samurai EX', 'samurai', 4, 'martial', 'std', 'iron', [114,42,11,12], ['Quick Strike','Heavy Cleave'], 'battle_fury', 'Unmatched across seven provinces beneath pink petals.'],
    ['Tempest Archer EX', 'archer', 4, 'draconic', 'aizuri', 'crown', [104,43,9,14], ['Jade Fang','Draco Tempest'], 'windstep', 'Her shafts summon jade rain before they land.'],
    ['Lotus Abbot EX', 'monk', 4, 'radiant', 'sepia', 'abyss', [120,38,13,10], ['Radiant Spark','Siphon Strike'], 'mend', 'Calms raging storms with one resonant brass ring.'],
    ['Eclipse Shinobi EX', 'assassin', 4, 'infernal', 'twilight', 'abyss', [102,44,9,15], ['Ember Claw','Reckless Rush'], 'eclipse_drain', 'Strikes when the moon slips cleanly behind ink clouds.'],
    ['Spirit Shepherd EX', 'necromancer', 4, 'venom', 'aizuri', 'abyss', [112,40,10,10], ['Venom Dart','Plague Flask'], 'venom_fang', 'Commands a hundred glowing lantern spirits at once.'],
    ['Heartwood Druid EX', 'druid', 4, 'venom', 'jade', 'iron', [118,38,12,9], ['Venom Dart','Siphon Strike'], 'mend', 'Wakes sleeping shrine forests with one whispered verse.'],
    ['Valkyrie Captain EX', 'valkyrie', 4, 'radiant', 'std', 'abyss', [116,40,12,12], ['Radiant Spark','Holy Lance'], 'divine_aegis', 'Rides alpine gusts gleaming in antique gold plate.'],
    ['Ironclad Oni EX', 'oni', 4, 'infernal', 'benizuri', 'abyss', [122,44,11,9], ['Ember Claw','Hellfire Slam'], 'battle_fury', 'Carves canyons through basalt crags with a single swing.'],
    ['Falls Guardian EX', 'golem', 4, 'colossal', 'jade', 'crown', [132,37,15,6], ['Stone Fist','Titan Crash'], 'titan_shell', 'Waterfalls crash harmlessly across its carved seals.'],
    ['Maelstrom Serpent EX', 'serpent', 4, 'draconic', 'twilight', 'crown', [112,43,11,12], ['Jade Fang','Draco Tempest'], 'dragon_breath', 'Rises over red coastal torii gates in indigo spray.'],
    ['Solar Phoenix EX', 'phoenix', 4, 'radiant', 'benizuri', 'abyss', [108,44,9,13], ['Radiant Spark','Holy Lance'], 'dragon_breath', 'Ignites amber clouds into blazing saffron ribbons.'],
    ['Gale Tengu EX', 'tengu', 4, 'martial', 'twilight', 'iron', [108,42,10,14], ['Quick Strike','Reckless Rush'], 'windstep', 'Rules the misty ridge above every mortal castle.'],
    ['Dawn Crusader EX', 'paladin', 4, 'radiant', 'sepia', 'abyss', [124,39,14,9], ['Shield Bash','Holy Lance'], 'divine_aegis', 'Raises the gilded sun banner to mend every ally.'],
    ['Mooncharm Witch EX', 'witch', 4, 'arcane', 'benizuri', 'iron', [108,43,10,12], ['Arcane Bolt','Starfall Blast'], 'counter_ward', 'Bends starlit talismans into unbreakable ward rings.'],

    // ---- Tier 5 Illustration Rare ★ (9 new -> 12 total — Full-Art Vertical!) ----
    ['Vermilion Phoenix ★', 'phoenix', 5, 'radiant', 'std', 'abyss', [114,45,10,14], ['Radiant Spark','Crown Judgment'], 'dragon_breath', 'Gilded ribbon tail feathers sweep across temple spires at dawn.'],
    ['Tidecall Serpent ★', 'serpent', 5, 'draconic', 'std', 'crown', [118,44,12,12], ['Jade Fang','Draco Tempest'], 'dragon_breath', 'Towers above seafoam crests before a serene full moon.'],
    ['Skyhalberd Valkyrie ★', 'valkyrie', 5, 'radiant', 'std', 'abyss', [120,42,13,12], ['Radiant Spark','Holy Lance'], 'divine_aegis', 'Descends through golden cloud ribbons over snowy peaks.'],
    ['Warlord Oni ★', 'oni', 5, 'infernal', 'std', 'abyss', [126,45,11,10], ['Ember Claw','Hellfire Slam'], 'battle_fury', 'A horned lacquer silhouette crowned in amber flame.'],
    ['Moonlight Dragon ★', 'dragon', 5, 'draconic', 'aizuri', 'crown', [120,44,12,12], ['Jade Fang','Draco Tempest'], 'dragon_breath', 'Printed in rare Prussian aizuri blue ink over cotton washi.'],
    ['Autumn Titan ★', 'titan', 5, 'colossal', 'sepia', 'crown', [132,41,14,8], ['Stone Fist','Titan Crash'], 'titan_shell', 'Warm ochre dusk clings to waterfalls pouring off its chest.'],
    ['Lantern Trickster ★', 'trickster', 5, 'arcane', 'benizuri', 'iron', [114,41,11,15], ['Arcane Bolt','Starfall Blast'], 'counter_ward', 'Leaps across vermilion lantern bridges under twin moons.'],
    ['Celestial Phoenix ★', 'phoenix', 5, 'infernal', 'twilight', 'abyss', [114,46,10,14], ['Ember Claw','Eclipse Ruin'], 'eclipse_drain', 'Cinder plumes swirl high into twilight crimson clouds.'],
    ['Stormtide Serpent ★', 'serpent', 5, 'colossal', 'jade', 'crown', [122,42,13,11], ['Stone Fist','Draco Tempest'], 'titan_shell', 'Coiled jade scales gleam beneath foaming indigo swells.'],

    // ---- Tier 6 Crown Rare 👑 (6 new -> 8 total — Gold Filigree Full-Art!) ----
    ['Golden Phoenix 👑', 'phoenix', 6, 'radiant', 'std', 'abyss', [120,46,12,14], ['Radiant Spark','Crown Judgment'], 'divine_aegis', 'Struck in burnished gold leaf over dawn-tinted washi.'],
    ['Abyssal Oni Lord 👑', 'oni', 6, 'infernal', 'std', 'abyss', [128,46,12,11], ['Ember Claw','Eclipse Ruin'], 'eclipse_drain', 'Crowned in lacquer crimson above roaring volcanic waves.'],
    ['Leviathan Sovereign 👑', 'serpent', 6, 'draconic', 'std', 'crown', [124,45,13,13], ['Jade Fang','Draco Tempest'], 'dragon_breath', 'Commands every tide between the moon and coastal torii.'],
    ['Valkyrie Empress 👑', 'valkyrie', 6, 'radiant', 'std', 'abyss', [124,44,14,13], ['Radiant Spark','Holy Lance'], 'divine_aegis', 'Holds the brass sun halo high above frosted mountain peaks.'],
    ['Starbound Demigod 👑', 'demigod', 6, 'arcane', 'aizuri', 'iron', [122,44,13,14], ['Arcane Bolt','Crown Judgment'], 'mirror_mask', 'Prussian-blue aspect of the pocket pantheon.'],
    ['Crimson Sovereign 👑', 'eclipse', 6, 'infernal', 'benizuri', 'abyss', [122,47,12,13], ['Ember Claw','Eclipse Ruin'], 'eclipse_drain', 'Where lacquer shadow swallows daylight, every die lands six.'],
  ];

  // Deterministic archetype + 2–4 slot kit assignment for all 156 cards
  const ARCHETYPE_KITS = {
    venom: {
      atk:     ['atk_venom', 'atk_plague_bolt'],
      play:    ['play_fumes', 'play_catalyst'],
      trigger: ['trg_toxic_aura', 'trg_overheal', 'trg_counter'],
      ult:     'ult_plague_burst',
    },
    bastion: {
      atk:     ['atk_shield_slam', 'atk_strike'],
      play:    ['play_fortify', 'play_entrench'],
      trigger: ['trg_barricade', 'trg_thorns', 'trg_counter'],
      ult:     'ult_fortress_slam',
    },
    storm: {
      atk:     ['atk_arcane', 'atk_starfall'],
      play:    ['play_spark_draw', 'play_overcharge'],
      trigger: ['trg_storm_zap', 'trg_mirror', 'trg_loaded_dice'],
      ult:     'ult_infinite_storm',
    },
    tempo: {
      atk:     ['atk_twin', 'atk_flurry', 'atk_execute', 'atk_draco'],
      play:    ['play_war_cry', 'play_mark', 'play_sky_dive'],
      trigger: ['trg_loaded_dice', 'trg_windstep', 'trg_fury'],
      ult:     'ult_crit_blender',
    },
    inferno: {
      atk:     ['atk_ember', 'atk_hellfire'],
      play:    ['play_ignite', 'play_combust'],
      trigger: ['trg_wildfire', 'trg_fury', 'trg_loaded_dice'],
      ult:     'ult_supernova',
    },
    eclipse: {
      atk:     ['atk_siphon', 'atk_radiant'],
      play:    ['play_sanctuary', 'play_blood_ritual'],
      trigger: ['trg_overheal', 'trg_fury', 'trg_counter'],
      ult:     'ult_soul_harvest',
    },
  };

  function _pickArchetype(c, idx) {
    if (c.abilityId === 'venom_fang' || c.affinity === 'venom') return 'venom';
    if (c.abilityId === 'titan_shell' || c.abilityId === 'iron_guard' || c.affinity === 'colossal') return 'bastion';
    if (c.abilityId === 'mirror_mask' || c.affinity === 'arcane') return 'storm';
    if (c.abilityId === 'eclipse_drain' || (c.affinity === 'radiant' && (c.abilityId === 'mend' || c.abilityId === 'divine_aegis'))) return 'eclipse';
    if (c.affinity === 'infernal') return 'inferno';
    if (c.affinity === 'draconic') return (idx % 3 === 0) ? 'inferno' : 'tempo';
    return 'tempo';
  }

  function _buildCardArchetypeAndKit(raw, idx) {
    const archetype = _pickArchetype(raw, idx);
    const pool = ARCHETYPE_KITS[archetype];
    const hash = idx + raw.name.length * 3;
    const atkSlot = pool.atk[hash % pool.atk.length];
    const playSlot = pool.play[(idx + (raw.rarityTier % 2)) % pool.play.length];
    const kit = [atkSlot, playSlot];

    // Tier 2–3 unlock Slot 3 (TRIGGER), Tier 4–6 unlock Slot 4 (ULT)
    if (raw.rarityTier >= 2) {
      let trgSlot = pool.trigger[hash % pool.trigger.length];
      if (raw.abilityId === 'mirror_mask') trgSlot = 'trg_mirror';
      else if (raw.abilityId === 'windstep') trgSlot = 'trg_windstep';
      else if (raw.abilityId === 'counter_ward') trgSlot = 'trg_counter';
      else if (raw.abilityId === 'titan_shell') trgSlot = 'trg_barricade';
      else if (raw.abilityId === 'battle_fury') trgSlot = 'trg_fury';
      else if (raw.abilityId === 'mend') trgSlot = 'trg_overheal';
      kit.push(trgSlot);
    }
    if (raw.rarityTier >= 4) {
      kit.push(pool.ult);
    }
    return { archetype, kit };
  }

  // Hand-tuned showcase kits on key starter & boss cards so combos shine immediately!
  const SIGNATURE_KITS = {
    c_001: { archetype: 'venom',   kit: ['atk_venom', 'play_fumes'] },
    c_005: { archetype: 'venom',   kit: ['atk_plague_bolt', 'play_catalyst'] },
    c_003: { archetype: 'bastion', kit: ['atk_shield_slam', 'play_fortify'] },
    c_033: { archetype: 'bastion', kit: ['atk_shield_slam', 'play_entrench'] },
    c_004: { archetype: 'storm',   kit: ['atk_arcane', 'play_spark_draw'] },
    c_032: { archetype: 'storm',   kit: ['atk_arcane', 'play_overcharge'] },
    c_002: { archetype: 'tempo',   kit: ['atk_twin', 'play_war_cry'] },
    c_006: { archetype: 'tempo',   kit: ['atk_flurry', 'play_mark'] },
    c_027: { archetype: 'tempo',   kit: ['atk_twin', 'play_sky_dive'] },
    c_029: { archetype: 'eclipse', kit: ['atk_siphon', 'play_sanctuary'] },
    c_030: { archetype: 'inferno', kit: ['atk_ember', 'play_ignite'] },
    c_036: { archetype: 'inferno', kit: ['atk_ember', 'play_combust'] },
    c_138: { archetype: 'inferno', kit: ['atk_hellfire', 'play_ignite', 'trg_wildfire', 'ult_supernova'] },
    c_140: { archetype: 'bastion', kit: ['atk_shield_slam', 'play_fortify', 'trg_barricade', 'ult_fortress_slam'] },
    c_143: { archetype: 'venom',   kit: ['atk_plague_bolt', 'play_fumes', 'trg_toxic_aura', 'ult_plague_burst'] },
    c_150: { archetype: 'venom',   kit: ['atk_venom', 'play_catalyst', 'trg_toxic_aura', 'ult_plague_burst'] },
    c_151: { archetype: 'inferno', kit: ['atk_hellfire', 'play_combust', 'trg_wildfire', 'ult_supernova'] },
    c_152: { archetype: 'inferno', kit: ['atk_hellfire', 'play_ignite', 'trg_fury', 'ult_supernova'] },
    c_153: { archetype: 'venom',   kit: ['atk_plague_bolt', 'play_catalyst', 'trg_toxic_aura', 'ult_plague_burst'] },
    c_154: { archetype: 'bastion', kit: ['atk_shield_slam', 'play_entrench', 'trg_barricade', 'ult_fortress_slam'] },
    c_156: { archetype: 'tempo',   kit: ['atk_flurry', 'play_mark', 'trg_loaded_dice', 'ult_crit_blender'] },
  };

  function _finalizeCard(base, idx) {
    const sig = SIGNATURE_KITS[base.id];
    const built = sig || _buildCardArchetypeAndKit(base, idx);
    return {
      ...base,
      artKey: base.id,
      plate: 'std',
      cardType: 'fighter',
      setNum: `${String(idx + 1).padStart(3, '0')}/156`,
      archetype: built.archetype,
      kit: built.kit,
    };
  }

  const CARD_CATALOG = [
    ...CORE_26.map((c, idx) => _finalizeCard(c, idx)),
    ...EXPANSION_SPECS.map((sp, idx) => {
      const n = 27 + idx;
      const [name, artKey, rarityTier, affinity, plate, packTag, st, moves, abilityId, flavor] = sp;
      return _finalizeCard({
        id: `c_${String(n).padStart(3, '0')}`,
        name, artKey, rarityTier, affinity, plate,
        packTags: [packTag],
        stats: { hp: st[0], atk: st[1], def: st[2], spd: st[3] },
        moves, abilityId, flavor,
      }, 26 + idx);
    }),
  ];

  // ---------- 12 Collectible Item / Upgrade Cards (UPG 01/12 – 12/12) ----------
  const RAW_ITEM_CATALOG = [
    {
      id: 'i_001', setNum: 'UPG 01/12', cardType: 'item', icon: '🍜',
      name: 'Spicy Battle Ramen', artKey: 'i_001', rarityTier: 1, affinity: 'martial', archetype: 'tempo', cost: 1,
      plate: 'std', packTags: ['iron', 'crown'],
      upgrade: { atk: 9, hp: 16 },
      shortEffect: '+9 ATK · +16 HP',
      flavor: 'Extra chili oil, two eggs, and +300% shonen protagonist shouting volume.',
    },
    {
      id: 'i_002', setNum: 'UPG 02/12', cardType: 'item', icon: '🧪',
      name: 'Gremlin Slime Flask', artKey: 'i_002', rarityTier: 1, affinity: 'venom', archetype: 'venom', cost: 1,
      plate: 'std', packTags: ['iron', 'abyss'],
      upgrade: { atk: 6, hp: 10, grantSlotId: 'trg_toxic_aura' },
      shortEffect: '+6 ATK · +10 HP · +Toxic Aura',
      flavor: 'Do NOT lick the winking skull cork. Yes, she already licked it.',
    },
    {
      id: 'i_003', setNum: 'UPG 03/12', cardType: 'item', icon: '🛡️',
      name: 'Padded Kotatsu Shield', artKey: 'i_003', rarityTier: 1, affinity: 'colossal', archetype: 'bastion', cost: 1,
      plate: 'std', packTags: ['iron', 'crown'],
      upgrade: { shield: 12, def: 2, grantSlotId: 'trg_barricade' },
      shortEffect: '+12 ⛨ · +2 DEF · +Barricade',
      flavor: 'Too cozy to leave, too iron-plated for bosses to flip over.',
    },
    {
      id: 'i_004', setNum: 'UPG 04/12', cardType: 'item', icon: '📜',
      name: 'Overclocked Cram Scroll', artKey: 'i_004', rarityTier: 1, affinity: 'arcane', archetype: 'storm', cost: 2,
      plate: 'std', packTags: ['iron', 'abyss'],
      upgrade: { atk: 5, draw: 1, grantSlotId: 'trg_storm_zap' },
      shortEffect: '+5 ATK · Draw +1 · +Storm Zap',
      flavor: 'Three semesters of lightning magic scribbled inside one panicked margin.',
    },
    {
      id: 'i_005', setNum: 'UPG 05/12', cardType: 'item', icon: '🥟',
      name: 'Supernova Chili Bun', artKey: 'i_005', rarityTier: 2, affinity: 'infernal', archetype: 'inferno', cost: 1,
      plate: 'std', packTags: ['abyss'],
      upgrade: { atk: 5, hp: 8, grantSlotId: 'trg_wildfire' },
      shortEffect: '+5 ATK · +8 HP · +Wildfire',
      flavor: 'One bite turns your breath into a fireball.',
    },
    {
      id: 'i_006', setNum: 'UPG 06/12', cardType: 'item', icon: '🍵',
      name: 'Immortal Matcha Mug', artKey: 'i_006', rarityTier: 2, affinity: 'radiant', archetype: 'eclipse', cost: 1,
      plate: 'std', packTags: ['abyss', 'crown'],
      upgrade: { hp: 6, heal: 8, grantSlotId: 'trg_overheal' },
      shortEffect: '+6 HP · Heal 8 · +Drain',
      flavor: 'Served piping hot at 3 AM between questionable dungeon choices.',
    },
    {
      id: 'i_007', setNum: 'UPG 07/12', cardType: 'item', icon: '🦔',
      name: 'Spiky Sea-Urchin Cape', artKey: 'i_007', rarityTier: 2, affinity: 'colossal', archetype: 'bastion', cost: 1,
      plate: 'std', packTags: ['crown'],
      upgrade: { shield: 10, def: 2, grantSlotId: 'trg_thorns' },
      shortEffect: '+10 ⛨ · +2 DEF · +Iron Thorns',
      flavor: 'Guaranteed zero hugs and maximum reflected regret.',
    },
    {
      id: 'i_008', setNum: 'UPG 08/12', cardType: 'item', icon: '🎲',
      name: 'Loaded Bento Dice', artKey: 'i_008', rarityTier: 3, affinity: 'martial', archetype: 'tempo', cost: 2,
      plate: 'std', packTags: ['iron', 'crown'],
      upgrade: { atk: 10, spd: 3, grantSlotId: 'trg_loaded_dice' },
      shortEffect: '+10 ATK · +3 SPD · +Loaded Dice',
      flavor: 'Hidden politely beneath the pickled plum. Totally regulation-legal, probably.',
    },
    {
      id: 'i_009', setNum: 'UPG 09/12', cardType: 'item', icon: '🪭',
      name: 'Turbo Tengu Fan', artKey: 'i_009', rarityTier: 3, affinity: 'draconic', archetype: 'tempo', cost: 2,
      plate: 'std', packTags: ['iron', 'crown'],
      upgrade: { atk: 10, spd: 5, grantSlotId: 'trg_windstep' },
      shortEffect: '+10 ATK · +5 SPD · +Windstep',
      flavor: 'One lazy flick launches rival hats and entire turn orders into orbit.',
    },
    {
      id: 'i_010', setNum: 'UPG 10/12', cardType: 'item', icon: '🪞',
      name: 'Kitsune Selfie Mirror', artKey: 'i_010', rarityTier: 3, affinity: 'arcane', archetype: 'storm', cost: 2,
      plate: 'std', packTags: ['iron', 'abyss'],
      upgrade: { atk: 4, hp: 8, grantSlotId: 'trg_counter' },
      shortEffect: '+4 ATK · +8 HP · +Counter Ward',
      flavor: 'Bounces back bad spells, bad vibes, and unflattering battle angles.',
    },
    {
      id: 'i_011', setNum: 'UPG 11/12', cardType: 'item', icon: '🗡️',
      name: 'Rubber-Duck Katana EX', artKey: 'i_011', rarityTier: 4, affinity: 'infernal', archetype: 'inferno', cost: 2,
      plate: 'std', packTags: ['iron', 'abyss'],
      upgrade: { atk: 16, hp: 20, grantSlotId: 'trg_fury' },
      shortEffect: '+16 ATK · +20 HP · +Berserk Fury',
      flavor: 'Forged in volcanic steel. The squeaky duck charm gives +100 morale.',
    },
    {
      id: 'i_012', setNum: 'UPG 12/12', cardType: 'item', icon: '👑',
      name: 'Cardboard Sovereign Crown ★', artKey: 'i_012', rarityTier: 5, affinity: 'radiant', archetype: 'eclipse', cost: 2,
      plate: 'std', packTags: ['crown', 'abyss'],
      upgrade: { atk: 12, hp: 18, shield: 14, grantSlotId: 'ult_crit_blender' },
      shortEffect: '+12 ATK · +18 HP · +14 ⛨ · +ULT',
      flavor: 'Taped together with gold duct tape and unstoppable protagonist energy.',
    },
  ];
  const ITEM_CATALOG = RAW_ITEM_CATALOG;

  const ITEM_BY_ID = Object.fromEntries(ITEM_CATALOG.map(it => [it.id, it]));
  const ALL_CARDS = [...CARD_CATALOG, ...ITEM_CATALOG];
  const CARD_BY_ID = Object.fromEntries(ALL_CARDS.map(c => [c.id, c]));

  function getScaledStats(card, flair = 0, equippedItem = null) {
    if (!card) return { hp: 0, atk: 0, def: 0, spd: 0 };
    if (card.cardType === 'item') {
      const up = card.upgrade || {};
      return {
        hp: Math.round(up.hp || 0),
        atk: Math.round(up.atk || 0),
        def: Math.round(up.def || 0),
        spd: Math.round(up.spd || 0),
      };
    }
    const rMult = RARITIES[card.rarityTier].mult;
    const fMult = 1 + Math.min(3, flair || 0) * 0.04;
    const m = rMult * fMult;
    const s = card.stats;
    const out = {
      hp:  Math.round(s.hp  * m),
      atk: Math.round(s.atk * m),
      def: Math.round(s.def * m),
      spd: Math.round(s.spd * m),
    };
    if (equippedItem && equippedItem.upgrade) {
      const up = equippedItem.upgrade;
      out.hp += Math.round(up.hp || 0);
      out.atk += Math.round(up.atk || 0);
      out.def += Math.round(up.def || 0);
      out.spd += Math.round(up.spd || 0);
      if (up.grantSlotId && ((card.kit || []).length >= 4 || (card.kit || []).includes(up.grantSlotId))) {
        out.atk += 8;
        out.hp += 12;
      }
    }
    return out;
  }

  function computeCardPower(card, flair = 0, equippedItem = null) {
    if (!card) return 0;
    if (card.cardType === 'item') {
      const up = card.upgrade || {};
      const slBonus = up.grantSlotId ? ((CE.KIT_SLOTS[up.grantSlotId] && CE.KIT_SLOTS[up.grantSlotId].kind === 'ULT') ? 36 : 22) : 0;
      return Math.round((up.hp || 0) * 0.9 + (up.atk || 0) * 2.5 + (up.def || 0) * 2.1 + (up.spd || 0) * 1.4 + (up.shield || 0) * 1.1 + (up.heal || 0) * 0.8 + (up.draw || 0) * 18 + slBonus);
    }
    const s = getScaledStats(card, flair, equippedItem);
    const kit = (card.kit || []).slice();
    if (equippedItem && equippedItem.upgrade && equippedItem.upgrade.grantSlotId && kit.length < 4 && !kit.includes(equippedItem.upgrade.grantSlotId)) {
      kit.push(equippedItem.upgrade.grantSlotId);
    }
    const slotValue = kit.reduce((sum, id) => {
      const sl = CE.KIT_SLOTS[id];
      if (!sl) return sum;
      if (sl.kind === 'ULT') return sum + 36;
      if (sl.kind === 'TRIGGER') return sum + 20;
      if (sl.kind === 'PLAY') return sum + 12;
      return sum + 8;
    }, 0);
    return Math.round(s.hp * 0.9 + s.atk * 2.5 + s.def * 2.1 + s.spd * 1.4 + slotValue);
  }

  function cardToEntity(card, flair = 0, equippedItem = null) {
    const s = getScaledStats(card, flair, null);
    const ent = new CE.Entity({
      name: card.name,
      cardId: card.id,
      rarityTier: card.rarityTier,
      affinity: card.affinity,
      archetype: card.archetype || 'tempo',
      artKey: card.artKey,
      plate: card.plate || 'std',
      hp: s.hp, atk: s.atk, def: s.def, spd: s.spd,
      kit: (card.kit || ['atk_strike', 'play_war_cry']).slice(),
    });
    if (equippedItem && equippedItem.cardType === 'item' && CE.applyItemUpgrade) {
      CE.applyItemUpgrade(ent, equippedItem);
    }
    return ent;
  }

  // ---------- 3 Booster Packs ----------
  const PACK_TYPES = [
    {
      id: 'iron', name: 'Iron & Arcana', subtitle: 'Blades, Mages & Gear',
      description: 'Swords, spells & battle gear.',
      featuredCardId: 'c_155',
      showcaseIds: ['c_155', 'c_148', 'c_014', 'i_011'],
      palette: { bg: '#203F36', accent: '#D5B15B', trim: '#E8DEC7', ink: '#FBF9F4' },
    },
    {
      id: 'abyss', name: 'Celestial & Abyss', subtitle: 'Angels, Demons & Oni',
      description: 'Celestials, demons & eclipse.',
      featuredCardId: 'c_020',
      showcaseIds: ['c_026', 'c_020', 'c_152', 'i_012'],
      palette: { bg: '#5B1E28', accent: '#E0BA62', trim: '#F4E9D6', ink: '#FBF9F4' },
    },
    {
      id: 'crown', name: 'Primordial Crown', subtitle: 'Dragons, Titans & Dice',
      description: 'Dragons, titans & crown rares.',
      featuredCardId: 'c_025',
      showcaseIds: ['c_025', 'c_151', 'c_023', 'i_008'],
      palette: { bg: '#1F2329', accent: '#E4BA4E', trim: '#F5E8C3', ink: '#FBF9F4' },
    },
  ];
  const PACK_BY_ID = Object.fromEntries(PACK_TYPES.map(p => [p.id, p]));

  const D100_SLOT5_TABLE = [
    { tier: 2, min: 1,  max: 40, label: '01–40 (40%)' },
    { tier: 3, min: 41, max: 68, label: '41–68 (28%)' },
    { tier: 4, min: 69, max: 86, label: '69–86 (18%)' },
    { tier: 5, min: 87, max: 96, label: '87–96 (10%)' },
    { tier: 6, min: 97, max: 100, label: '97–100 (4%)' },
  ];

  function _pickWeightedDie(items, weights) {
    const total = weights.reduce((a, b) => a + b, 0);
    let r = CE.rollDie(total);
    for (let i = 0; i < items.length; i++) {
      r -= weights[i];
      if (r <= 0) return items[i];
    }
    return items[items.length - 1];
  }

  function _pickCardOfTier(tier, packId) {
    const pool = CARD_CATALOG.filter(c => c.rarityTier === tier);
    const weights = pool.map(c => (c.packTags.includes(packId) ? 24 : 10));
    return _pickWeightedDie(pool, weights);
  }

  function _pickItemCard(packId) {
    const weights = ITEM_CATALOG.map(it => {
      const packBonus = it.packTags.includes(packId) ? 2 : 1;
      const tierWeight = Math.max(2, 16 - it.rarityTier * 3);
      return tierWeight * packBonus;
    });
    return _pickWeightedDie(ITEM_CATALOG, weights);
  }

  function _rollSlotTier(slotNum, nextEx, nextStar) {
    const d = CE.rollDie(100);
    if (slotNum <= 2) return d <= 65 ? 1 : 2;
    if (slotNum === 3) return d <= 45 ? 1 : d <= 82 ? 2 : 3;
    if (slotNum === 4) return d <= 55 ? 2 : d <= 85 ? 3 : 4;
    if (nextStar >= 10) return CE.rollDie(4) === 4 ? 6 : 5;
    if (nextEx >= 5) return d <= 60 ? 4 : d <= 88 ? 5 : 6;
    for (const row of D100_SLOT5_TABLE) {
      if (d >= row.min && d <= row.max) return row.tier;
    }
    return 2;
  }

  function openBoosterPack(packId, pityEx = 0, pityStar = 0) {
    const nextEx = pityEx + 1;
    const nextStar = pityStar + 1;
    const godRoll = CE.rollDie(100);
    const isGodPack = godRoll >= 99;

    if (isGodPack) {
      const cards = [
        _pickCardOfTier(4, packId),
        _pickCardOfTier(4, packId),
        _pickCardOfTier(5, packId),
        _pickItemCard(packId),
        _pickCardOfTier(CE.rollDie(6) >= 4 ? 6 : 5, packId),
      ];
      return { cards, isGodPack: true, godRoll, newPityEx: 0, newPityStar: 0 };
    }

    const slots = [1, 2, 3, 4, 5].map(n => {
      if (n === 4 && CE.rollDie(6) >= 5) return _pickItemCard(packId);
      return _pickCardOfTier(_rollSlotTier(n, nextEx, nextStar), packId);
    });
    const hitEx = slots.some(c => c.rarityTier >= 4);
    const hitStar = slots.some(c => c.rarityTier >= 5);

    return {
      cards: slots,
      isGodPack: false,
      godRoll,
      newPityEx: hitEx ? 0 : nextEx,
      newPityStar: hitStar ? 0 : nextStar,
    };
  }

  // Helper to assemble clean 10-card archetype decks from catalog cards
  function _pickDeckIds(archetype, minTier, maxTier, extras = []) {
    const primary = CARD_CATALOG
      .filter(c => c.archetype === archetype && c.rarityTier >= minTier && c.rarityTier <= maxTier)
      .sort((a, b) => b.rarityTier - a.rarityTier || a.id.localeCompare(b.id))
      .map(c => c.id);
    const picked = [...extras];
    for (const id of primary) {
      if (picked.length >= 10) break;
      if (!picked.includes(id)) picked.push(id);
    }
    if (picked.length < 10) {
      const fallback = CARD_CATALOG
        .filter(c => c.rarityTier >= minTier && c.rarityTier <= maxTier && !picked.includes(c.id))
        .sort((a, b) => b.rarityTier - a.rarityTier);
      for (const c of fallback) {
        if (picked.length >= 10) break;
        picked.push(c.id);
      }
    }
    return picked.slice(0, 10);
  }

  // ---------- 7 Campaign Stages — Every Fight Is a Symmetric 10v10 Deck Duel! ----------
  const CAMPAIGN_STAGES = [
    {
      id: 'st_1', num: 1, title: 'Courtyard Apprentice', subtitle: '10-Card Tempo Duel',
      archetype: 'tempo', deckLabel: 'Apprentice Tempo', aiLevel: 1,
      enemyDeckIds: ['c_002', 'c_006', 'c_027', 'c_028', 'c_036', 'c_040', 'c_044', 'c_046', 'c_001', 'i_001'],
      rewardDust: 80, rewardPacks: 1,
    },
    {
      id: 'st_2', num: 2, title: 'Plague Alchemist', subtitle: '10-Card Venom Catalyst',
      archetype: 'venom', deckLabel: 'Venom Catalyst', aiLevel: 1,
      enemyDeckIds: ['c_001', 'c_005', 'c_010', 'c_031', 'c_032', 'c_039', 'c_043', 'c_047', 'i_002', 'i_001'],
      rewardDust: 110, rewardPacks: 1,
    },
    {
      id: 'st_3', num: 3, title: 'Iron Bridge Warden', subtitle: '10-Card Fortress Slam',
      archetype: 'bastion', deckLabel: 'Fortress Barricade', aiLevel: 2,
      enemyDeckIds: ['c_003', 'c_009', 'c_033', 'c_041', 'c_052', 'c_062', 'c_076', 'c_086', 'i_003', 'i_007'],
      rewardDust: 150, rewardPacks: 1,
    },
    {
      id: 'st_4', num: 4, title: 'Lantern Stormcaller', subtitle: '10-Card Arcane Storm',
      archetype: 'storm', deckLabel: 'Storm Draw Engine', aiLevel: 2,
      enemyDeckIds: ['c_004', 'c_008', 'c_012', 'c_014', 'c_015', 'c_081', 'c_087', 'c_091', 'i_004', 'i_010'],
      rewardDust: 200, rewardPacks: 2,
    },
    {
      id: 'st_5', num: 5, title: 'Crimson Warlord', subtitle: '10-Card Burn Detonate',
      archetype: 'inferno', deckLabel: 'Inferno Supernova', aiLevel: 2,
      enemyDeckIds: _pickDeckIds('inferno', 2, 4, ['c_017', 'c_021', 'c_126', 'i_005', 'i_011']),
      rewardDust: 260, rewardPacks: 2,
    },
    {
      id: 'st_6', num: 6, title: 'Eclipse Vanguard', subtitle: '10-Card Immortal Drain',
      archetype: 'eclipse', deckLabel: 'Immortal Drain ★', aiLevel: 3,
      enemyDeckIds: _pickDeckIds('eclipse', 3, 5, ['c_020', 'c_021', 'c_025', 'i_006', 'i_012']),
      rewardDust: 340, rewardPacks: 2,
    },
    {
      id: 'st_7', num: 7, title: 'Grand Pantheon Master', subtitle: '10-Card 4-Slot Legends',
      archetype: 'tempo', deckLabel: 'Crown Pantheon 👑', aiLevel: 3,
      enemyDeckIds: ['c_020', 'c_022', 'c_023', 'c_024', 'c_025', 'c_026', 'c_149', 'c_150', 'i_011', 'i_012'],
      rewardDust: 550, rewardPacks: 3,
    },
  ];

  // ---------- 4 Iconic Showcase 10-Card Archetype Decks ----------
  const CLASSIC_MATCHUPS = [
    {
      id: 'venom_catalyst_duel', title: '999 Poison Catalyst', subtitle: '10-Card Venom Engine (AI L3)',
      archetype: 'venom', deckLabel: '999 Poison Catalyst', aiLevel: 3,
      enemyDeckIds: _pickDeckIds('venom', 1, 5, ['c_005', 'c_001', 'c_127', 'i_002', 'i_006']),
    },
    {
      id: 'fortress_slam_clash', title: '200 Shield Barricade', subtitle: '10-Card Fortress Slam (AI L3)',
      archetype: 'bastion', deckLabel: 'Fortress Slam', aiLevel: 3,
      enemyDeckIds: _pickDeckIds('bastion', 2, 5, ['c_018', 'c_023', 'c_131', 'i_003', 'i_007']),
    },
    {
      id: 'infinite_storm_mirror', title: 'Arcane Storm Engine', subtitle: '10-Card Draw Storm (AI L3)',
      archetype: 'storm', deckLabel: 'Infinite Storm', aiLevel: 3,
      enemyDeckIds: _pickDeckIds('storm', 2, 6, ['c_024', 'c_014', 'c_155', 'i_004', 'i_010']),
    },
    {
      id: 'crown_pantheon_duel', title: 'Crown 4-Slot Legends', subtitle: '10-Card Pantheon Boss (AI L3)',
      archetype: 'eclipse', deckLabel: 'Crown Legends 👑', aiLevel: 3,
      enemyDeckIds: ['c_025', 'c_026', 'c_151', 'c_152', 'c_153', 'c_154', 'c_155', 'c_156', 'i_011', 'i_012'],
    },
  ];

  // Starter items granted to every collection so players can equip & play upgrades immediately!
  const STARTER_ITEM_IDS = ['i_001', 'i_002', 'i_003', 'i_004'];

  // 10-card starter deck: 8 combo fighters + 2 ready-to-drag Item/Upgrade cards!
  const STARTER_DECK_IDS = [
    'c_001', 'c_005', // Venom + Catalyst
    'c_003', 'c_033', // Bastion Fortify + Body Slam/Entrench
    'c_004', 'c_032', // Storm Draw + Mana Surge
    'c_002', 'c_006', // Tempo Twin Slash + Flurry/Mark
    'i_001', 'i_003', // Spicy Battle Ramen + Padded Kotatsu Shield
  ];
  const STARTER_CARD_IDS = [...STARTER_DECK_IDS, 'c_029', 'c_036', 'i_002', 'i_004'];

  global.CardData = {
    RARITIES,
    AFFINITIES,
    CARD_CATALOG,
    ITEM_CATALOG,
    ITEM_BY_ID,
    ALL_CARDS,
    CARD_BY_ID,
    PACK_TYPES,
    PACK_BY_ID,
    D100_SLOT5_TABLE,
    CAMPAIGN_STAGES,
    CLASSIC_MATCHUPS,
    STARTER_ITEM_IDS,
    STARTER_CARD_IDS,
    STARTER_DECK_IDS,
    getScaledStats,
    computeCardPower,
    cardToEntity,
    openBoosterPack,
  };
})(typeof window !== 'undefined' ? window : globalThis);

