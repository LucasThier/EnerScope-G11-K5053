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
const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
const page=await context.newPage(), failures=[];
page.on('pageerror',e=>failures.push(e.message));
page.on('dialog',d=>d.accept());
const user={id:'u1',mail:'test@example.com',firstName:'Test',lastName:'Admin',platformRole:'ADMIN'};
await context.addInitScript(user=>{localStorage.setItem('accessToken','test');localStorage.setItem('refreshToken','test');localStorage.setItem('authUser',JSON.stringify(user));},user);
const project={id:'p1',name:'Project',organizationName:'Org',organizationId:'o1',memberCount:1,lastModified:'2030-01-01T00:00:00Z'};
const version={id:'v1',name:'Version A',lastModified:project.lastModified,nodes:[{id:'n1',name:'Well',type:'WELL'}]};
const node={id:'n1',identity:'identity',name:'Well',type:'WELL',fields:[],values:{name:'Well',maxCollectionCapacity:100}};
const state={token:'1',sourceToken:'1',configuration:structuredClone(initial),nodes:[node],draft:null,legacyDraft:null,errors:[]};
const summary=scenarioSummary('s1','v1','Escenario base',{defaultScenario:true});
let writes=0;
await page.route('**/api/v1/**',async route=>{
 const p=new URL(route.request().url()).pathname.replace('/api/v1',''),method=route.request().method();
 const ok=data=>route.fulfill({json:{success:true,data}});
 if(p==='/auth/refresh')return ok({user,accessToken:'test',refreshToken:'test'});
 if(p==='/projects')return ok([project]);
 if(p==='/organizations'||p.endsWith('/owned'))return ok([]);
 if(p==='/projects/p1')return ok(project);
 if(p.endsWith('/members'))return ok([]);
 if(p==='/projects/p1/access')return ok(projectAccess('p1',['v1']));
 if(p==='/projects/p1/versions')return ok([version]);
 if(method!=='GET'){writes++;return route.fulfill({status:500,json:{success:false,message:'No writes expected'}});}
 if(p==='/projects/p1/versions/v1/scenarios')return ok([summary]);
 if(p==='/projects/p1/scenarios/s1')return ok(summary);
 if(p==='/projects/p1/scenarios/s1/configuration')return ok(state);
 return ok(null);
});
try {
 await page.goto(APP+'/projects/p1/scenario-configurations');
 await page.getByRole('heading',{level:1,name:'Configuración de escenarios',exact:true}).waitFor();
 await page.getByRole('heading',{level:2,name:'Version A',exact:true}).waitFor();
 const row=page.getByRole('listitem').filter({hasText:'Escenario base'});
 await row.getByRole('button',{name:'Más acciones de Escenario base',exact:true}).waitFor();
 // The index offers scenarios of existing versions: it never creates versions.
 assert.equal(await page.getByRole('button',{name:/Nueva versión|Crear versión/}).count(),0);
 await screenshot('available-versions');
 await row.getByRole('link').click();
 await page.waitForURL('**/versions/v1/scenarios/s1/configuration');
 await page.getByRole('heading',{level:1,name:'Configuración de escenario: Escenario base',exact:true}).waitFor();
 await page.getByText('Versión (base física): Version A.',{exact:false}).waitFor();
 assert.equal(await page.locator('h1').count(),1,'one h1 on the scenario configuration');
 const sidebarEntry=page.locator('aside').getByRole('link',{name:'Escenarios',exact:true});
 assert.equal(await sidebarEntry.getAttribute('aria-current'),'page');
 assert.equal(await page.getByRole('link',{name:'Editar operación en la versión',exact:true}).getAttribute('href'),'/editor?versionId=v1');
 // The configuration sections: the active one is both announced and painted, and the keyboard switches them.
 const sections=page.getByRole('navigation',{name:'Secciones de configuración'});
 const section=name=>sections.getByRole('button',{name,exact:true});
 const active=async name=>{
  assert.equal(await section(name).getAttribute('aria-current'),'page',name);
  assert.match(await section(name).getAttribute('class'),/bg-brand-50/);
  assert.equal(await sections.locator('[aria-current="page"]').count(),1);
  await page.getByRole('heading',{level:2,name,exact:true}).waitFor();
 };
 await active('General');
 for(const name of ['Inversión','Ingresos','Costos','Impuestos']){await section(name).click();await active(name);}
 await screenshot('active-section');
 await section('General').focus();await page.keyboard.press('Enter');await active('General');
 await page.getByLabel('Año de inversión',{exact:true}).waitFor();
 await page.setViewportSize({width:390,height:844});await screenshot('active-general-mobile');
 await active('General');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.equal(writes,0);assert.deepEqual(failures,[]);
 console.log('PASS: Configuración de escenarios index, configuration link, section tabs, keyboard and mobile; no mutations.');
}finally{await browser.close();}
