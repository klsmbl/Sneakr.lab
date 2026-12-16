import { getSneakerModel, SNEAKER_MODELS } from './sneakerOptions';

export const FINISHES = [
  { id: 'standard', label: 'Standard' },
  { id: 'leather', label: 'Leather', roughness: 0.32, metalness: 0, grain: 0.018 },
  { id: 'suede', label: 'Suede', roughness: 0.98, metalness: 0, grain: 0.035 },
  { id: 'metallic', label: 'Metallic', roughness: 0.23, metalness: 0.8 },
];

export function materialsForModel(modelId, layers) {
  const zones = getSneakerModel(modelId)?.colorZones || [];
  return Object.fromEntries(zones
    .filter(({ id }) => FINISHES.some(f => f.id !== 'standard' && f.id === layers?.[id]))
    .map(({ id }) => [id, layers[id]]));
}

export function describeMaterials(layers, modelIdOrName) {
  const model = getSneakerModel(modelIdOrName) || SNEAKER_MODELS.find(m => m.name === modelIdOrName);
  const zones = model?.colorZones || [];
  return Object.entries(layers || {}).map(([part, finish]) => {
    const zone = zones.find(z => z.id === part)?.label || part;
    const name = FINISHES.find(f => f.id === finish)?.label || 'Standard';
    return `${zone} · ${name}`;
  }).join(', ');
}
