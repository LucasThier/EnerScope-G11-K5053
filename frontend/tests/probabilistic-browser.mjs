// Browser acceptance against isolated API fixtures, without backend writes.
import assert from 'node:assert/strict';
import { projectAccess, scenarioSummary, startBrowserApp } from './browserHarness.mjs';
import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const configuration=JSON.parse(await readFile(new URL('../../backend/src/test/resources/economic-examples/economic-configuration.json',import.meta.url),'utf8'));
const n1=configuration.conversions[0].nodeId;
const stats=(value,count=2)=>({count,mean:value,min:value,max:value,p10:value,p50:value,p90:value});
const payback={status:'RECOVERED',period:4,year:2034,becomesNegativeAgain:false};
const indicators={irr:{status:'CALCULATED',rate:.1483447840},simplePayback:payback,discountedPayback:{...payback,period:5,year:2035},calculationVersion:1,origin:'STORED'};
const result={npv:169.20,indicators,pendingBalances:[],periods:[-1080,25,382,451,391,491].map((cashFlow,period)=>({period,year:2030+period,cashFlow,discountedCashFlow:cashFlow/1.1**period,taxableIncome:0,deductibleExpenses:0,nonCashExpenses:0,resultBeforeTax:0,taxes:0,resultAfterTax:0,nonTaxableIncome:0,nonTaxableExpenses:0,nonCashAdjustments:0,cashTimingAdjustment:0}))};
const rawMetrics=[1,2,3,4,5].map(period=>({nodeId:n1,period,input:0,output:876000,exported:0,losses:0,operatingHours:8760,events:0}));
const paybackStats={denominator:2,recoveredProbability:1,recoveryPeriods:stats(4),statuses:{RECOVERED:2},becomesNegativeAgainCount:0};
const evaluation={id:'e1',createdAt:'2030-01-01T00:00:00Z',snapshot:{schemaVersion:3,configuration,physicalNodes:[{id:n1,name:'Pozo guardado'}],simulation:{rounds:2,seed:'9223372036854775807',algorithm:'JAVA_RANDOM_V1',calculationVersion:1},summary:{rounds:2,npv:stats(169.20),positiveNpvProbability:1,irr:stats(.1483447840),irrStatuses:{CALCULATED:2},simplePayback:paybackStats,discountedPayback:{...paybackStats,recoveryPeriods:stats(5)},cashFlows:result.periods.map(p=>({period:p.period,year:p.year,values:stats(p.cashFlow)})),operational:rawMetrics.flatMap(m=>['input','output','exported','losses','operatingHours','events'].map(metric=>({nodeId:n1,period:m.period,metric,values:stats(m[metric])})))}}};
let job={id:'j1',status:'RUNNING',rounds:2,completedRounds:0,seed:'9223372036854775807',createdAt:evaluation.createdAt,evaluationId:null};
let polls=0,retries=0,failRound=false;
const scenario=scenarioSummary('s1','v1','Escenario base',{defaultScenario:true});
const user={id:'u1',mail:'test@example.com',firstName:'Test',lastName:'User',platformRole:'ADMIN'};
const { browser, APP } = await startBrowserApp();
const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
await context.addInitScript(user=>{localStorage.setItem('accessToken','test');localStorage.setItem('authUser',JSON.stringify(user));},user);
const page=await context.newPage(),errors=[];
page.on('pageerror',e=>errors.push(e.message));
await page.route('**/api/v1/**',async route=>{
 const path=new URL(route.request().url()).pathname;
 const ok=data=>route.fulfill({json:{success:true,data,message:'OK'}});
 if(path.endsWith('/organizations/owned') || path.endsWith('/organizations'))return ok([]);
 if(path.endsWith('/projects'))return ok([{id:'p1',name:'Proyecto',organizationId:'o1',memberCount:1}]);
 if(path.endsWith('/versions'))return ok([{id:'v1',name:'Probabilístico',nodes:[{id:n1,name:'Pozo actual',type:'WELL'}]}]);
 if(path.endsWith('/projects/p1/access'))return ok(projectAccess('p1',['v1']));
 if(path.endsWith('/versions/v1/scenarios'))return ok([scenario]);
 if(path.endsWith('/projects/p1/scenarios/s1'))return ok(scenario);
 if(path.endsWith('/scenarios/s1/simulations')){polls++;return ok([job]);}
 if(path.endsWith('/retry')){retries++;job={...job,id:'j2',status:'QUEUED',completedRounds:0,errorMessage:null};return route.fulfill({status:202,json:{success:true,data:job}});}
 if(path.endsWith('/evaluations'))return ok(job.status==='COMPLETED'?[evaluation]:[]);
 if(path.endsWith('/evaluations/e1'))return ok(evaluation);
 if(path.includes('/rounds/')){
   if(failRound)return route.fulfill({status:500,json:{success:false,message:'Ronda no disponible'}});
   const round=Number(path.split('/').at(-1));return ok({round,seed:String(round),rawMetrics:rawMetrics.map(m=>({...m,output:m.output*round})),result:{...result,npv:round===1?169.20:300}});
 }
 throw new Error('Unexpected request '+path);
});
const base=APP+'/projects/p1/versions/v1/scenarios/s1';
const output=new URL('../node_modules/.cache/probabilistic-ui/',import.meta.url);
await mkdir(output,{recursive:true});
try {
 await page.goto(base+'/history');
 const bar=page.getByRole('progressbar',{name:'Rondas terminadas'});
 await bar.waitFor();
 await page.getByRole('heading',{level:1,name:'Escenario base',exact:true}).waitFor();
 await page.getByText('Versión: Probabilístico · escenario por defecto',{exact:true}).waitFor();
 assert.equal(await page.getByText('Estado:',{exact:false}).count(),0);
 await page.getByText('Todavía no hay evaluaciones guardadas.').waitFor();
 // The empty bar still shows its track, and the seed only its end.
 assert.deepEqual(await bar.evaluate(el=>[el.getAttribute('aria-valuenow'),el.getAttribute('aria-valuemax'),el.getBoundingClientRect().height,getComputedStyle(el).borderTopWidth]),['0','2',16,'1px']);
 assert.equal(await page.getByTitle(job.seed,{exact:true}).innerText(),'…775807');
 await context.grantPermissions(['clipboard-read','clipboard-write'],{origin:APP});
 await page.getByRole('button',{name:/^Copiar semilla de la ejecución del /}).click();
 await page.getByText('Copiada',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),job.seed);
 await page.setViewportSize({width:320,height:700});
 await page.waitForFunction(()=>document.querySelector('aside').inert);
 assert.equal(await page.evaluate(()=>{const m=document.querySelector('main');return m.scrollWidth-m.clientWidth;}),0,'the run card fits 320px');
 await page.setViewportSize({width:1440,height:1000});
 const beforeHidden=polls;
 await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});document.dispatchEvent(new Event('visibilitychange'));});
 await page.waitForTimeout(2400);assert.equal(polls,beforeHidden,'Polling pauses while hidden');
 job={...job,completedRounds:1};
 await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});document.dispatchEvent(new Event('visibilitychange'));});
 await page.getByText('1 de 2 rondas',{exact:false}).waitFor();
 job={...job,status:'COMPLETED',completedRounds:2,evaluationId:'e1'};
 await page.getByRole('button',{name:'Actualizar avance'}).click();
 // The run ended: the saved evaluations are read again without «Actualizar».
 await page.getByRole('link',{name:'Ver evaluación',exact:true}).waitFor();
 await page.getByRole('button',{name:'Ocultar',exact:true}).click();
 assert.equal(await page.getByRole('button',{name:'Mostrar',exact:true}).getAttribute('aria-expanded'),'false');
 await page.getByText('1 ejecución · 0 en curso',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Mostrar',exact:true}).click();
 await page.getByRole('link',{name:'Ver resultados',exact:true}).click();
 await page.getByLabel('Vista de resultados').waitFor();
 assert.equal(await page.getByRole('heading',{name:'Ejecuciones de simulación'}).count(),0);
 assert.equal(await page.getByRole('link',{name:'Resultados',exact:true}).getAttribute('aria-current'),'page');
 assert.equal(await page.getByLabel('Vista de resultados').inputValue(),'summary');
 await page.getByText('2 de 2 rondas calculables',{exact:false}).waitFor();
 const stopped=polls;await page.waitForTimeout(2400);assert.equal(polls,stopped,'Polling stops after completion');
 await page.screenshot({path:fileURLToPath(new URL('summary-desktop.png',output)),fullPage:true});
 await page.getByLabel('Vista de resultados').selectOption('2');
 await page.getByText('VAN Positivo',{exact:true}).waitFor();
 await page.getByText('USD 300',{exact:true}).waitFor();
 await page.getByRole('tab',{name:'Operativos',exact:true}).click();
 assert.equal(await page.getByLabel('Vista de resultados').inputValue(),'2');
 assert.equal(await page.getByRole('option',{name:'Pozo guardado',exact:true}).count(),1);
 await page.getByRole('tab',{name:'Económicos',exact:true}).click();
 await page.getByText('USD 300',{exact:true}).waitFor();
 failRound=true;await page.getByLabel('Vista de resultados').selectOption('1');
 await page.getByText('Ronda no disponible',{exact:true}).waitFor();
 failRound=false;await page.getByLabel('Vista de resultados').selectOption('summary');
 await page.setViewportSize({width:390,height:844});
 // Master uses an off-canvas mobile drawer instead of the former 64px rail.
 await page.waitForFunction(()=>{const panel=document.querySelector('aside');return panel.inert && panel.getBoundingClientRect().right<=1;});
 await page.getByRole('heading',{name:'Rentabilidad',exact:true}).scrollIntoViewIfNeeded();
 await page.screenshot({path:fileURLToPath(new URL('summary-mobile.png',output)),fullPage:true});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.equal(await page.evaluate(()=>{const m=document.querySelector('main');return m.scrollWidth>m.clientWidth;}),false);
 await page.getByRole('link',{name:'Historial',exact:true}).click();
 job={...job,status:'INTERRUPTED',evaluationId:null,errorMessage:'Servidor reiniciado'};
 await page.getByRole('button',{name:'Actualizar avance'}).click();
 await page.getByRole('button',{name:'Repetir desde el inicio'}).click();
 await page.getByText('0 de 2 rondas',{exact:false}).waitFor();assert.equal(retries,1);
 job={...job,status:'FAILED',errorMessage:'Physical failure'};
 await page.getByRole('button',{name:'Actualizar avance'}).click();
 await page.getByRole('button',{name:'Repetir desde el inicio'}).click();
 await page.getByText('0 de 2 rondas',{exact:false}).waitFor();assert.equal(retries,2);
 assert.deepEqual(errors,[]);
 console.log('PASS: progress, navigation, polling completion, probabilistic summary, shared round, error, retry, desktop/mobile.');
}finally{await browser.close();}
