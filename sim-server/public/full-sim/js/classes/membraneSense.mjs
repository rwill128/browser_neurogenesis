import { transport } from './membrane.mjs';

export const MEMBRANE_SENSE_RULES = 128;
export const MEMBRANE_SLOT = 3;
export const MEMBRANE_LABEL = 'Membrane response';

// A non-eye cell responds to local exchange potential, before other cells
// make their claims. This is neither a receipt nor a measure of digestion.
// No price floor here. An empty tile gives no signal even when a cell can
// draw on its own stock. Unit transport gives a half-scale response.
export function membraneResponse(genes, tuned, depth, nutrient) {
  const rate = transport(genes, tuned, depth, nutrient);
  return rate / (1 + rate);
}
