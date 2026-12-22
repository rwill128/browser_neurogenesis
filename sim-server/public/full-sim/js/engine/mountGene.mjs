// A site can name a joint along each inherited arm. The preference
// remains heritable even in a body without a matching frame.
export const MOUNT_RULES = 164;
const pi = Math.PI;

export function validMount(mount) {
  return !!mount && Object.keys(mount).length === 2 &&
    Number.isInteger(mount.row) && mount.row >= 1 && mount.row <= 7 &&
    Number.isFinite(mount.angle) && Math.abs(mount.angle) <= pi;
}

function fresh(draw) {
  // Start on either of the first two joints with equal probability.
  // Deeper rows are accessible one step at a time.
  return { row: 1 + Math.floor(2 * draw()), angle: (draw() - 0.5) * pi };
}

export function seedMounts(population, draw) {
  for (const b of population) for (const op of b.growthGenome.growthProgram)
    if (op.op === 'GROW' && op.site?.stroke && draw() < 1 / 3)
      op.site.mount = fresh(draw);
}

export function varyMount(site, chance, amount, draw) {
  if (!(chance > 0 && amount > 0) || !site.stroke) return false;
  if (!site.mount) {
    if (draw() >= chance / 3) return false;
    site.mount = fresh(draw);
    return true;
  }
  if (draw() < chance * 2 / 3) {
    delete site.mount;
    return true;
  }
  const {row,angle} = site.mount;
  let nextRow = row, nextAngle = angle;
  if (draw() < chance) nextRow = Math.max(1, Math.min(7, row + (draw() < .5 ? -1 : 1)));
  if (draw() < chance) {
    nextAngle += (draw() - draw()) * Math.min(1, amount) * 2 * pi;
    if (nextAngle > pi) nextAngle -= 2 * pi;
    if (nextAngle < -pi) nextAngle += 2 * pi;
  }
  if (nextRow === row && nextAngle === angle) return false;
  site.mount = {row:nextRow, angle:nextAngle};
  return true;
}
