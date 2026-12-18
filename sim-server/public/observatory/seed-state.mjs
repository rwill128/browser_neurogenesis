// Both ancestry and placement can read these fields without waking a seed.
// Keep this leaf separate so the census viewer need not load the simulator.
export const dormantSeeds = new WeakMap();
export const seedState = (m) => dormantSeeds.get(m) ?? m.embryo;
