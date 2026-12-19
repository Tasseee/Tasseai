import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
function arg(name, fallback) { const i=args.indexOf(name); return i>=0 ? args[i+1] : fallback; }
const bundlePath = path.resolve(arg('--bundle', 'bundle.txt'));
const outputRoot = path.resolve(arg('--outdir', '.'));
const overwrite = args.includes('--overwrite');
const marker = /^=== FILE: (.+) ===$/;

function safeRelative(value) {
  const normalized = value.trim().replace(/\\/g, '/');
  if (!normalized || normalized.includes('\0') || normalized.startsWith('/') || /^[a-z]:/i.test(normalized) || normalized.startsWith('//')) throw new Error(`Ungültiger Dateipfad im Bundle: ${value}`);
  const parts=normalized.split('/');
  if(parts.some(p=>!p||p==='.'||p==='..'||/[<>:"|?*]/.test(p)||/[. ]$/.test(p)||/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i.test(p))) throw new Error(`Unsicherer Dateipfad im Bundle: ${value}`);
  return parts.join(path.sep);
}
async function inside(root,target) {
  const rel=path.relative(root,target);
  if(path.isAbsolute(rel)||rel==='..'||rel.startsWith(`..${path.sep}`)) throw new Error(`Ziel liegt außerhalb des Ausgabeordners: ${target}`);
}
async function main(){
  const source=await fs.readFile(bundlePath,'utf8');
  await fs.mkdir(outputRoot,{recursive:true});
  const root=await fs.realpath(outputRoot);
  const lines=source.split(/\r?\n/); let current=null; let buffer=[]; const written=[];
  const flush=async()=>{
    if(!current)return;
    const relative=safeRelative(current); const target=path.resolve(root,relative); await inside(root,target);
    let cursor=root;
    for(const segment of relative.split(path.sep).slice(0,-1)){
      cursor=path.join(cursor,segment);
      try{const st=await fs.lstat(cursor);if(st.isSymbolicLink()||!st.isDirectory())throw new Error(`Unsicherer Ausgabeordner: ${cursor}`);}catch(e){if(e.code!=='ENOENT')throw e;await fs.mkdir(cursor);}
      await inside(root,await fs.realpath(cursor));
    }
    try{const st=await fs.lstat(target);if(st.isSymbolicLink()||!st.isFile())throw new Error(`Ziel ist keine reguläre Datei: ${target}`);if(!overwrite)throw new Error(`Datei existiert bereits; nutze --overwrite nur nach Backup: ${relative}`);}catch(e){if(e.code!=='ENOENT')throw e;}
    const temp=`${target}.tasse-${process.pid}.tmp`;
    await fs.writeFile(temp,buffer.join('\n').replace(/^\n+|\n+$/g,'')+'\n',{flag:'wx'});
    await fs.rename(temp,target); written.push(relative); current=null;buffer=[];
  };
  for(const line of lines){const match=line.match(marker);if(match){await flush();current=match[1];}else if(current)buffer.push(line);}
  await flush();
  console.log(`Fertig. ${written.length} Datei(en) geschrieben nach ${root}.`);
  for(const file of written)console.log(`- ${file}`);
}
main().catch(error=>{console.error(`Bundle-Import abgebrochen: ${error.message}`);process.exitCode=1;});
