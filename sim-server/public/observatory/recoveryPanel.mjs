import { RECOVERY_MINUTES } from './recoveryCycle.mjs';
import { habitats } from './world.mjs';
import { FIELD_ORGAN_RULES } from './worldFeatures.mjs';
import { FEATURE_RULES } from './planFloor.mjs';

const size = (bytes) => (bytes / 1e6).toLocaleString(undefined, { maximumFractionDigits: 1 }) + ' MB';
const date = (t) => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' });
const tick = (n) => 'tick ' + n.toLocaleString();

// Mount only for an in-browser world. A linked runner owns its own policy.
// Browsing local saves is explicit and never touches the user's file picker.
export function recoveryPanel({ session, fileJob, restored, notify }) {
  const el = (id) => document.getElementById(id);
  const section = el('recovery');
  const saved = el('recoveryList');
  const status = el('recoveryState');
  const note = el('recoveryNote');
  let active = null,
    last,
    version = 0;
  section.hidden = false;
  el('recoveryHelp').textContent =
    'Save now and every ' +
    RECOVERY_MINUTES +
    ' minutes while this world changes. Keep two copies here. ' +
    'Saving briefly pauses the simulation. Use a file for a permanent copy.';
  el('recoveryPrivacy').textContent =
    location.protocol === 'file:'
      ? 'Other local HTML files may share this browser storage. Use recovery only if you trust them.'
      : 'Use the same browser profile and address to return. Clearing site data removes these saves.';

  function update(state = {}) {
    active = state.active ?? null;
    last = state.summary;
    status.textContent = state.saving ? 'Saving…' : active ? 'On · ' + tick(last.tick) : 'Off';
    el('enableRecovery').hidden = !!active;
    el('refreshRecovery').hidden = el('disableRecovery').hidden = !active;
    el('archive').classList.toggle('recovering', !!active);
    if (state.error) {
      const message = 'Recovery stopped. ' + state.error + ' The world can still run.';
      note.textContent = message;
      notify(message, 9500);
    }
  }

  function row(run) {
    const item = document.createElement('article');
    const current = run.id === active;
    const label = document.createElement('strong');
    const habitat = Object.hasOwn(habitats, run.habitat) ? habitats[run.habitat].name : run.habitat;
    label.textContent = habitat + ' · ' + run.scale + '×' + (run.bodyScale === .5 ? ' · Half-size creatures' : '') +
      (run.spawnEyes ? ' · Eyes allowed' : '') +
      (run.rules >= FEATURE_RULES && run.dyes !== false ? ' · Dyes' : '') +
      (run.rules >= FIELD_ORGAN_RULES && run.fieldOrgans !== false ? ' · Attractors & repulsors' : '') +
      ' · Seed ' + run.seed;
    const meta = document.createElement('small');
    meta.textContent = date(run.updatedAt) + ' · ' + run.backend + ' · ' + size(run.totalSize);
    const generations = document.createElement('small');
    generations.textContent =
      (current ? 'Current · ' : '') +
      'Saved ' +
      tick(run.tick) +
      (run.generations.length > 1 ? ' · Backup ' + tick(run.generations[1].tick) : '');
    const buttons = document.createElement('div');
    const recover = document.createElement('button');
    recover.className = 'secondary';
    recover.dataset.recover = run.id;
    recover.textContent = 'Restore paused';
    buttons.append(recover);
    if (!current) {
      const remove = document.createElement('button');
      remove.dataset.forget = run.id;
      remove.className = 'secondary';
      remove.textContent = 'Delete';
      buttons.append(remove);
    }
    item.append(label, meta, generations, buttons);
    return item;
  }

  async function refresh() {
    if (!section.open) return;
    const request = ++version;
    try {
      const state = await session().listRecovery();
      if (request !== version) return;
      update(state);
      const total = state.runs.reduce((n, r) => n + r.totalSize, 0);
      note.textContent = state.runs.length
        ? size(total) + ' in this browser. Restoring replaces the open world and resumes recovery.'
        : 'No recovery saves in this browser at this address.';
      saved.replaceChildren(...state.runs.map(row));
      el('recoveryControls').hidden = false;
    } catch (e) {
      if (request !== version) return;
      el('recoveryControls').hidden = true;
      note.textContent = e.message;
      saved.replaceChildren();
    }
  }

  function job(label, action) {
    version++;
    return fileJob(label, async (progress) => {
      await action(progress);
      await refresh();
    });
  }
  section.ontoggle = () => {
    if (section.open && !el('files').dataset.busy) refresh();
  };
  el('enableRecovery').onclick = () =>
    job('Saving first copy', async (progress) => {
      update(await session().enableRecovery(progress));
      el('fileStatus').textContent = 'Recovery on. Saved ' + tick(last.tick) + '.';
    });
  el('refreshRecovery').onclick = () =>
    job('Saving recovery', async (progress) => {
      update(await session().writeRecovery(progress));
      el('fileStatus').textContent = 'Recovery is current through ' + tick(last.tick) + '.';
    });
  el('disableRecovery').onclick = () =>
    job('Turning off recovery', async () => {
      update(await session().disableRecovery());
      el('fileStatus').textContent = 'Recovery off. Existing saves are still here.';
    });
  saved.onclick = (e) => {
    const button = e.target.closest('button');
    if (!button) return;
    const { recover, forget } = button.dataset;
    if (recover) {
      job('Restoring recovery', async (progress) => {
        if (recover !== active) await panel.beforeReplace();
        const state = await session().recover(recover, progress);
        update(state);
        restored(state.fallback ? 'Newest copy unavailable. Restored backup at ' : 'Restored ');
      });
    } else if (forget) {
      const label =
        button.closest('article').querySelector('strong').textContent +
        ' · ' +
        button.closest('article').querySelector('small').textContent;
      if (!confirm('Permanently delete the recovery saves for ' + label + '?')) return;
      job('Deleting recovery', async () => {
        await session().deleteRecovery(forget);
        el('fileStatus').textContent = 'Recovery saves deleted.';
      });
    }
  };
  update();
  const panel = {
    refresh,
    async beforeReplace() {
      if (!active) return;
      try {
        update(await session().writeRecovery());
      } catch (error) {
        if (
          !confirm(
            'Could not update the recovery save. ' +
              error.message +
              ' Continue replacing this world without saving its latest changes?',
          )
        )
          throw new DOMException('Cancelled', 'AbortError');
      }
    },
    reset: () => {
      version++;
      update();
      saved.replaceChildren();
    },
    event(state) {
      update(state);
      if (state.saved && el('files').open) refresh();
    },
  };
  return panel;
}
