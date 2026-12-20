import playTrial from './trialPlayer.mjs';
import trialRoutes from './trialRoutes.mjs';
import outletPlot from './outletPlot.mjs';
import reachPlot from './reachPlot.mjs';

// Replays contain a small, self-contained renderer and the two measured
// timelines. No physics worker, original save, third-party assets or server.
// JSON values never become script source or literal markup.
const content = value => JSON.stringify(value).replaceAll('<','\\u003c');
export function trialPage(result,assets,style) {
  const title='Experiment · #'+result.id+' · tick '+result.start;
  const script=playTrial.toString().replace(/<\/script/gi,'<\\/script');
  const paths=result.supply?.samples ? trialRoutes.toString().replace(/<\/script/gi,'<\\/script') : 'null';
  const motion=result.outlet ? outletPlot.toString().replace(/<\/script/gi,'<\\/script') : 'null';
  const reach=result.arms?.[0]?.foodTarget ? reachPlot.toString().replace(/<\/script/gi,'<\\/script') : 'null';
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>${title}</title>
<style>
* {box-sizing:border-box}
body{background:#06111e;color:#e1efff;font:14px system-ui;margin:0;--ink:#e1efff;--mint:#6fe4ca;--mono:ui-monospace,monospace}
button,summary {cursor:pointer} button{border:0;font:inherit} button:disabled{cursor:default;opacity:.4}
${style}
#trialDialog {margin:3vh auto;border-radius:17px;border:1px solid #263d56;max-height:none}
</style>
<main id="trialDialog"><div id="trialStage">
<div class="trial-header"><div>NEUROGENESIS　 /　SEED ${result.seed}　 /　TICK ${result.start}</div>
<h2 id="trialTitle">Two futures for #${result.id}</h2></div>
<div id="player"></div>
</div></main>
<script type="application/json" id="data">${content([result,assets])}</script>
<script>
const [experiment,assets]=JSON.parse(document.getElementById('data').textContent);
(${script})(document.getElementById('player'),experiment,new AbortController().signal,assets,${paths},${motion},${reach});
</script></html>`;
}

export function saveTrial(result,assets) {
  // The offline builder embeds each stylesheet in its own style element.
  const sheet=Array.from(document.styleSheets).find(s=>s.href
    ? new URL(s.href).pathname.endsWith('/trial.css')
    : s.ownerNode?.textContent.includes('#trialDialog'));
  const style=Array.from(sheet?.cssRules??[],r=>r.cssText).join('\n');
  const url=URL.createObjectURL(new Blob([trialPage(result,assets,style)],{type:'text/html'}));
  const a=document.createElement('a');
  const cell=result.outlet ?? result.mouth;
  a.download='neurogenesis-'+result.seed+'-'+result.start+'-'+result.id+'-'+result.mode+
    (result.cue ? '-'+result.cue : '')+(cell ? '-cell-'+cell : '')+'.html';
  a.href=url;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
