// node scripts/grip-film.mjs REPORT.html CLIP.mp4 ASSAY/normal.json [CLIP2.mp4 ASSAY2/normal.json ...]
// Pair a record-basin film (one tick/frame) with the same untreated trial.
import { readFile,writeFile } from 'node:fs/promises';
import { gripFilmData } from '../node-harness/gripFilmData.mjs';

const [out,...args]=process.argv.slice(2);
if(!out || !args.length || args.length%2)throw Error('Expected REPORT.html and pairs of CLIP.mp4 NORMAL.json');
const json=async path=>JSON.parse(await readFile(path,'utf8'));
const films=[];
for(let i=0;i<args.length;i+=2){
  const clip=args[i];
  if(!/\.mp4$/.test(clip))throw Error('Expected an MP4 from record-basin');
  const film=gripFilmData(await json(clip.slice(0,-4)+'.json'),await json(args[i+1]));
  film.mp4=(await readFile(clip)).toString('base64');
  films.push(film);
}
const page=await readFile(new URL('grip-film.html',import.meta.url),'utf8');
const payload=JSON.stringify(films).replaceAll('<','\\u003c');
await writeFile(out,page.replace('/* FILMS */',()=>payload),{flag:'wx'});
