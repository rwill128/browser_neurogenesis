// Keep the error path independent of the application module graph. A stale
// import can prevent even the first line of the viewer from running.
const resident = new URLSearchParams(location.search).get('gpu') === 'resident';
(resident ? import('./gpuPreview.mjs') : import('./app.mjs')).catch((error) => {
  console.warn('Could not load Neurogenesis.', error);
  const status = document.getElementById('status');
  status.hidden = false;
  status.textContent = 'Could not load the simulator. Reload the page to fetch the current files. ' +
    'If this persists, use Shift + Reload or reopen the local launcher.';
});
