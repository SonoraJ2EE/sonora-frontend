// One dependency-free command for the native-module frontend.
import {readdir,readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const src=fileURLToPath(new URL('../src/',import.meta.url));
const files=await readdir(src,{recursive:true});
for(const file of files.filter(name=>name.endsWith('.js') && !name.split(path.sep).includes('tests'))){
    const checked=spawnSync(process.execPath,['--check',path.join(src,file)],{encoding:'utf8'});
    if(checked.status!==0){process.stderr.write(checked.stderr);process.exit(1);}
    const text=await readFile(path.join(src,file),'utf8');
    for(const [,relative]of text.matchAll(/from\s+['"](\.[^'"]+)['"]/g))await readFile(path.resolve(src,path.dirname(file),relative));
}
const index=await readFile(path.join(src,'features/home/pages/index.html'),'utf8');
const layout=await readFile(path.join(src,'app/layouts/demo.html'),'utf8');const parts=[layout];
for(const [,name]of index.matchAll(/th:replace="~\{(features\/[^ ]+) :: view\}"/g)){const text=await readFile(path.join(src,`${name}.html`),'utf8');parts.push(text.slice(text.indexOf('<section th:fragment="view"'),text.lastIndexOf('</section>')+10));}
const ids=[...parts.join('\n').matchAll(/\bid="([^"]+)"/g)].map(match=>match[1]);const duplicates=ids.filter((id,index)=>ids.indexOf(id)!==index);
if(duplicates.length)throw new Error(`Duplicate shell IDs: ${duplicates.join(', ')}`);
const routes=[...parts.slice(1).join('\n').matchAll(/\bdata-view="([^"]+)"/g)].map(match=>match[1]);
if(new Set(routes).size!==routes.length)throw new Error('Duplicate shell routes.');
const admin=await readFile(path.join(src,'features/admin/pages/dashboard.html'),'utf8');
const adminParts=[admin];
for(const [,name]of admin.matchAll(/th:replace="~\{(features\/[^ ]+) :: view\}"/g))adminParts.push(await readFile(path.join(src,`${name}.html`),'utf8'));
const adminIds=[...adminParts.join('\n').matchAll(/\bid="([^"]+)"/g)].map(match=>match[1]);
if(new Set(adminIds).size!==adminIds.length)throw new Error('Duplicate admin shell IDs.');
console.log(`Syntax/imports valid; ${routes.length} routes composed with unique static IDs.`);
const tests=files.filter(name=>name.endsWith('.test.mjs')).map(name=>path.join(src,name));
const result=spawnSync(process.execPath,['--test',...tests],{stdio:'inherit'});process.exit(result.status??1);
