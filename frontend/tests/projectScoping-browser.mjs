import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const browser = await chromium.launch({channel:'chrome',headless:true});
try {
const context = await browser.newContext();
const user={id:'u1',mail:'test@example.com',firstName:'Test',lastName:'User',platformRole:'ADMIN'};
await context.addInitScript(user=>{
 localStorage.setItem('accessToken','test');localStorage.setItem('refreshToken','test');localStorage.setItem('authUser',JSON.stringify(user));localStorage.setItem('lastProjectId',JSON.stringify('p1'));
},user);
const page=await context.newPage();
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const projects=['p1','p2'].map((id,i)=>({id,name:i?'Prueba1':'Demo',organizationId:'o1',organizationName:'Org'}));
let created=false,submitted=null,delay=0,oldRequested=false;
await page.route('**/api/v1/**',async route=>{
 const path=new URL(route.request().url()).pathname.replace('/api/v1','');
 const ok=data=>route.fulfill({json:{success:true,data,message:'OK'}});
 if(path==='/auth/refresh')return ok({user,accessToken:'test',refreshToken:'test'});
 if(path==='/projects')return ok(projects);
 if(path.endsWith('/access'))return ok({projectId:path.split('/')[2],canCreateRootVersions:true,versions:['v1','v2'].map(versionId=>({versionId,canEdit:true,canEditConnections:true}))});
 if(path==='/organizations')return ok([{id:'o1',name:'Org'}]);
 if(path.endsWith('/organizations/owned')||path.endsWith('/members'))return ok([]);
 if(path==='/projects/p1/versions'){oldRequested=true;if(delay)await new Promise(r=>setTimeout(r,delay));return ok([{id:'v1',name:'Demo version',nodes:[]}]);}
 if(path==='/projects/p2/versions')return ok(created?[{id:'v2',name:'Nuevo escenario',nodes:[]}]:[]);
 if(path==='/projects/p2/version'){submitted=route.request().postDataJSON();created=true;return ok({id:'v2',name:'Nuevo escenario'});}
 if(path.endsWith('/diagram'))return ok({versionId:path.split('/')[2],nodes:[],connections:[]});
 if(path.endsWith('/scenario-configuration'))return ok({token:'1',sourceToken:'1',configuration:null,nodes:[],draft:null,legacyDraft:null,errors:[]});
 if(path.endsWith('/configuration'))return route.fulfill({status:404,json:{success:false,message:'Economic configuration not found'}});
 if(path.endsWith('/draft'))return ok(null);
 if(path.endsWith('/evaluations')||path.endsWith('/evaluation-jobs'))return ok([]);
 throw new Error('Unexpected API '+path);
});
await page.goto((process.env.APP_URL || 'http://localhost:5173') + '/editor');
// The project is picked only in the top bar; the canvas carries the version.
const switcher=page.locator('header').getByRole('button',{name:/^Proyecto activo:/});
const pick=async name=>{await switcher.click();await page.getByRole('menuitemradio',{name,exact:true}).click();};
const version=page.getByLabel('Versión',{exact:true});
await page.getByRole('option',{name:'Demo version',exact:true}).waitFor({state:'attached'});
assert.equal(await page.locator('select').count(),1,'the only select on the editor is the version');
await pick('Prueba1');
await page.locator('header').getByRole('button',{name:'Proyecto activo: Prueba1, de Org'}).waitFor();
assert.equal(await version.locator('option[value="v1"]').count(),0);
assert.equal(await page.getByRole('button',{name:'Agregar nodo',exact:true}).count(),0,'no diagram, no «Agregar nodo»');
delay=500;oldRequested=false;
await pick('Demo');
for(let i=0;!oldRequested && i<100;i++)await new Promise(r=>setTimeout(r,20));
assert.ok(oldRequested);
await pick('Prueba1');
await page.waitForTimeout(700);
assert.equal(await switcher.getAttribute('aria-label'),'Proyecto activo: Prueba1, de Org');
assert.equal(await version.locator('option[value="v1"]').count(),0);
await page.locator('aside').getByRole('link',{name:'Escenarios',exact:true}).click();
await page.getByText('Este proyecto todavía no tiene versiones disponibles.',{exact:true}).waitFor();
assert.equal(await page.getByRole('button',{name:'Nuevo escenario',exact:true}).count(),0);
assert.equal(submitted,null);
await page.goto((process.env.APP_URL || 'http://localhost:5173') + '/projects/foreign/scenario-configurations');
await page.waitForURL('**/projects/p1/scenario-configurations');
assert.deepEqual(errors,[]);
console.log('PASS: project isolation, stale response, empty-project configuration without creation.');
} finally {await browser.close();}
