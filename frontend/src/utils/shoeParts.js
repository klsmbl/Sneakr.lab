// Group names come from the GLB scene hierarchy. GLTFLoader may remove
// punctuation and add numeric suffixes when names are repeated.
const AIR_FORCE_PARTS = {
  heel: 'heel',
  lacemain: 'laces',
  lace: 'laces',
  logostitch: 'stitching',
  nikelogo: 'accent',
  midsole: 'midsole',
  outsole: 'sole',
  stiches: 'stitching',
  trim: 'midsoleRim',
};

const JORDAN_PARTS = {
  accent: 'accent',
  backtop: 'upper',
  logo: 'logo',
  nikelogo: 'logo',
  midsole: 'midsole',
  outsole: 'sole',
  shoelace: 'laces',
  stiching: 'stitching',
  trim: 'midsoleRim',
  upper: 'upper',
};

const AIR_ZOOM_PARTS = {
  accent: 'midsoleRim',
  laces: 'laces',
  logo: 'accent',
  upper: 'upper',
  main: 'upper',
  sole: 'sole',
  outsole: 'sole',
  tongue: 'stitching',
};

const CONVERSE_PARTS = {
  leathermain: 'LEATHER_MAIN',
  eyelets: 'EYELETS',
  heelcap: 'HEELCAP',
  insole: 'INSOLE',
  laces: 'LACES',
  accent: 'MIDSOLE.001',
  midsole: 'MIDSOLE.001',
  outersole: 'OUTERSOLE',
  stiches: 'STITCHES',
  tags: 'TAGS',
  toetip: 'TOETIP',
  tongue: 'TONGUE',
};

const MODEL_PARTS = {
  'nike-alphafly': AIR_ZOOM_PARTS,
  jordan1: JORDAN_PARTS,
  'converse-chuck': CONVERSE_PARTS,
};

export function getShoePart(mesh, modelId) {
  const parts = MODEL_PARTS[modelId] ?? AIR_FORCE_PARTS;
  for (let node = mesh; node; node = node.parent) {
    const name = node.name.toLowerCase().replace(/[\s._-]+/g, '').replace(/\d+$/, '');
    if (Object.hasOwn(parts, name)) return parts[name];
  }
  return modelId === 'converse-chuck' ? 'LEATHER_MAIN' : 'upper';
}
