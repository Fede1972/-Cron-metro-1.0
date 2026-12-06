import { createStorage } from "../js/database.js";
const output=document.querySelector("#results"), summary=document.querySelector("#summary");
const testDbName="soo-bahk-do-test-"+Date.now(), db=createStorage({name:testDbName});
let passed=0,failed=0;
function assert(condition,message) { if(!condition) throw new Error(message); }
async function test(name,callback) {
  const item=document.createElement("li");
  try { await callback(); passed++; item.className="pass"; item.textContent="OK — "+name; }
  catch(error) { failed++; item.className="fail"; item.textContent="ERROR — "+name+": "+error.message; }
  output.append(item); summary.textContent="Resultados: "+passed+" correctas · "+failed+" fallidas";
}
await test("Crear esquema y abrir base de datos",async()=>{
  const nativeDb=await db.open();
  ["sessions","events","settings","tournaments","metadata"].forEach(name=>assert(nativeDb.objectStoreNames.contains(name),"Falta "+name));
});
await test("Guardar y recuperar una sesión",async()=>{
  await db.saveSession({id:"session-1",title:"Combate de prueba",status:"in_progress"});
  const session=await db.getSession("session-1");
  assert(session?.title==="Combate de prueba","No recuperó la sesión");
  assert(session?.createdAt&&session?.updatedAt,"Faltan marcas temporales");
});
await test("Registrar eventos asociados a una sesión",async()=>{
  await db.appendEvent({sessionId:"session-1",type:"ROUND_STARTED",round:1,elapsedMs:0});
  await db.appendEvent({sessionId:"session-1",type:"POINT_ASSIGNED",round:1,side:"red",elapsedMs:12000});
  const events=await db.getSessionEvents("session-1");
  assert(events.length===2,"Se esperaban 2 eventos y llegaron "+events.length);
  assert(events.every(event=>event.id&&event.timestamp),"Hay eventos sin id o timestamp");
});
await test("Rechazar evento de una sesión inexistente",async()=>{
  let rejected=false;
  try { await db.appendEvent({sessionId:"missing-session",type:"POINT_ASSIGNED"}); } catch { rejected=true; }
  assert(rejected,"Se aceptó un evento sin sesión");
});
await test("Guardar, recuperar y listar configuraciones",async()=>{
  await db.saveSetting("roundSeconds",120);
  assert(await db.getSetting("roundSeconds")===120,"No recuperó el valor");
  assert(await db.getSetting("missing","default")==="default","No respetó el valor alternativo");
  assert((await db.listSettings()).length===1,"No listó la configuración");
});
await test("Guardar y recuperar un torneo",async()=>{
  await db.saveTournament({id:"tournament-1",name:"Torneo de prueba",competitors:8});
  const tournament=await db.getTournament("tournament-1");
  assert(tournament?.competitors===8,"No recuperó el torneo");
  assert((await db.listTournaments()).length===1,"No listó el torneo");
});
await test("Guardar y recuperar metadatos",async()=>{
  await db.saveMetadata("schema-test",{version:1,ready:true});
  assert((await db.getMetadata("schema-test"))?.ready===true,"No recuperó los metadatos");
});
await test("Listar sesiones",async()=>{
  const sessions=await db.listSessions();
  assert(sessions.length===1&&sessions[0].id==="session-1","Listado incorrecto");
});
await test("Eliminar sesión y eventos asociados",async()=>{
  await db.deleteSession("session-1");
  assert(await db.getSession("session-1")===null,"La sesión continúa existiendo");
  assert((await db.getSessionEvents("session-1")).length===0,"Quedaron eventos huérfanos");
});
await test("Validar datos obligatorios",async()=>{
  let rejected=false;
  try { await db.saveSession({title:"Sin identificador"}); } catch { rejected=true; }
  assert(rejected,"Aceptó una sesión sin id");
});
await test("Cerrar y reabrir conservando datos",async()=>{
  await db.saveSetting("persistence-check","ok"); await db.close();
  assert(await db.getSetting("persistence-check")==="ok","No conservó datos al reabrir");
});
await test("Consultar disponibilidad de almacenamiento",async()=>{
  const estimate=await db.estimateStorage();
  assert(estimate===null||typeof estimate.usage==="number","Estimación inesperada");
  const persistence=await db.requestPersistentStorage();
  assert(typeof persistence.supported==="boolean","Respuesta de persistencia inesperada");
});
try { await db.deleteDatabase(); summary.textContent+=" · Base temporal eliminada"; }
catch(error) { summary.textContent+=" · No se pudo eliminar la base temporal: "+error.message; }
