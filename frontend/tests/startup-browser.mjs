import assert from 'node:assert/strict';
import { projectAccess, scenarioSummary, startBrowserApp } from './browserHarness.mjs';
const { browser, APP } = await startBrowserApp();
try {
const context=await browser.newContext({viewport:{width:1440,height:900}});
const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.goto(APP + '/login');
await page.locator('input[type="password"]').waitFor();
assert.deepEqual(errors,[]);
const user={id:'u1',mail:'test@example.com',firstName:'Test',lastName:'User',platformRole:'ADMIN'};
await context.addInitScript(user=>{
localStorage.setItem('accessToken','test');localStorage.setItem('refreshToken','test');localStorage.setItem('authUser',JSON.stringify(user));
},user);
// The scenario screens name their version; Versionado, further down, is checked with none.
let p2Versions=[{id:'v2',name:'Version B',nodes:[]}];
await page.route('**/api/v1/**',route=>{
const path=new URL(route.request().url()).pathname.replace('/api/v1','');
const ok=data=>route.fulfill({json:{success:true,data,message:'OK'}});
if(path==='/auth/refresh')return ok({user,accessToken:'test',refreshToken:'test'});
if(path==='/projects')return ok(['p1','p2'].map(id=>({id,name:id,organizationId:'o1',organizationName:'Org'})));
if(path.endsWith('/access'))return ok(projectAccess(path.split('/')[2],['v1','v2']));
const scenario=scenarioSummary('s2','v2','Escenario base',{defaultScenario:true});
if(path==='/projects/p2/versions/v2/scenarios')return ok([scenario]);
if(path==='/projects/p2/scenarios/s2')return ok(scenario);
if(path==='/organizations')return ok([{id:'o1',name:'Org'}]);
if(path==='/projects/p2/versions')return ok(p2Versions);
if(path==='/projects/p1/versions')return ok([{id:'v1',name:'Version A',nodes:[]}]);
if(path==='/version/v1/diagram')return ok({versionId:'v1',nodes:[],connections:[]});
return ok([]);
});
await page.goto(APP + '/editor');
await page.locator('option[value="v1"]').waitFor({state:'attached'});
// The project is picked only in the top bar's switcher.
const switcher=page.locator('header').getByRole('button',{name:/^Proyecto activo:/});
await switcher.click();await page.getByRole('menuitemradio',{name:'p2',exact:true}).click();
await page.waitForTimeout(300);
assert.equal(await page.locator('option[value="v1"]').count(),0);
await page.locator('aside').getByRole('link',{name:'Escenarios',exact:true}).click();
await page.waitForURL('**/projects/p2/scenario-configurations');
await page.getByRole('heading',{level:1,name:'Configuración de escenarios',exact:true}).waitFor();
const sidebar=page.locator('aside');
const current=name=>sidebar.getByRole('link',{name,exact:typeof name==='string'}).getAttribute('aria-current');
await sidebar.getByRole('link',{name:'Simulaciones',exact:true}).click();
await page.waitForURL('**/projects/p2/simulations');
await page.getByLabel('Buscar versión').waitFor();
// A bookmark of the old version-level routes lands on the version's default scenario.
await page.goto(APP + '/projects/p2/versions/v2/economics/history');
await page.waitForURL('**/projects/p2/versions/v2/scenarios/s2/history');
await page.getByRole('heading',{level:1,name:'Escenario base',exact:true}).waitFor();
await page.getByText('Versión: Version B · escenario por defecto',{exact:true}).waitFor();
assert.equal(await page.title(),'Simulaciones · p2 · EnerScope');
assert.equal(await current('Simulaciones'),'page');
assert.equal(await current(/^Versionado/),null);
assert.equal(await page.locator('h1').count(),1,'the evaluations screen has one h1');
// Wide, the way back is the level in the top bar and the page's «volver» is hidden; narrow, the other way round.
// With the version's name, from the access the screen already asked for (the mock names a version by its id).
const level=page.getByRole('banner').getByRole('link',{name:'Escenarios de la versión: v2',exact:true});
const back=page.getByRole('link',{name:'← Escenarios de la versión',exact:true});
assert.equal(await back.count(),0);
await level.click();
await page.waitForURL('**/projects/p2/versions/v2/simulations');
await page.goBack();await page.waitForURL('**/scenarios/s2/history');
await page.setViewportSize({width:640,height:900});
await back.waitFor();
assert.equal(await level.count(),0);
await back.click();
await page.waitForURL('**/projects/p2/versions/v2/simulations');
await page.setViewportSize({width:1440,height:900});
await page.goto(APP + '/projects/p2/versions/v2/scenarios/s2/unknown');
await page.waitForURL('**/scenarios/s2/history');
await switcher.click();await page.getByRole('menuitemradio',{name:'p1',exact:true}).click();
await page.waitForURL('**/projects/p1/simulations');
await page.goto(APP + '/projects/p1/versions');
await page.getByRole('button',{name:'Nueva versión',exact:true}).first().waitFor();
assert.equal(await current(/^Versionado/),'page');
assert.equal(await current('Simulaciones'),null);
p2Versions=[];
await switcher.click();await page.getByRole('menuitemradio',{name:'p2',exact:true}).click();
await page.waitForURL('**/projects/p2/versions');
// The URL changes one frame before the other project's list is drawn: wait for it, not for a button both screens have.
await page.getByText('Este proyecto todavía no tiene versiones.').waitFor();
assert.equal(await page.getByText('Version A',{exact:true}).count(),0);
user.platformRole='USER';
await page.goto(APP + '/admin/users');await page.waitForURL('**/app');
await page.goto(APP + '/admin/organizations');await page.waitForURL('**/app');
await page.goto(APP + '/organizations/o1');await page.waitForURL('**/app');
assert.deepEqual(errors,[]);
console.log('PASS: login bootstrap, authenticated sidebar, editor project switch, configuration and simulation navigation, old routes, project switch, admin routes refused to a regular user.');
}finally{await browser.close();}
