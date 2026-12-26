import { RECORD_WORDS } from './gpuLifecycle.mjs';
import { birthPlans } from './gpuBirthPlans.mjs';
import { nodeNames } from './tissues.mjs';

// Only run this search on request, against one completed pause. Slots are
// reused. Resolve the ancestral plan from the original core size,
// and use lifetime IDs for both generations of the parent/child display.
export function addedAnatomy({records,positions,live,plan,pigments,edges}) {
  const words = new Uint32Array(records.buffer,records.byteOffset,records.length);
  const alive = new Map(), bodies = new Map(), partners = new Map();
  for (let o=0; o<words.length; o+=RECORD_WORDS) {
    if (words[o+1] && live[4*words[o]+2]) alive.set(words[o+4],o);
  }

  // Materialize sites only for matches and their living relatives.
  function describe(o) {
    if (bodies.has(o)) return bodies.get(o);
    const first = words[o], count = words[o+1], core = words[o+12], original = words[o+15];
    const sites = [], roles = new Map(), layout = [];
    let added = 0, grown = 0;
    for (let j=0; j<count; j++) {
      const k = 4*(first+j), instruction = 12*(first+j);
      // Offsets relative to the first cell ignore centroid shifts when
      // a duplicate changes the center of mass.
      if (j<core) layout.push(pigments[k+3],plan[instruction+6],
        plan[instruction]-plan[12*first],plan[instruction+1]-plan[12*first+1]);
      if (!live[k+2]) continue;
      const x = positions[k], y = positions[k+1], radius = plan[instruction+6]*1.5;
      sites.push({ x:x-radius, y:y-radius },{ x:x+radius, y:y+radius });
      if (j>=core) grown++;
      else if (j>=original) {
        added++;
        const kind = pigments[k+3]-32;
        const name = kind===-1 ? 'Thorn' : nodeNames[kind] ?? 'Cell';
        roles.set(name,(roles.get(name) ?? 0)+1);
      }
    }
    // Compare the birth mesh independently of current bending, rotation,
    // or later growth. Only include links between cells present at birth.
    for (let j=0; j<words[o+3]; j++) {
      const k = 4*(words[o+2]+j);
      const a = edges[k]-first, b = edges[k+1]-first;
      if (a!==b && a<core && b<core) layout.push(a,b,edges[k+2]);
    }
    const body = { founder:words[o+7], id:words[o+4], parent:words[o+5], generation:words[o+6],
      children:words[o+24], core, original, added, grown, roles, sites, layout };
    bodies.set(o,body);
    return body;
  }

  function offer(body,relative,rank) {
    if ((partners.get(body)?.rank ?? 0)<rank) partners.set(body,{ relative,rank });
  }
  const changed = o => words[o+12]>words[o+15];
  for (const o of alive.values()) {
    const p = alive.get(words[o+5]);
    if (p===undefined || (!changed(o) && !changed(p))) continue;
    const child = describe(o), parent = describe(p);
    const alike = child.core===parent.core && child.layout.length===parent.layout.length &&
      child.layout.every((v,i)=>Math.abs(v-parent.layout[i])<.0001);
    const rank = alike ? 1 : 2+Math.abs(child.core-parent.core);
    // Display a difference first, then prefer the direct parent over
    // another offspring reporting the same change in the other direction.
    offer(child,parent,rank+.25);
    offer(parent,child,rank);
  }
  const matches = [];
  for (const o of alive.values()) {
    if (!changed(o)) continue;
    const body = describe(o);
    if (!body.added) continue;
    const { relative,rank } = partners.get(body) ?? { rank:0 };
    matches.push({ ...body,relative,rank });
  }
  return matches.sort((a,b)=>b.rank-a.rank || b.added-a.added ||
    b.children-a.children || b.generation-a.generation || a.id-b.id);
}

// Existing rankings favor visible parent/child comparisons. Preserve
// that order inside each group while giving every novel mesh one turn.
export function orderByShape(matches,novel) {
  const first=[], rest=[], seen=new Set();
  for(const body of matches){
    const shape=novel.get(body.id);
    if(shape===undefined || seen.has(shape)){rest.push(body);continue;}
    seen.add(shape);
    first.push(body);
  }
  return first.concat(rest);
}

export function anatomyFinder(sim,camera,readScene) {
  const $ = id => document.getElementById(id);
  const panel = $('gpuCensus'), find = $('gpuFind'), nav = $('watchNav'), tag = $('focus');
  const plans = birthPlans(sim.scene,nav.parentElement);
  const steps = [...nav.querySelectorAll('[data-step]')];
  const close = $('closeWatch'), details = $('watchSubject');
  nav.setAttribute('aria-label','Browse organisms with added parts');
  close.title = 'Back to population (Esc)';
  close.setAttribute('aria-label','Back to population');
  const novelty = document.createElement('span');
  novelty.id='gpuNovelty';
  novelty.title='Compares the connections at birth with every starting body and its later growth stages. Ignores cell numbering, size and organ type.';
  const legend = document.createElement('small');
  const kin = document.createElement('button');
  kin.id = 'gpuRelative';
  kin.type = 'button';
  nav.firstElementChild.append(novelty,legend,kin);
  nav.firstElementChild.setAttribute('aria-live','polite');
  tag.classList.add('contour');
  let compare, pause, examples, novel, index, selected, comparing;

  function hide() {
    nav.hidden = tag.hidden = true;
    selected = null;
    plans.hide();
  }
  function clear() {
    hide();
    pause = examples = novel = null;
  }
  function show(census) {
    pause = census;
    $('gpuCountNovel').hidden=true;
    find.disabled = !census.evolved;
    $('gpuFindLabel').textContent = census.evolved ? 'Find added parts' : 'No living bodies with additions';
    $('gpuFindCount').textContent = census.evolved.toLocaleString();
    $('gpuEdited').textContent = census.structuralBirths.toLocaleString();
    $('gpuPassed').textContent = census.inheritedPlans.toLocaleString();
  }
  function draw() {
    if (!selected) return;
    const {x,y} = camera.screenPos(selected);
    const bottom = y+selected.depth*camera.view.z;
    tag.hidden = x<0 || x>camera.view.w || bottom<0 || bottom>camera.view.h-40;
    if (!tag.hidden) {
      tag.style.left = x+'px';
      tag.style.top = bottom+'px';
    }
  }

  function choose(step,compare = false) {
    index = (index+step+examples.length)%examples.length;
    const example = examples[index];
    comparing = compare;
    const body = compare ? example.relative : example;
    const relative = compare ? example : example.relative;
    panel.hidden = true;
    nav.hidden = false;
    nav.querySelector('output').textContent = (index+1)+' / '+examples.length;
    for (const b of steps) b.disabled = examples.length===1;
    $('watchKind').textContent = '#'+body.id+' · Gen '+body.generation+' · '+body.children+
      (body.children===1 ? ' child' : ' children');
    details.textContent = 'At birth · '+body.original+' original + '+body.added+' added';
    novelty.textContent = novel.has(body.id) ? 'New pattern of connections' : 'Matches a starting plan';
    novelty.classList.toggle('new',novel.has(body.id));
    kin.hidden = !relative;
    if (relative) {
      const label = relative.id===body.parent ? 'parent' : 'child';
      const diff = relative.core-body.core;
      const note = diff ? Math.abs(diff)+(diff>0 ? ' more' : ' fewer')+(Math.abs(diff)===1 ? ' cell' : ' cells') :
        example.rank<2 ? 'same birth layout' : 'different birth layout';
      kin.textContent = 'Show '+label+' #'+relative.id+' · '+note;
      kin.title = 'Compares organ types, size, arrangement and links at birth.';
    }
    const roles = Array.from(body.roles,([name,n]) => name+(n>1 ? ' × '+n : '')).join(', ');
    legend.textContent = [roles && 'Gold · '+roles, body.grown && 'White · '+body.grown+' grown'].filter(Boolean).join('  /  ');
    legend.title = 'Gold marks inherited additions. White marks cells grown after birth.';
    plans.show(body,relative);
    camera.frameSites(body.sites);
    const { x,y } = camera.view;
    // frameSites uses the shortest span across each world seam. Work in
    // that same coordinate frame when anchoring the ID beneath the body.
    const height = sim.scene.height;
    const depth = Math.max(...body.sites.map(p=>p.y-y-height*Math.round((p.y-y)/height)));
    // On narrow displays the controls share the bottom of the canvas.
    // Fit the body above them and leave room for the organism label.
    const shift = Math.max(0,camera.view.h/2+depth*camera.view.z+37-nav.offsetTop);
    camera.view.y += Math.min(shift,camera.view.h*.15)/camera.view.z;
    selected = { x,y,depth };
    tag.firstElementChild.textContent = 'Organism #'+body.id;
    draw();
  }
  kin.onclick = () => choose(0,!comparing);
  for (const b of steps) {
    const step = Number(b.dataset.step);
    const name = (step===1 ? 'Next' : 'Previous')+' organism with added parts';
    b.title = name+(step===1 ? ' (])' : ' ([)');
    b.setAttribute('aria-label',name);
    b.onclick = () => choose(step);
  }
  close.onclick = () => {
    hide();
    panel.hidden = false;
    find.focus();
  };
  find.onclick = async () => {
    const current = pause;
    if (!current || find.disabled) return;
    if (!examples) {
      find.disabled = true;
      $('gpuFindLabel').textContent = 'Finding added parts…';
      try {
        const scene = sim.scene;
        const snapshot = await readScene({ ...scene, pigments:scene.tracked.get('Cell identity') },
          ['records','positions','live','plan','pigments','edges']);
        if (current!==pause) return;
        if (!compare) {
          const { meshCensus } = await import('./gpuMeshCensus.mjs');
          if (current!==pause) return;
          compare = meshCensus().compareOpening(scene);
        }
        novel = compare(snapshot);
        examples = orderByShape(addedAnatomy(snapshot),novel);
        $('gpuCountNovel').hidden=false;
        $('gpuShapes').textContent=new Set(novel.values()).size.toLocaleString();
        if (!examples.length) {
          $('gpuFindLabel').textContent = 'No added parts visible';
          return;
        }
        index = 0;
        $('gpuFindLabel').textContent = 'Find added parts';
      } catch (error) {
        if (current!==pause) return;
        $('gpuFindLabel').textContent = 'Retry finding added parts';
        console.error(error);
        return;
      } finally {
        if (current===pause) find.disabled = examples?.length===0;
      }
    }
    choose(0);
    (examples.length>1 ? steps[1] : close).focus();
  };
  function shortcut(e) {
    if (nav.hidden) return false;
    if (e.key==='Escape') close.click();
    else if (e.key===']' || e.key==='ArrowRight') choose(1);
    else if (e.key==='[' || e.key==='ArrowLeft') choose(-1);
    else return false;
    e.preventDefault();
    return true;
  }
  return { show,clear,draw,shortcut };
}
