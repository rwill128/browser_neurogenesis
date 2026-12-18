// Stable display vocabulary shared by the simulation and its detached viewer.
export const nodeNames = [
  'Fang',
  'Mouth',
  'Chloroplast',
  'Neuron',
  'Emitter',
  'Swimmer',
  'Eye',
  'Jet',
  'Attractor',
  'Repulsor',
];

const colors = [
  '#ff917a',
  '#ffd479',
  '#bde978',
  '#c1a6ff',
  '#fd93c6',
  '#6aeaca',
  '#91d7ff',
  '#779bff',
  '#f1b78d',
  '#d8def0',
];

export function tissueColor(role) {
  return colors[role] ?? '#b1c5da';
}
