import { installSimulationWorker } from './simulation-worker.mjs';
import { mountViewer } from './viewer.mjs';

// For the offline HTML build esbuild embeds this entry point in a single
// script. A hosted module instead loads itself from the same directory.
if (typeof document === 'undefined') installSimulationWorker(self);
else mountViewer(document.currentScript?.textContent);
