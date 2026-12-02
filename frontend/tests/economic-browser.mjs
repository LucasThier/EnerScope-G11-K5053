// Acceptance of separate scenario configuration and execution using isolated HTTP fixtures.
import assert from 'node:assert/strict';
import { projectAccess, scenarioSummary, startBrowserApp } from './browserHarness.mjs';
import {readFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
const code=ts.transpileModule(await readFile(new URL('../src/utils/economicDraft.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {emptyDraft,toConfiguration}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const initial=toConfiguration({...emptyDraft(),startYear:'2030',years:'5',wacc:'10',entityName:'Operator',taxRate:'30'});
await mkdir(new URL('../node_modules/.cache/scenario-ui/',import.meta.url),{recursive:true});
const screenshot=name=>page.screenshot({path:fileURLToPath(new URL('../node_modules/.cache/scenario-ui/'+name+'.png',import.meta.url)),fullPage:true});
const { browser, APP } = await startBrowserApp();
const context=await browser.newContext({viewport:{width:1440,height:1000}});
const page=await context.newPage(), failures=[];
page.on('pageerror',e=>failures.push(e.message));
let nativeDialogs=0;page.on('dialog',d=>{if(d.type()==='confirm')nativeDialogs++;d.accept();});
const user={id:'u1',mail:'test@example.com',firstName:'Test',lastName:'Admin',platformRole:'ADMIN'};
await context.addInitScript(user=>{localStorage.setItem('accessToken','test');localStorage.setItem('refreshToken','test');localStorage.setItem('authUser',JSON.stringify(user));},user);
const project={id:'p1',name:'Project',organizationName:'Org',organizationId:'o1',memberCount:1,lastModified:'2030-01-01T00:00:00Z'};
const version={id:'v1',name:'Version A',lastModified:project.lastModified,nodes:[{id:'n1',name:'Well',type:'WELL'}]};
const node={id:'n1',identity:'identity',name:'Well',type:'WELL',fields:[{name:'name',type:'text'},{name:'maxCollectionCapacity',type:'number'},{name:'declineCurve',type:'distribution'}],values:{name:'Well',maxCollectionCapacity:100,declineCurve:{type:'NORMAL',a:4,b:2}}};
let state={token:'1',sourceToken:'1',configuration:structuredClone(initial),nodes:[structuredClone(node)],draft:null,legacyDraft:null,errors:[]};
let copyState=null,copyName='',readOnly=false;
const publishedWrites=[];
let latestEvaluatedAt=null,saveDelay=0,saves=0,simulations=0,rejectSave=false,lastSave,lastExecution,discardToken;
const summary=()=>scenarioSummary('s1','v1','Escenario base',{defaultScenario:true,configured:!!state.configuration,draftPending:!!state.draft,ready:true,latestEvaluatedAt});
function bump(){state.token=String(Number(state.token)+1);state.sourceToken=state.token;}
await page.route('**/api/v1/**',async route=>{
 const p=new URL(route.request().url()).pathname.replace('/api/v1',''),method=route.request().method();
 const ok=data=>route.fulfill({json:{success:true,data}});
 if(p==='/auth/refresh')return ok({user,accessToken:'test',refreshToken:'test'});
 if(p==='/projects')return ok([project]);
 if(p==='/organizations'||p.endsWith('/owned'))return ok([]);
 if(p==='/projects/p1')return ok(project);
 if(p.endsWith('/members'))return ok([]);
 if(p==='/projects/p1/access')return ok(projectAccess('p1',['v1'],{canEdit:!readOnly}));
 if(p==='/projects/p1/versions')return ok([version]);
 if(p==='/projects/p1/versions/v1/scenarios'){
  if(method==='POST'){copyName=route.request().postDataJSON().name;copyState={...structuredClone(state),configuration:null,draft:null,errors:[],token:'copy',sourceToken:'copy'};return ok(scenarioSummary('s2','v1',copyName,{configured:false,status:'NEVER_SIMULATED'}));}
  return ok([summary()]);
 }
 if(p==='/projects/p1/scenarios/s1')return ok(summary());
 if(p==='/projects/p1/scenarios/s2')return ok(scenarioSummary('s2','v1',copyName));
 if(p==='/projects/p1/scenarios/s2/configuration'){
  if(method==='PUT'){lastSave=route.request().postDataJSON();copyState.configuration=lastSave.configuration;copyState.draft=lastSave.configuration?null:lastSave;}
  return ok(copyState);
 }
 if(p==='/projects/p1/scenarios/s1/configuration/draft'&&method==='DELETE'){discardToken=route.request().headers()['if-match'];state.draft=null;state.errors=[];state.missing=[];bump();return ok(state);}
 if(p==='/projects/p1/scenarios/s1/configuration'){
  if(method==='GET')return ok(state);
  saves++;if(saveDelay)await new Promise(r=>setTimeout(r,saveDelay));lastSave=route.request().postDataJSON();publishedWrites.push(lastSave);
  if(rejectSave)return route.fulfill({status:500,json:{success:false,message:'Save failed'}});
  if(lastSave.token!==state.token)return route.fulfill({status:409,json:{success:false,message:'Concurrent change'}});
  // Like the backend (2026-11-29): an incomplete save is a 200 draft that lists every missing item in `missing`.
  if(!lastSave.configuration){state.draft=lastSave;state.token=String(Number(state.token)+1);state.errors=['Ingresá un año de inversión entre 1900 y 9000.'];
   state.missing=[{section:'General',path:'startYear',message:'Ingresá un año de inversión entre 1900 y 9000.',severity:'ERROR'}];}
  else {state.configuration=lastSave.configuration;state.draft=null;state.errors=[];state.missing=[];bump();}
  return ok(state);
 }
 if(p==='/projects/p1/scenarios/s1/simulations'){
  if(method==='POST'){simulations++;lastExecution=route.request().postDataJSON();await new Promise(r=>setTimeout(r,200));return ok({id:'j1',status:'QUEUED',rounds:lastExecution.rounds,completedRounds:0,seed:lastExecution.seed||'42',createdAt:project.lastModified});}
  return ok([]);
 }
 if(p==='/projects/p1/scenarios/s1/evaluations')return ok([]);
 // The aggregated list the Simulaciones index reads.
 if(p==='/projects/p1/comparisons/scenarios')return ok([{projectId:'p1',projectName:'Project',versionId:'v1',versionName:'Version A',scenarioId:'s1',
  scenarioName:'Escenario base',defaultScenario:true,status:'NEVER_SIMULATED',latestEvaluationId:null,latestEvaluatedAt:null,mode:null,rounds:null,
  ready:true,readinessErrors:[],canSimulate:true,job:null,configured:!!state.configuration,draftPending:!!state.draft}]);
 return ok(null);
});
const base=APP+'/projects/p1/versions/v1/scenarios/s1/configuration';
const wacc=()=>page.getByLabel('WACC anual (%)',{exact:true});
const year=()=>page.getByLabel('Año de inversión',{exact:true});
const save=()=>page.getByRole('button',{name:'Guardar',exact:true});
const discard=()=>page.getByRole('group',{name:'Acciones del formulario'}).getByRole('button',{name:'Descartar cambios',exact:true});
const discardQuestion=()=>page.getByRole('dialog',{name:'Hay cambios sin guardar'});
const focusedText=()=>page.evaluate(()=>document.activeElement.textContent.trim());
const waccIs=value=>page.waitForFunction(v=>[...document.querySelectorAll('input')].some(i=>i.value===v),value);
const focusWindow=()=>page.evaluate(()=>window.dispatchEvent(new Event('focus')));
/** Sidebar → the index (a card per version) → «Ver detalle de la versión»: the table where a scenario is simulated. */
const openSimulations=async()=>{
 await page.locator('aside').getByRole('link',{name:'Simulaciones',exact:true}).click();
 await page.waitForURL('**/projects/p1/simulations');
 await page.getByText('Sin simulaciones').waitFor();
 await page.getByRole('button',{name:'Simular Escenario base',exact:true}).waitFor();
 // The row is the link to the scenario's history; its two actions are not part of it.
 assert.equal(await page.getByRole('link',{name:'Ver resultados de Escenario base',exact:true}).getAttribute('href'),'/projects/p1/versions/v1/scenarios/s1/results');
 assert.equal(await page.getByRole('link',{name:/^Escenario base/}).getAttribute('href'),'/projects/p1/versions/v1/scenarios/s1/history');
 await page.getByRole('link',{name:'Ver detalle de la versión Version A',exact:true}).click();
 await page.waitForURL('**/versions/v1/simulations');
};
const simulateButton=()=>page.getByRole('row',{name:/Escenario base/}).getByRole('button',{name:'Simular',exact:true});
try {
 await page.goto(base);
 await page.getByRole('heading',{level:1,name:'Configuración de escenario',exact:true}).waitFor();
 await year().waitFor();
 // Header: title alone, no subtitle, three boxes (Versión, Configuración de cadena de valor, Historial y resultados) and no horizontal scroll.
 assert.equal(await page.getByText('Acá se configura la parte económica',{exact:false}).count(),0);
 await page.getByText('Versión: Version A',{exact:true}).waitFor();
 await page.getByText('Escenario: Escenario base',{exact:true}).waitFor();
 const box=name=>page.locator('section').filter({has:page.getByRole('heading',{level:2,name,exact:true})});
 await box('Versión').getByRole('heading',{level:2}).waitFor();
 assert.equal(await box('Versión').locator('> div').evaluate(el=>{const c=getComputedStyle(el);return c.borderTopWidth==='2px'&&c.borderTopColor!==c.borderLeftColor;}),true,'the box has a brand accent on top');
 await box('Versión').getByText('Nodos:',{exact:false}).waitFor();
 assert.equal(await page.getByText('(base física)',{exact:false}).count(),0);
 assert.equal(await box('Versión').getByRole('link',{name:'Versionado',exact:true}).getAttribute('href'),'/projects/p1/versions');
 assert.equal(await box('Configuración de cadena de valor').getByRole('link',{name:'Editar operación en la versión',exact:true}).getAttribute('href'),'/editor?versionId=v1');
 assert.equal(await page.getByRole('heading',{level:2,name:'Operación',exact:true}).count(),0);
 // The value-chain box lists the nodes of the version by group (name and number, the colour never goes alone); the four
 // groups always show, a group with none in a muted tone, and the sum is the «Nodos:» of the version box.
 assert.equal(await page.getByText('pertenecen a la versión, no al escenario',{exact:false}).count(),0,'the explanatory paragraph is gone');
 const chainList=page.getByRole('list',{name:'Configuración de cadena de valor',exact:true});
 const chainRows=await chainList.getByRole('listitem').evaluateAll(li=>li.map(x=>x.innerText.replace(/\s+/g,' ').trim()));
 assert.deepEqual(chainRows,['Extracción y tratamiento 1','Transporte 0','Licuefacción y exportación 0','Consumo 0']);
 assert.equal(chainRows.reduce((n,r)=>n+Number(r.split(' ').pop()),0),Number((await box('Versión').locator('p').filter({hasText:'Nodos:'}).innerText()).replace(/\D/g,'')),'the groups add up to «Nodos:»');
 assert.equal(await chainList.getByRole('listitem').nth(1).evaluate(el=>getComputedStyle(el).color)!==await chainList.getByRole('listitem').nth(0).evaluate(el=>getComputedStyle(el).color),true,'an empty group is muted');
 assert.equal(await chainList.getByRole('listitem').first().locator('[aria-hidden=true]').first().evaluate(el=>getComputedStyle(el).backgroundColor!=='rgba(0, 0, 0, 0)'),true,'the group marker is painted');
 await box('Historial y resultados').getByText('Sin cambios pendientes',{exact:true}).waitFor();
 await box('Historial y resultados').getByText('Última simulación:',{exact:false}).waitFor();
 // The state of the changes is a chip with an icon (and the only status region); the simulation row keeps label and value.
 assert.equal(await box('Historial y resultados').getByRole('status').evaluate(el=>!!el.querySelector('svg[aria-hidden=true]')&&el.innerText.trim()),'Sin cambios pendientes');
 assert.match(await box('Historial y resultados').getByText('Última simulación:',{exact:false}).locator('xpath=..').innerText(),/Al día|Sin simular|Desactualizado/);
 assert.match(await box('Historial y resultados').getByRole('link',{name:'Ver detalle de Historial y resultados',exact:true}).getAttribute('href'),/\/scenarios\/s1\/history$/);
 await page.getByRole('heading',{level:2,name:'Configuración económica',exact:true}).waitFor();
 // Keyboard focus visits box 1, box 2 and box 3 in that order.
 const focused=()=>page.evaluate(()=>document.activeElement.textContent.trim());
 // The header buttons sit on the right of the title, on its row, and come first in the focus order.
 const titleBox=await page.getByRole('heading',{level:1,name:'Configuración de escenario',exact:true}).boundingBox(),saveBox=await save().boundingBox();
 assert.ok(saveBox.x>titleBox.x+titleBox.width&&saveBox.y<titleBox.y+titleBox.height&&saveBox.y+saveBox.height>titleBox.y,'Guardar is on the title row, to its right');
 assert.equal(await page.getByRole('button',{name:'Descartar cambios',exact:true}).count(),1);
 // Clean form: «Guardar» and «Descartar cambios» are both disabled, so the focus goes from the title to the first box.
 assert.equal(await save().isDisabled(),true);assert.equal(await discard().isDisabled(),true);
 await page.locator('h1').evaluate(el=>{el.tabIndex=-1;el.focus();});
 // Title, then its «Más información» button (named by aria-label, so it has no text), then what comes next.
 const infoFocused=()=>page.evaluate(()=>document.activeElement.getAttribute('aria-label'));
 await page.keyboard.press('Tab');assert.equal(await infoFocused(),'Más información');
 await page.keyboard.press('Tab');assert.equal(await focused(),'Versionado');
 await box('Versión').getByRole('link',{name:'Versionado',exact:true}).focus();
 await page.keyboard.press('Tab');assert.equal(await focused(),'Editar operación en la versión');
 await page.keyboard.press('Tab');assert.equal(await focused(),'Ver detalle');
 // The form is the fourth, main box: one Card as wide as the three above, with their accent; what it holds is flat.
 const mainBox=page.getByRole('heading',{level:2,name:'Configuración económica',exact:true}).locator('xpath=ancestor::div[contains(@class,"rounded-card")][1]');
 const mainLook=await mainBox.evaluate(el=>{const c=getComputedStyle(el),r=el.getBoundingClientRect(),sections=[...document.querySelectorAll('section[aria-labelledby]')].map(x=>x.getBoundingClientRect());return{top:c.borderTopWidth,shadow:c.boxShadow!=='none',left:Math.round(r.left),right:Math.round(r.right),boxesLeft:Math.round(Math.min(...sections.map(x=>x.left))),boxesRight:Math.round(Math.max(...sections.map(x=>x.right)))};});
 assert.equal(mainLook.top,'2px');assert.equal(mainLook.shadow,true);
 assert.equal(mainLook.left,mainLook.boxesLeft);assert.equal(mainLook.right,mainLook.boxesRight);
 assert.equal(await page.getByRole('heading',{level:2,name:'Resumen de la configuración',exact:true}).locator('xpath=..').evaluate(el=>getComputedStyle(el).boxShadow),'none','inner panels have no shadow');
 assert.equal(await page.getByRole('status').count(),1,'one status region');
 // «Descartar cambios» is the system's secondary button: bordered, as tall and as round as «Guardar», also disabled.
 const looks=el=>{const c=getComputedStyle(el),r=el.getBoundingClientRect();return{h:Math.round(r.height),radius:c.borderTopLeftRadius,border:c.borderTopWidth,font:c.fontSize,disabled:el.disabled};};
 const saveLook=await save().evaluate(looks),discardLook=await discard().evaluate(looks);
 assert.equal(discardLook.h,saveLook.h);assert.equal(discardLook.radius,saveLook.radius);assert.equal(discardLook.font,saveLook.font);
 assert.equal(discardLook.border,'1px','Descartar has a visible border');assert.equal(discardLook.disabled,true);
 // The summary: one row per section (not an underlined link): name on the left, state chip with an icon, same accessible name.
 const summaryRow=page.getByRole('button',{name:'General: Completo',exact:true});
 const rowLook=await summaryRow.evaluate(el=>({line:getComputedStyle(el).textDecorationLine,h:Math.round(el.getBoundingClientRect().height),icon:!!el.querySelector('svg[aria-hidden=true]'),text:el.innerText.replace(/\s+/g,' ').trim()}));
 assert.equal(rowLook.line,'none');assert.equal(rowLook.h>=44,true);assert.equal(rowLook.icon,true);assert.equal(rowLook.text,'General Completo');
 assert.equal(await page.getByRole('button',{name:/^(General|Inversión|Ingresos|Costos|Impuestos): /}).count(),5);
 await page.getByRole('button',{name:'Impuestos: Completo',exact:true}).focus();await page.keyboard.press('Enter');
 await page.getByRole('heading',{level:2,name:'Impuestos',exact:true}).waitFor();
 await page.getByRole('button',{name:'General: Completo',exact:true}).click();
 await page.getByRole('heading',{level:2,name:'General',exact:true}).waitFor();
 // Dense fields: every field of the form is 44px tall (input, select and number alike, equal in a row), and the «General»
 // panel ends where its content does instead of stretching to the height of the summary.
 const generalLook=await page.evaluate(()=>{const panel=[...document.querySelectorAll('h2')].find(x=>x.textContent==='General').closest('div.rounded-card');
  const rows=new Map();for(const el of panel.querySelectorAll('input,select')){const r=el.getBoundingClientRect();const key=Math.round(r.top);rows.set(key,[...(rows.get(key)||[]),Math.round(r.height)]);}
  return{panelH:Math.round(panel.getBoundingClientRect().height),rows:[...rows.values()],tags:[...panel.querySelectorAll('input,select')].map(x=>x.tagName)};});
 assert.equal(generalLook.tags.includes('SELECT'),true);
 for(const row of generalLook.rows){assert.equal(row.every(h=>h===44),true,'fields are 44px: '+row);}
 assert.equal(generalLook.panelH<400,true,'the General panel is compact: '+generalLook.panelH);
 // The «Configuración» chip of the third box takes its tone from the summary's own section states: danger while a required
 // section is empty, warn when only optional ones are, brand with a tick when everything is complete.
 const configChip=()=>box('Historial y resultados').getByText(/^(Completa|Incompleta)$/);
 const chipLook=async()=>({text:await configChip().innerText(),cls:await configChip().getAttribute('class'),icon:await configChip().evaluate(el=>!!el.querySelector('svg[aria-hidden=true]'))});
 let chip=await chipLook();assert.equal(chip.text,'Incompleta');assert.match(chip.cls,/bg-danger-50/);assert.equal(chip.icon,true);
 await page.getByRole('button',{name:'Ingresos',exact:true}).click();
 await page.getByRole('button',{name:'Agregar ingreso',exact:true}).click();
 await page.getByLabel('Concepto',{exact:true}).fill('Venta');await page.getByLabel(/^Monto anual/).fill('10');
 chip=await chipLook();assert.equal(chip.text,'Completa');assert.match(chip.cls,/bg-warn-100/,'only optional sections are empty: warn');
 await page.getByRole('button',{name:'Inversión',exact:true}).click();
 await page.getByRole('button',{name:'Agregar activo',exact:true}).click();
 await page.getByLabel('Concepto',{exact:true}).fill('Planta');await page.getByLabel(/^Importe/).fill('500');await page.getByLabel('Vida útil (meses)',{exact:true}).fill('120');
 await page.getByRole('button',{name:'Costos',exact:true}).click();
 await page.getByRole('button',{name:'Agregar costo',exact:true}).click();
 await page.getByLabel('Concepto',{exact:true}).fill('Gasto');await page.getByLabel(/^Monto anual/).fill('5');
 chip=await chipLook();assert.equal(chip.text,'Completa');assert.match(chip.cls,/bg-brand-100/);assert.equal(chip.icon,true);
 await page.goto(base);await year().waitFor();
 // «Última simulación»: without a simulation it shows the status alone; with one, its date through the shared formatter.
 const lastRow=()=>box('Historial y resultados').getByText('Última simulación:',{exact:false}).locator('xpath=..').innerText();
 assert.doesNotMatch(await lastRow(),/ · |Invalid Date/);
 latestEvaluatedAt='2030-03-04T12:00:00Z';await page.goto(base);await year().waitFor();
 assert.match((await lastRow()).replace(/\s+/g,' '),/Última simulación: Al día · 04\/03\/2030/);
 latestEvaluatedAt='not-a-date';await page.goto(base);await year().waitFor();
 assert.doesNotMatch(await lastRow(),/Invalid Date| · /);
 latestEvaluatedAt=null;await page.goto(base);await year().waitFor();
 for(const width of [1280,1024,768,640,375,320]){
  await page.setViewportSize({width,height:900});await page.waitForTimeout(250);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),true,'no horizontal scroll at '+width);
 }
 // The columns fill the whole box in proportion (tabs 9rem, form 5fr, summary 3fr with 18rem at least): the summary's right
 // edge is the box's right inner edge, the same margin as on the left. «General» keeps two columns while each field has
 // 13rem of the panel and one when it does not, and its fields never stretch past a comfortable width.
 const layout=()=>page.evaluate(()=>{const nav=document.querySelector('nav[aria-label="Secciones de configuración"]'),grid=nav.parentElement;
  const panel=[...grid.children].find(c=>c.querySelector('fieldset')),summary=[...grid.children].find(c=>c.textContent.startsWith('Resumen de la configuración'));
  const w=e=>Math.round(e.getBoundingClientRect().width),lefts=[...panel.querySelectorAll('input,select')].map(x=>Math.round(x.getBoundingClientRect().left));
  const card=grid.parentElement,cs=getComputedStyle(card),innerLeft=Math.round(grid.getBoundingClientRect().left-card.getBoundingClientRect().left),innerRight=Math.round(card.getBoundingClientRect().right-summary.getBoundingClientRect().right);
  return{grid:w(grid),panel:w(panel),summary:w(summary),columns:new Set(lefts).size,overflow:panel.scrollWidth>panel.clientWidth+1,innerLeft,innerRight,maxField:Math.max(...[...panel.querySelectorAll('input,select')].map(w))};});
 // Each width loads the page afresh: a page that went through 320px keeps its narrow-screen menu state.
 const fresh=async width=>{await page.setViewportSize({width,height:900});await page.goto(base);await year().waitFor();};
 await fresh(1280);
 let lay=await layout();
 assert.equal(lay.panel<534,true,'the form panel is narrower than before at 1280: '+lay.panel);
 assert.equal(lay.summary>240&&lay.summary>=288,true,'the summary is wider than before and 18rem at least: '+lay.summary);
 assert.equal(lay.columns,2,'«General» keeps two columns at 1280');
 assert.equal(Math.abs(lay.innerRight-lay.innerLeft)<=1,true,'1280: no gap to the right of the summary: '+lay.innerLeft+' / '+lay.innerRight);
 for(const tab of ['Inversión','Ingresos','Costos','Impuestos']){await page.getByRole('button',{name:tab,exact:true}).click();assert.equal((await layout()).overflow,false,tab+' does not overflow');}
 await page.getByRole('button',{name:'General',exact:true}).click();
 for(const width of [1536,1920]){
  await fresh(width);lay=await layout();
  assert.equal(Math.abs(lay.innerRight-lay.innerLeft)<=1,true,width+': the summary reaches the box edge: '+lay.innerLeft+' / '+lay.innerRight);
  assert.equal(lay.summary>=288,true,width+': the summary keeps 18rem');
  assert.equal(lay.panel/lay.summary>1.3&&lay.panel/lay.summary<2.2,true,width+': a reasonable proportion: '+lay.panel+' / '+lay.summary);
  assert.equal(lay.maxField<=400,true,width+': the fields do not stretch: '+lay.maxField);
 }
 await fresh(375);
 lay=await layout();assert.equal(lay.columns,1,'«General» is one column when the panel is narrow');assert.equal(lay.overflow,false);
 await page.setViewportSize({width:1440,height:1000});
 assert.equal(await page.getByRole('button',{name:'Guardar y simular',exact:true}).count(),0);
 assert.equal(await page.getByLabel('Rondas (1–100)',{exact:true}).count(),0);
 assert.equal(await page.locator('aside').getByRole('link',{name:'Escenarios',exact:true}).getAttribute('aria-current'),'page');
 // Node values belong to the version: the scenario only links to them.
 assert.equal(await page.getByRole('link',{name:'Editar operación en la versión',exact:true}).getAttribute('href'),'/editor?versionId=v1');
 assert.equal(await page.getByLabel('Capacidad máxima de recolección',{exact:true}).count(),0);
 await screenshot('configuration');
 await wacc().fill('12');
 assert.equal(await save().isDisabled(),false);assert.equal(await discard().isDisabled(),false);
 // With changes the header buttons come first in the focus order, before the boxes.
 await page.locator('h1').evaluate(el=>{el.tabIndex=-1;el.focus();});
 await page.keyboard.press('Tab');assert.equal(await infoFocused(),'Más información');
 await page.keyboard.press('Tab');assert.equal(await focused(),'Descartar cambios');
 await page.keyboard.press('Tab');assert.equal(await focused(),'Guardar');
 await page.keyboard.press('Tab');assert.equal(await focused(),'Versionado');
 // A failed save keeps the values, the changes stay pending and «Guardar» is enabled again.
 rejectSave=true;await save().click();
 await page.getByText('Save failed',{exact:false}).waitFor();
 assert.equal(await wacc().inputValue(),'12');assert.equal(await save().isDisabled(),false);assert.equal(await discard().isDisabled(),false);
 rejectSave=false;
 // Two quick clicks send one request; the button is disabled while it saves.
 saveDelay=400;const savesBeforeDouble=saves;
 await save().click();await save().click({force:true}).catch(()=>{});
 assert.equal(await save().isDisabled(),true);
 await page.getByText('Configuración económica guardada.',{exact:false}).waitFor();saveDelay=0;
 assert.equal(saves-savesBeforeDouble,1,'one save request');
 // Nothing pending: both disabled again, the status says so and the focus is on the section title, not on <body>.
 assert.equal(await save().isDisabled(),true);assert.equal(await discard().isDisabled(),true);
 await page.getByText('Sin cambios pendientes',{exact:true}).waitFor();
 await page.waitForFunction(()=>document.activeElement?.tagName==='H2'&&document.activeElement.textContent==='Configuración económica');
 await page.getByText('Configuración económica guardada.',{exact:false}).waitFor();
 assert.equal(lastSave.configuration.wacc,0.12);assert.equal(simulations,0);
 assert.deepEqual(lastSave.operations.n1,node.values,'the node values travel back untouched');
 // Another screen changes the scenario: a clean form takes the new values, a dirty one keeps what was typed.
 state.configuration={...state.configuration,wacc:0.2};bump();await focusWindow();await waccIs('20');
 await wacc().fill('44');state.configuration={...state.configuration,wacc:0.3};bump();await focusWindow();
 await page.getByText('El escenario cambió desde otra pantalla.',{exact:false}).waitFor();
 assert.equal(await wacc().inputValue(),'44');
 assert.equal(await save().isDisabled(),true);
 const tokenBeforeDiscard=state.token;
 await page.getByRole('button',{name:'Descartar y recargar',exact:true}).click();
 await discardQuestion().getByRole('button',{name:'Descartar cambios',exact:true}).click();
 await waccIs('30');assert.equal(discardToken,tokenBeforeDiscard);
 await year().fill('');await save().click();
 // Missing items are a yellow notice, not a red error; the field is marked.
 await page.getByText('Guardado como borrador. Falta completar: General (1).',{exact:true}).waitFor();
 assert.equal(await page.locator('.border-danger-200').count(),0,'no red alert for missing items');
 assert.equal(await year().getAttribute('aria-invalid'),'true');
 // The marked field keeps its height, its error border and its message.
 assert.equal(await year().evaluate(el=>Math.round(el.getBoundingClientRect().height)),44);
 await page.getByText('Ingresá un año de inversión',{exact:false}).first().waitFor();
 await page.reload();await year().waitFor();
 assert.equal(await year().inputValue(),'');
 await openSimulations();
 assert.equal(await simulateButton().isDisabled(),true,'a pending draft blocks the simulation');
 await page.getByText('Tiene un borrador pendiente: completalo o descartalo antes de simular.',{exact:true}).waitFor();
 await page.goto(base);
 // A single action bar (above the form): one «Guardar» and one «Descartar cambios».
 await year().waitFor();
 assert.equal(await page.getByRole('button',{name:'Guardar',exact:true}).count(),1);
 assert.equal(await page.getByRole('button',{name:'Descartar cambios',exact:true}).count(),1);
 assert.equal(await page.getByText('Régimen hipotético',{exact:false}).count(),0,'the assumptions footer is no longer shown');
 // «Descartar cambios» asks with the app's dialog (no native confirm): Escape and «Seguir editando» leave everything as it was
 // and return the focus to the button; confirming discards and moves the focus to the section title.
 await discard().click();
 await discardQuestion().getByText('Los cambios de la configuración del escenario todavía no se guardaron. Si seguís, se pierden.',{exact:true}).waitFor();
 await page.keyboard.press('Escape');await discardQuestion().waitFor({state:'hidden'});
 assert.equal(await focusedText(),'Descartar cambios');assert.equal(await discard().isDisabled(),false);
 await discard().click();await discardQuestion().getByRole('button',{name:'Seguir editando',exact:true}).click();
 await discardQuestion().waitFor({state:'hidden'});assert.equal(await focusedText(),'Descartar cambios');
 await discard().click();await discardQuestion().getByRole('button',{name:'Descartar cambios',exact:true}).click();
 await waccIs('30');await page.waitForFunction(()=>document.activeElement?.tagName==='H2'&&document.activeElement.textContent==='Configuración económica');
 await page.waitForFunction(()=>[...document.querySelectorAll('input')].some(i=>i.value==='2030'));
 await year().fill('2031');
 rejectSave=true;await save().click();
 await page.getByText('Save failed',{exact:false}).waitFor();
 assert.equal(await year().inputValue(),'2031');
 rejectSave=false;
 // Closing the session with unsaved changes asks first; «Descartar cambios» closes it without saving.
 const logOut=async()=>{await page.getByRole('button',{name:/Menú de usuario$/}).click();await page.getByRole('menuitem',{name:'Cerrar sesión',exact:true}).click();};
 const question=page.getByRole('dialog',{name:'Hay cambios sin guardar'});
 const savesBeforeLogout=saves;
 await logOut();
 await question.getByText('Los cambios de la configuración del escenario todavía no se guardaron. Si seguís, se pierden.',{exact:true}).waitFor();
 await question.getByRole('button',{name:'Seguir editando',exact:true}).click();
 assert.equal(await year().inputValue(),'2031');assert.equal(page.url(),base);
 await logOut();
 await question.getByRole('button',{name:'Descartar cambios',exact:true}).click();
 await page.waitForURL('**/login');
 await page.getByRole('heading',{name:'Iniciar sesión',exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Salir sin guardar',exact:true}).count(),0);
 assert.equal(saves,savesBeforeLogout);
 // The init script restores the session on the next load.
 await page.goto(base);await year().waitFor();await year().fill('2031');
 await page.locator('aside').getByRole('link',{name:'Simulaciones',exact:true}).click();
 await page.getByRole('button',{name:'Seguir editando',exact:true}).click();
 assert.equal(await year().inputValue(),'2031');
 await discard().click();await discardQuestion().getByRole('button',{name:'Descartar cambios',exact:true}).click();
 await page.getByText('Sin cambios pendientes',{exact:true}).waitFor();
 await openSimulations();
 await simulateButton().click();
 await page.getByRole('dialog').waitFor();
 assert.equal(await page.locator('aside').getByRole('link',{name:'Simulaciones',exact:true}).getAttribute('aria-current'),'page');
 await screenshot('simulation-dialog');
 assert.equal(await page.getByLabel('Rondas (1–100)',{exact:true}).inputValue(),'10');
 await page.getByRole('button',{name:'Cancelar',exact:true}).click();
 assert.equal(simulations,0);
 await simulateButton().click();
 await page.getByLabel('Semilla (opcional)',{exact:true}).fill('9223372036854775808');
 await page.getByRole('dialog').getByRole('button',{name:'Simular',exact:true}).click();
 await page.getByRole('dialog').getByRole('alert').waitFor();
 assert.equal(simulations,0);
 await page.getByLabel('Semilla (opcional)',{exact:true}).fill('9223372036854775807');
 const before=saves;
 await page.getByRole('dialog').getByRole('button',{name:'Simular',exact:true}).click();
 await page.waitForURL('**/scenarios/s1/history');
 assert.equal(simulations,1);assert.equal(saves,before);assert.equal(lastExecution.seed,'9223372036854775807');assert.equal(lastExecution.rounds,10);
 const advanced=JSON.parse(await readFile(new URL('../../backend/src/test/resources/economic-examples/economic-configuration.json',import.meta.url),'utf8'));
 state.configuration=structuredClone(advanced);state.nodes=advanced.conversions.map(c=>({...structuredClone(node),id:c.nodeId,identity:c.nodeId}));bump();
 const writesBeforeCopy=publishedWrites.length;
 await page.goto(base);await page.getByRole('heading',{name:'Configuración original conservada',exact:true}).waitFor();
 assert.equal(await wacc().count(),0);
 await page.getByRole('button',{name:'Crear copia simple',exact:true}).click();
 await page.getByRole('dialog').getByLabel('Nombre del escenario',{exact:true}).fill('Copia simple');
 await page.getByRole('dialog').getByRole('button',{name:'Crear copia',exact:true}).click();
 await page.waitForURL('**/versions/v1/scenarios/s2/configuration');
 await wacc().waitFor();
 assert.equal(copyName,'Copia simple');
 assert.equal(copyState.configuration.taxEntities.length,1);assert.equal(copyState.configuration.contracts.length,0);
 assert.equal(publishedWrites.length,writesBeforeCopy,'the original is not written');
 assert.deepEqual(state.configuration,advanced);
 assert.equal(await page.getByRole('button',{name:'Seguir editando',exact:true}).count(),0);
 await page.setViewportSize({width:390,height:844});
 await page.waitForTimeout(350);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await screenshot('configuration-mobile');
 // Reopen a fresh configuration, enable billing and routing independently, and inspect the saved payload.
 state.configuration=structuredClone(initial);
 state.nodes=[{...node,id:'plant',name:'Planta',type:'TREATMENT_PLANT'}, {...node,id:'home',name:'Consumo interno',type:'INTERNAL_CONSUMPTION'},
   {...node,id:'industry',name:'Consumo industrial',type:'INDUSTRIAL_CONSUMPTION'}];
 state.connections=[{plantId:'plant',consumptionId:'home'}];bump();
 await page.goto(base);
 // Investments and costs expand and collapse like incomes: a new one opens expanded, collapses by keyboard, shows its
 // error in the row, keeps its value and leaves the draft as it was.
 await page.getByRole('button',{name:'Inversión',exact:true}).click();
 await page.getByRole('button',{name:'Agregar activo',exact:true}).click();
 const assetToggle=page.getByRole('button',{name:/^Activo 1/});
 assert.equal(await assetToggle.getAttribute('aria-expanded'),'true');
 await page.getByLabel('Concepto',{exact:true}).fill('Planta X');
 await page.getByLabel(/^Importe/).fill('500');
 await assetToggle.focus();await page.keyboard.press('Enter');
 assert.equal(await assetToggle.getAttribute('aria-expanded'),'false');
 assert.equal(await page.getByLabel(/^Importe/).isVisible(),false);
 assert.equal(await page.locator('#'+await assetToggle.getAttribute('aria-controls')).getAttribute('hidden')!==null,true,'the body stays in the DOM, hidden');
 assert.match(await assetToggle.innerText(),/Planta X · General del escenario · Importe \(.*\): 500/);
 assert.match(await assetToggle.innerText(),/vida útil/);
 assert.equal((await assetToggle.boundingBox()).height>=44,true,'the toggle is 44px tall');
 await page.keyboard.press('Space');
 assert.equal(await assetToggle.getAttribute('aria-expanded'),'true');
 assert.equal(await page.getByLabel(/^Importe/).inputValue(),'500');
 await page.getByRole('button',{name:'Quitar',exact:true}).click();
 assert.equal(await page.getByRole('button',{name:/^Activo 1/}).count(),0);
 await page.getByRole('button',{name:'Costos',exact:true}).click();
 await page.getByRole('button',{name:'Agregar costo',exact:true}).click();
 const costToggle=page.getByRole('button',{name:/^Costo 1/});
 assert.equal(await costToggle.getAttribute('aria-expanded'),'true');
 await page.getByLabel(/^Monto anual/).fill('77');
 await costToggle.focus();await page.keyboard.press('Enter');
 assert.equal(await costToggle.getAttribute('aria-expanded'),'false');
 assert.equal(await page.getByLabel(/^Monto anual/).isVisible(),false);
 assert.match(await costToggle.innerText(),/Cada concepto debe tener entre 1 y 120 caracteres\./);
 assert.match(await costToggle.innerText(),/Monto anual fijo/);
 await page.keyboard.press('Space');
 assert.equal(await costToggle.getAttribute('aria-expanded'),'true');
 assert.equal(await page.getByLabel(/^Monto anual/).inputValue(),'77');
 await page.getByRole('button',{name:'Quitar',exact:true}).click();
 await page.getByRole('button',{name:'Ingresos',exact:true}).click();
 // Incomes expand and collapse (AJ-04): a new one opens expanded, collapses by keyboard, shows its error in the row, keeps its value.
 await page.getByRole('button',{name:'Agregar ingreso',exact:true}).click();
 const incomeToggle=page.getByRole('button',{name:/^Ingreso 1/});
 assert.equal(await incomeToggle.getAttribute('aria-expanded'),'true');
 await page.getByLabel(/^Monto anual/).fill('123');
 await incomeToggle.focus();await page.keyboard.press('Enter');
 assert.equal(await incomeToggle.getAttribute('aria-expanded'),'false');
 assert.equal(await page.getByLabel(/^Monto anual/).isVisible(),false);
 assert.match(await incomeToggle.innerText(),/Cada concepto debe tener entre 1 y 120 caracteres\./);
 assert.match(await incomeToggle.innerText(),/Monto anual fijo/);
 await page.keyboard.press('Space');
 assert.equal(await incomeToggle.getAttribute('aria-expanded'),'true');
 assert.equal(await page.getByLabel(/^Monto anual/).inputValue(),'123');
 await page.getByRole('button',{name:'Quitar',exact:true}).click();
 await page.getByRole('button',{name:'Agregar ingreso',exact:true}).click();
 assert.deepEqual(await page.getByLabel('Modalidad',{exact:true}).locator('option').allInnerTexts(),['Monto anual fijo','Por volumen producido','Por volumen exportado']);
 await page.getByRole('button',{name:'Quitar',exact:true}).click();
 await page.getByRole('button',{name:'Por volumen distribuido',exact:true}).click();
 const home=page.getByRole('group',{name:'Consumo interno',exact:true});
 await home.getByLabel('Facturar volumen distribuido').check();
 await home.getByLabel('Recibir excedentes de Planta').check();
 await home.getByLabel(/Cupo normal/).fill('50');
 for(const season of ['Verano','Otoño','Invierno','Primavera']) {
   const rates=home.getByRole('group',{name:season,exact:true});
   await rates.getByLabel(/Tarifa normal/).fill('2');
 }
 await home.getByRole('group',{name:'Verano'}).getByLabel('Tarifa de excedente').fill('1');
 await home.getByRole('group',{name:'Invierno'}).getByLabel('Tarifa de excedente').fill('0');
 const persisted=page.waitForResponse(r=>r.url().endsWith('/s1/configuration') && r.request().method()==='PUT');
 await save().click();await persisted;
 assert.deepEqual(lastSave.configuration.surplusRoutes,[{plantId:'plant',consumptionId:'home',normalQuota:50}]);
 assert.deepEqual(lastSave.configuration.nodeProfiles.map(p=>p.nodeId),['home']);
 assert.deepEqual(lastSave.configuration.nodeProfiles[0].rules[0].distributionTariffs.map(r=>r.surplus),[1,null,0,null]);
 await page.reload();
 await page.getByRole('button',{name:'Ingresos',exact:true}).click();
 assert.equal(await home.getByLabel(/Cupo normal/).inputValue(),'50');
 readOnly=true;
 await page.reload();await save().waitFor();
 await page.getByText('Necesitás permiso para editar esta versión.',{exact:true}).waitFor();
 assert.equal(await save().isDisabled(),true);
 assert.equal(nativeDialogs,0,'no native confirm: the app dialog is used');
 assert.deepEqual(failures,[]);
 console.log('PASS: separate screens, economic save, refresh/conflict, drafts, navigation, failures, rounds/seed modal, single submission, original preservation and simple copy, read-only permissions and mobile layout.');
} catch (error) { console.error((await page.locator('body').innerText()).slice(0,6000)); console.error(failures); throw error; } finally {await browser.close();}
