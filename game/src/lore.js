// The narrative spine: Cmdr. Ilsa Venn on the radio, and the discovery log's lore entries.
// Every site has a short entry; the shards and beacons tie them together into one mystery.

export const RADIO = {
  launch: 'Kepler Drift, this is Venn. The signal is still out there — five shards, then home. Try not to become debris.',
  firstScan: 'Good sweep. Anything the array touches, it names. Trust it over your eyes.',
  scanIdle: 'Array\u2019s warm. Keep sweeping — anomalies don\u2019t advertise themselves.',
  shard: (n, need) => `Shard ${n} of ${need} secured. They all hum the same note, Commander. So does the signal.`,
  cache: 'Supplies logged and transferred. Spend them like they\u2019re yours — they are.',
  beacon: 'A beacon? That frequency isn\u2019t in any registry I know. Log it and keep moving.',
  damage: 'Hull\u2019s taking hits! Mind the debris — it does not forgive.',
  radiation: 'You\u2019re inside a burn zone. The hull will cook. Get clear.',
  dock: (name) => `${name} resupplies logged. Don\u2019t get greedy — fuel spent is fuel owed.`,
  deepPing: 'Deep Survey ping — new shard signature on scope. It keeps coming. So do you.',
  win: 'All five shards... and the signal finally makes sense. Come home, Commander. You\u2019ve earned the silence.',
  fuelOut: 'Fuel\u2019s dry and the Drift doesn\u2019t do refunds. Mission failed — but the signal remembers you.',
  hullLost: 'Kepler Drift, we\u2019re losing you... There. We\u2019re losing you. Come in?',
  timeUp: 'The window is closing, Commander. The Drift keeps what it catches.',
};

// Discovery-log entries, keyed by site name. Two or three sentences each.
export const SITE_LORE = {
  'Meridian Anchorage': 'Home. Meridian Anchorage was raised around the first relay Earth ever heard from the Drift. Venn runs survey control from its crowded ops deck, and the drydock still smells of ozone and old coffee.',
  'Vesper Ice': 'A frozen world the color of old glass, ridged with ammonia geysers. Survey teams found pre-relay markings under the ice — too old for anything we have a name for.',
  'Kestrel Relay': 'A lean relay station strung between two dead moons. Its log ends mid-sentence, dated eleven years before the Drift went quiet.',
  'Cindral': 'A lava world wrapped in a permanent storm of ash and ember. The crew calls it Cindral because everything there is either burning or about to be.',
  'Wreck of the ISV Candlewick': 'The Candlewick was a survey cutter lost eleven years ago — the same year the Drift went quiet. Her manifest lists "one (1) anomaly, unclassified."',
  'Goliath Prime': 'A gas giant wide enough to swallow three Aurelian systems. Its bands shift color on a rhythm that matches the shard signal, Venn insists.',
  'Far Haven Dock': 'The friendliest port in the Drift, run by a consortium that charges in goodwill and apologizes in fuel. Its chandlery stocks things we\u2019ve never identified.',
  'The Long Quiet': 'A derelict that has been silent so long the stars have started naming it. Its hull is older than the anchorage and newer than the signal.',
  'Choir of Stones': 'A ruined world of standing stones that hum when the solar wind hits them. The survey array hears harmonics in them — the same note as the shards.',
  'Emberfall': 'Twin volcanoes pour a slow fire across this world\u2019s dark side. Expedition logs describe nights lit like a forge and silence like a held breath.',
  'Pale King': 'A pale gas giant crowned in ice rings, visible from four sectors away. Navigators use it as a lighthouse; mystics use it as an omen.',
  'Derelict Mercy': 'A hospital ship gone dark mid-voyage. Its med bays are intact, its charts unfinished, and one file is labeled "Patient: the Drift."',
  'Threnody': 'An ice world scoring deep rilles that glow faintly at night. Instruments insist the glow is thermal; instruments have been wrong before.',
  'The Cartographer': 'A survey vessel that mapped this system and then kept mapping it. Her last chart shows sectors that don\u2019t exist — yet.',
  'Anchor\u2019s Psalm': 'A verdant world where the ruins of a garden-world civilization still bloom without sunlight. Bees the size of boots pollinate flowers older than Earth.',
  'Hollow Saint': 'A reliquary ship the Drift\u2019s old faiths fought over for a century. It carries no weapons, only bells — and every bell rings a different shard-note.',
};

// Extra lines the discovery log appends for anomalies (shown under the site entry).
export const ANOMALY_LORE = {
  shard: 'A data shard, warm to the touch. It carries a fragment of a signal — the same five notes, over and over, from a source no registry knows.',
  cache: 'A wreck cache: sealed supplies from whoever died out here. Still good. Someone planned ahead; someone always does.',
  beacon: 'A signal beacon broadcasting on a frequency that shouldn\u2019t exist. It isn\u2019t calling for help. It\u2019s answering.',
};
