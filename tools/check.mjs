// One dependency-free command for the native-module frontend.
import {readdir,readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {renderPage} from './html.mjs';
const src=fileURLToPath(new URL('../src/',import.meta.url));
const files=await readdir(src,{recursive:true});
for(const file of files.filter(name=>name.endsWith('.js') && !name.split(path.sep).includes('tests'))){
    const checked=spawnSync(process.execPath,['--check',path.join(src,file)],{encoding:'utf8'});
    if(checked.status!==0){process.stderr.write(checked.stderr);process.exit(1);}
    const text=await readFile(path.join(src,file),'utf8');
    for(const [,relative]of text.matchAll(/from\s+['"](\.[^'"]+)['"]/g))await readFile(path.resolve(src,path.dirname(file),relative));
}
const listener = await renderPage('listener');
const admin = await renderPage('admin');
for (const [name, html] of [['listener', listener], ['admin', admin]]) {
    if (/th:|xmlns:th|<!--\s*include:/.test(html)) throw new Error(`Unresolved HTML in ${name}`);
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
    if (new Set(ids).size !== ids.length) throw new Error(`Duplicate IDs in ${name}`);
    const routes = [...html.matchAll(/\bdata-view="([^"]+)"/g)].map(match => match[1]);
    if (new Set(routes).size !== routes.length) throw new Error(`Duplicate routes in ${name}`);
    console.log(`${name}: ${routes.length} routes composed with unique static IDs.`);
}
console.log('Syntax and local imports valid.');
const tests=files.filter(name=>name.endsWith('.test.mjs')).map(name=>path.join(src,name));
const result=spawnSync(process.execPath,['--test',...tests],{stdio:'inherit'});process.exit(result.status??1);
