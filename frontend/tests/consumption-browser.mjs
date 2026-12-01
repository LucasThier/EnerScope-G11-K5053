import assert from 'node:assert/strict';
import { projectAccess, startBrowserApp } from './browserHarness.mjs';
const { browser, APP } = await startBrowserApp({ args: ['--enable-unsafe-swiftshader'] });
try {
 const context=await browser.newContext();
 const user={id:'u1',mail:'test@example.com',firstName:'Test',lastName:'User',platformRole:'ADMIN'};
 await context.addInitScript(user=>{localStorage.setItem('accessToken','test');localStorage.setItem('refreshToken','test');localStorage.setItem('authUser',JSON.stringify(user));localStorage.setItem('lastProjectId',JSON.stringify('p1'));},user);
 const page=await context.newPage(); let projectPayload,nodePayload;
 await page.route('**/api/v1/**',async route=>{
  const path=new URL(route.request().url()).pathname.replace('/api/v1','');
  const ok=data=>route.fulfill({json:{success:true,data,message:'OK'}});
  if(path==='/auth/refresh')return ok({user,accessToken:'test',refreshToken:'test'});
  if(path==='/projects' && route.request().method()==='POST'){projectPayload=route.request().postDataJSON();return ok({id:'p2',...projectPayload});}
  if(path==='/projects')return ok([{id:'p1',name:'Demo',organizationId:'o1',organizationName:'Org'}]);
  if(path==='/organizations')return ok([{id:'o1',name:'Org'}]);
  if(path.endsWith('/access'))return ok(projectAccess('p1',['v1']));
  if(path.endsWith('/owned')||path.endsWith('/members'))return ok([]);
  if(path.endsWith('/versions'))return ok([{id:'v1',name:'Scenario',nodes:[]}]);
  if(path.endsWith('/diagram'))return ok({versionId:'v1',nodes:nodePayload?[{id:'n1',identity:'identity',...nodePayload}]:[],connections:[]});
  if(path==='/version/v1/node/n1/basics'){nodePayload={...nodePayload,...route.request().postDataJSON()};return ok(nodePayload);}
  if(path==='/version/v1/node/n1'){
   if(route.request().method()==='PATCH'){nodePayload=route.request().postDataJSON();return ok({id:'n1',identity:'identity',...nodePayload});}
   return ok({id:'n1',identity:'identity',...nodePayload,attributes:nodePayload});
  }
  if(path==='/version/v1/node'){nodePayload=route.request().postDataJSON();return ok({id:'n1',...nodePayload});}
  throw new Error('Unexpected API '+path);
 });

 const errors=[]; page.on('pageerror', e=>{errors.push(e.message);console.error('Page error:',e.message);});
 await page.goto(APP + '/editor');
 await page.getByRole('option',{name:'Scenario',exact:true}).waitFor({state:'attached'});
 for (const [type, label, fields] of [
  ['INTERNAL_CONSUMPTION','Consumo interno', ['Consumo de verano','Consumo de otoño','Consumo de invierno','Consumo de primavera']],
  ['INDUSTRIAL_CONSUMPTION','Consumo industrial', ['Consumo constante']]
 ]) {
  await page.getByRole('button',{name:'Agregar nodo',exact:true}).click();
  await page.getByRole('menuitem',{name:label,exact:true}).click();
  assert.equal(await page.getByLabel('Tipo',{exact:true}).inputValue(),type);
  await page.getByLabel('Nombre',{exact:true}).fill(label);
  await page.getByLabel('Vida útil (meses)',{exact:true}).fill('240');
  for(let i=0;i<fields.length;i++) await page.getByLabel(fields[i],{exact:true}).fill(String(10+i));
  await page.getByRole('button',{name:'Crear nodo',exact:true}).click();
  await page.getByRole('button',{name:'Crear nodo',exact:true}).waitFor({state:'hidden'});
  assert.equal(nodePayload.type.nodeType,type);assert.equal(nodePayload.type.role,'SINK');
  assert.equal(nodePayload.type.vertical,'INTERNAL_CONSUMPTION');
  await page.locator('.react-flow__node').click();await page.getByRole('button',{name:'Editar',exact:true}).click();
  for(let i=0;i<fields.length;i++) assert.equal(await page.getByLabel(fields[i],{exact:true}).inputValue(),String(10+i));
  await page.getByLabel(fields[0],{exact:true}).fill('22.5');
  await page.getByRole('button',{name:'Guardar nodo',exact:true}).click();
  await page.getByRole('button',{name:'Guardar nodo',exact:true}).waitFor({state:'hidden'});
  await page.getByRole('button',{name:/^mapa$/i}).click();
  await page.locator('button').filter({hasText:/^diagrama$/i}).click({timeout:5000});
  await page.locator('.react-flow__node').click();await page.getByRole('button',{name:'Editar',exact:true}).click();
  assert.equal(await page.getByLabel(fields[0],{exact:true}).inputValue(),'22.5');
  await page.getByRole('button',{name:'Cerrar',exact:true}).click();
  await page.locator('.react-flow__node').click();
  await page.getByRole('button',{name:'Eliminar nodo',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Eliminar',exact:true}).click();
  await page.locator('.react-flow__node').waitFor({state:'hidden'});
  assert.equal(nodePayload.state,'REMOVED');
  await page.reload();
  await page.getByRole('option',{name:'Scenario',exact:true}).waitFor({state:'attached'});
  assert.equal(await page.locator('.react-flow__node').count(),0);
 }
 assert.deepEqual(errors,[]);
 console.log('PASS: both consumer nodes from «Agregar nodo»: create, edit, diagram/map switching, delete with confirmation, reload.');
} finally {await browser.close();}
