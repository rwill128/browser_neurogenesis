// A genetic program may outlive its donor. Keep only identity and recognition
// fields hot while its grains drift. This leaf is shared with the census reader.
export const dormantDonors = new WeakMap();
export const donorState = (donor) => dormantDonors.get(donor) ?? donor;
