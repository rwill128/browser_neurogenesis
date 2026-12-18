// Walk one explicit path back from an observed organism. The active set
// contains only overlapping lives on that path. An unobserved parent leaves
// a gap even when a grandparent or another member of the form is on screen.
export async function ancestorLine(source, index, id, { pollen = new Set(), signal, progress } = {}) {
  if (
    !Number.isSafeInteger(index) ||
    index < 0 ||
    index >= source.ticks.length ||
    !Number.isSafeInteger(id) ||
    id < 0
  )
    throw new Error('Invalid starting sighting.');
  const members = [],
    active = new Set();
  let wanted = id;
  for (let i = index; i >= 0 && (wanted >= 0 || active.size); i--) {
    signal?.throwIfAborted();
    const get = await source.lineage(i, signal);
    signal?.throwIfAborted();
    const add = (member, row) => {
      if (
        row.id !== member.id ||
        row.generation !== member.generation ||
        row.parent !== member.parent ||
        row.donor !== member.donor
      )
        throw new Error('Conflicting parents or generation in recording.');
      member.sightings.push({ ...row, index: i, tick: source.ticks[i] });
    };
    for (const member of active) {
      const row = get(member.id);
      if (row) add(member, row);
      else active.delete(member);
    }
    // Parent and child can occur together in an arbitrary storage order.
    while (wanted >= 0) {
      const row = get(wanted);
      if (!row) {
        if (i === index && !members.length) throw new Error('The starting organism is missing.');
        break;
      }
      const { id: current, parent, donor, generation } = row;
      if (
        current !== wanted ||
        !Number.isSafeInteger(parent) ||
        parent < -1 ||
        parent >= current ||
        !Number.isSafeInteger(donor) ||
        donor < -1 ||
        donor >= current
      )
        throw new Error('Invalid parent in recording.');
      const viaPollen = donor >= 0 && (pollen.has(current) || parent < 0);
      const member = { id: current, parent, donor, generation, viaPollen, sightings: [] };
      add(member, row);
      members.push(member);
      active.add(member);
      wanted = viaPollen ? donor : parent;
    }
    progress?.(index - i + 1, index + 1);
  }
  const regions = new Set();
  let shifts = 0;
  for (const member of members) {
    member.sightings.reverse();
    let previous;
    for (const s of member.sightings) {
      regions.add(s.region);
      if (previous && previous.region !== s.region) shifts++;
      previous = s;
    }
  }
  return { id, index, members: members.reverse(), regions: regions.size, shifts, missing: wanted };
}
