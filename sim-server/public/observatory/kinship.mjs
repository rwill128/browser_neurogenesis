// Parent roles can reverse between crosses. Compare identities and count
// each living sibling once, even when both parental paths reach it.
function childOf(b, id) {
  return id != null && (b.parentBodyId === id || b.pollenParentId === id);
}

// A seed keeps both parents' immediate pedigrees. Read only a confirmed
// parent-child edge. Roles may have reversed since the earlier cross.
export function backcrossChild(body, living) {
  const a = body.parentBodyId,
    b = body.pollenParentId;
  if (a == null || b == null || a === b) return null;
  const recorded = body.observation?.backcrossChild;
  if (recorded === a || recorded === b) return recorded;
  for (const record of body.seedParents ?? []) {
    if (record.id === a && record.descent?.parents?.includes(b)) return a;
    if (record.id === b && record.descent?.parents?.includes(a)) return b;
  }
  if (living?.has(a) && childOf(living.get(a), b)) return a;
  if (living?.has(b) && childOf(living.get(b), a)) return b;
  return null;
}

function younger(a, b) {
  if (
    !a ||
    b.absoluteAgeTicks < a.absoluteAgeTicks ||
    (b.absoluteAgeTicks === a.absoluteAgeTicks && b.id > a.id)
  )
    return b;
  return a;
}

export function livingKin(population, subject) {
  const {
    id,
    observation: { parent, donor, cellMix },
  } = subject;
  let siblings = 0,
    throughDonorOnly = 0,
    children = 0,
    sameMix = 0;
  let sibling = null,
    pollenSibling = null,
    child = null;
  for (const b of population) {
    if (b.id === id) continue;
    if (b.observation.cellMix === cellMix) sameMix++;
    if (childOf(b, id)) {
      children++;
      child = younger(child, b);
    }
    const recipient = childOf(b, parent);
    if (recipient || childOf(b, donor)) {
      siblings++;
      if (!recipient) {
        throughDonorOnly++;
        pollenSibling = younger(pollenSibling, b);
      }
      sibling = younger(sibling, b);
    }
  }
  return { siblings, throughDonorOnly, children, sameMix, sibling, pollenSibling, child };
}
