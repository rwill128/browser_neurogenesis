// Optional destination of the last growth instruction. Its name survives
// insertions, duplication, loss and time in a seed. A missing address can
// never redirect growth to the instruction now occupying the same slot.
export const RETURN_RULES = 165;

export function validAddress(id) {
  return typeof id === 'string' && /^site-\d+-\d+$/.test(id);
}

export function returnIndex(program) {
  const end = program?.length - 1;
  const op = program?.[end];
  const id = op?.site?.resumeAt;
  if (end < 1 || op?.op !== 'GROW' || !validAddress(id)) return -1;
  let target = -1;
  for (let i = 0; i <= end; i++) {
    const step = program[i];
    if (step?.op !== 'GROW') {
      // Do not fold a WAIT, explicit jump, register change or stop into
      // the repeated sequence. They retain their original control flow.
      if (target >= 0) return -1;
    } else if (step.site?.id === id) {
      if (target >= 0 || i === end) return -1;
      target = i;
    }
  }
  return target;
}

// Only a surviving named terminal instruction can acquire a new target.
// A mutation chooses uniformly among different reachable earlier addresses
// and (if already carrying a target) the old self-loop. A dormant address
// on a nonterminal instruction is preserved through structural edits.
export function varyReturn(program, chance, amount, draw) {
  const end = program.length - 1;
  const op = program[end];
  if (!draw || !(chance > 0 && amount > 0) || op?.op !== 'GROW' ||
      !validAddress(op.site?.id) || draw() >= chance) return false;
  const prev = op.site.resumeAt;
  const options = prev === undefined ? [] : [undefined];
  for (let i = end - 1; i >= 0 && program[i].op === 'GROW'; i--) {
    const id = program[i].site?.id;
    if (id === prev || !validAddress(id)) continue;
    if (program.some((q,j) => j !== i && q.op === 'GROW' && q.site?.id === id)) continue;
    options.push(id);
  }
  if (!options.length) return false;
  const next = options[Math.floor(draw() * options.length)];
  if (next === undefined) delete op.site.resumeAt;
  else op.site.resumeAt = next;
  return true;
}
