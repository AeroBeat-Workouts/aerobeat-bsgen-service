// Mirror menu-kit/icons-r3/categories.js picker order. The first three in each
// collection are free. Spaces in art names are part of the persisted ID.
const collections = {
  tide: ['breakwater', 'daybreak', 'alpine', 'aurora', 'eclipse', 'starfall'],
  orbit: ['pip', 'kick', 'loop', 'vox', 'glitch', 'tempo'],
  male: ['ace', 'sprint', 'bass', 'afterburn', 'titan', 'champion'],
  female: ['skye', 'breeze', 'melody', 'neon', 'vega', 'reign'],
  workout: ['slipstream', 'jab', 'dash', 'prism x', 'gold rush', 'sky step'],
  animals: ['miso', 'biscuit', 'chirp', 'gummy', 'saffron', 'sonar'],
  breeds: ['siamese', 'beagle', 'scottish fold', 'husky', 'maine coon', 'poodle'],
  friends: ['clover', 'russet', 'bao', 'flurry', 'scallop', 'prince'],
  entertainment: ['rimshot', 'bassline', 'strum', 'turbo pad', 'premiere', 'encore'],
  food: ['melon pop', 'avo', 'berry blend', 'orbit glaze', 'royal pine', 'aurora swirl'],
  flags: ['checkered', 'pennant', 'bunting', 'finish line', 'jetstream', 'podium'],
  winter: ['star fir', 'snowcap', 'glow string', 'aurora lodge', 'ruby wreath', 'frost prism'],
  newyear: ['party hat', 'confetti', 'float', 'mirrorball', 'midnight', 'sky bloom'],
  aqua: ['fizz', 'zephyr', 'kite', 'pearlwing', 'trade winds', 'hibiscus'],
  pets: ['bombay', 'labrador', 'persian', 'dalmatian', 'bengal', 'papillon'],
  dayone: ['page one', 'first rays', 'new leaf', 'wish crane', 'peak promise', 'golden goal'],
  mlk: ['food drive', 'shared roots', 'book share', 'helping hand', 'unity circle', 'dream block'],
  valentine: ['love post', 'berry dip', 'blush rose', 'wingbeat', 'velvet lock', 'prism crush'],
  presidents: ['town hall', 'bronze toll', 'clock tower', 'golden quill', 'moon rotunda', 'civic seal'],
  patrick: ['lucky leaf', 'jig hat', 'golden shoe', 'rainbow cache', 'emerald cut', 'honey harp'],
  easter: ['zigzag egg', 'peep hatch', 'carrot crunch', 'truffle hop', 'pastel haul', 'jewel yolk'],
  memorial: ['field poppy', 'still light', 'white tulip', 'dusk vigil', 'memory spray', 'ever flame'],
  independence: ['july pop', 'parade drum', 'picnic slice', 'bronze ring', 'july finale', 'regatta'],
  labor: ['site crew', 'lunch pail', 'fresh coat', 'golden shift', 'night builder', 'steam break'],
  halloween: ['boo buddy', 'candy peak', 'grin gourd', 'moon swoop', 'velvet web', 'fizz flask'],
  veterans: ['yellow loop', 'kind note', 'honor pin', 'golden salute', 'service seal', 'laurel heart'],
  thanksgiving: ['pie slice', 'sweet corn', 'cider sip', 'fan tail', 'harvest gold', 'berry basket'],
  christmas: ['mint hook', 'jolly sock', 'ginger snap', 'velvet gift', 'disco bauble', 'sleigh ride'],
  genres: ['rock', 'pop', 'hip hop', 'jazz', 'disco', 'synthwave'],
  moods: ['giggles', 'blue', 'cheeky', 'fired up', 'smitten', 'starstruck'],
  sports: ['kickoff', 'tipoff', 'touchdown', 'fireball', 'orbit ace', 'royal strike'],
  space: ['moon chip', 'peach rings', 'lift off', 'solar relay', 'void tide', 'nova bloom'],
  arcade: ['extra life', 'volt token', 'brick pop', 'neon racer', 'prize claw', 'night shift'],
  weather: ['sunbeam', 'drizzle', 'gust', 'volt', 'prism', 'cyclone'],
  milestones: ['peak flag', 'pulse medal', 'sun cup', 'winged gem', 'ember torch', 'aurora crown'],
};

const tiers = new Map();
for (const [group, names] of Object.entries(collections)) {
  names.forEach((name, index) => tiers.set(`${group}-${name}`, index < 3 ? 'free' : 'paid'));
}

export function iconTier(id) {
  return tiers.get(id) ?? null;
}

const avatarFields = ['style', 'helmet', 'shoes', 'pads', 'color', 'effect'];

export function validAvatar(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Reflect.ownKeys(value).length === avatarFields.length
    && avatarFields.every(key => Object.hasOwn(value, key))
    && (value.style === 'A' || value.style === 'B')
    && typeof value.helmet === 'boolean' && typeof value.shoes === 'boolean' && typeof value.pads === 'boolean'
    && typeof value.color === 'string' && /^#[0-9a-f]{6}$/i.test(value.color)
    && ['none', 'dots', 'wireframe'].includes(value.effect);
}
