/**
 * SOO BAHK DO — Cronómetro Marcial
 * IndexedDB storage layer (Stage 2 / independent module).
 * Not imported by index.html until the integration stage.
 */
export const DB_NAME = "soo-bahk-do-cronometro";
export const DB_VERSION = 1;
const STORES = Object.freeze({ sessions:"sessions", events:"events", settings:"settings", tournaments:"tournaments", metadata:"metadata" });
const nowISO = () => new Date().toISOString();
function makeId(prefix="id") {
  const random = globalThis.crypto?.randomUUID?.() ?? (Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,12));
  return prefix+"-"+random;
}
function runTransaction(db, storeNames, mode, enqueue) {
  return new Promise((resolve,reject) => {
    let tx, readResult=() => undefined;
    try { tx=db.transaction(storeNames,mode); readResult=enqueue(tx)||readResult; }
    catch(error) { try { tx?.abort(); } catch {} reject(error); return; }
    tx.oncomplete=()=>{ try { resolve(typeof readResult==="function" ? readResult() : readResult); } catch(error) { reject(error); } };
    tx.onerror=()=>reject(tx.error||new Error("Error en transacción IndexedDB."));
    tx.onabort=()=>reject(tx.error||new Error("Transacción IndexedDB cancelada."));
  });
}
function ensureObject(value,label) {
  if(!value||typeof value!=="object"||Array.isArray(value)) throw new TypeError(label+" debe ser un objeto.");
}
function normalizeSession(session) {
  ensureObject(session,"La sesión");
  if(!session.id||typeof session.id!=="string") throw new TypeError("La sesión requiere un id de texto.");
  return {...session,createdAt:session.createdAt||nowISO(),updatedAt:nowISO(),status:session.status||"in_progress"};
}
function normalizeEvent(event) {
  ensureObject(event,"El evento");
  if(!event.sessionId||typeof event.sessionId!=="string") throw new TypeError("El evento requiere sessionId.");
  if(!event.type||typeof event.type!=="string") throw new TypeError("El evento requiere type.");
  return {...event,id:event.id||makeId("evt"),timestamp:event.timestamp||nowISO()};
}
export function openDatabase({name=DB_NAME,version=DB_VERSION}={}) {
  if(!globalThis.indexedDB) return Promise.reject(new Error("IndexedDB no está disponible en este navegador."));
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(name,version);
    request.onupgradeneeded=()=>{
      const db=request.result, tx=request.transaction;
      if(!db.objectStoreNames.contains(STORES.sessions)) {
        const store=db.createObjectStore(STORES.sessions,{keyPath:"id"});
        store.createIndex("status","status",{unique:false});
        store.createIndex("updatedAt","updatedAt",{unique:false});
        store.createIndex("createdAt","createdAt",{unique:false});
      }
      if(!db.objectStoreNames.contains(STORES.events)) {
        const store=db.createObjectStore(STORES.events,{keyPath:"id"});
        store.createIndex("sessionId","sessionId",{unique:false});
        store.createIndex("timestamp","timestamp",{unique:false});
        store.createIndex("sessionId_timestamp",["sessionId","timestamp"],{unique:false});
      }
      if(!db.objectStoreNames.contains(STORES.settings)) db.createObjectStore(STORES.settings,{keyPath:"key"});
      if(!db.objectStoreNames.contains(STORES.tournaments)) {
        const store=db.createObjectStore(STORES.tournaments,{keyPath:"id"});
        store.createIndex("updatedAt","updatedAt",{unique:false});
      }
      if(!db.objectStoreNames.contains(STORES.metadata)) db.createObjectStore(STORES.metadata,{keyPath:"key"});
      tx.onabort=()=>reject(tx.error||new Error("No se pudo actualizar el esquema IndexedDB."));
    };
    request.onsuccess=()=>{ const db=request.result; db.onversionchange=()=>db.close(); resolve(db); };
    request.onerror=()=>reject(request.error||new Error("No se pudo abrir IndexedDB."));
    request.onblocked=()=>reject(new Error("La actualización de IndexedDB está bloqueada por otra pestaña abierta."));
  });
}
export function createStorage({name=DB_NAME,version=DB_VERSION}={}) {
  let dbPromise;
  function getDb() { if(!dbPromise) dbPromise=openDatabase({name,version}); return dbPromise; }
  async function saveSession(session) {
    const record=normalizeSession(session), db=await getDb();
    return runTransaction(db,[STORES.sessions],"readwrite",tx=>{
      const request=tx.objectStore(STORES.sessions).put(record);
      return ()=>request.result;
    });
  }
  async function getSession(id) {
    const db=await getDb();
    return runTransaction(db,[STORES.sessions],"readonly",tx=>{
      const request=tx.objectStore(STORES.sessions).get(id);
      return ()=>request.result??null;
    });
  }
  async function listSessions({status,limit=100}={}) {
    const db=await getDb();
    return runTransaction(db,[STORES.sessions],"readonly",tx=>{
      const store=tx.objectStore(STORES.sessions);
      const request=status?store.index("status").getAll(status,limit):store.index("updatedAt").getAll(null,limit);
      return ()=>request.result||[];
    }).then(records=>records.sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt))));
  }
  async function appendEvent(event) {
    const record=normalizeEvent(event), db=await getDb();
    return runTransaction(db,[STORES.events,STORES.sessions],"readwrite",tx=>{
      const sessions=tx.objectStore(STORES.sessions), events=tx.objectStore(STORES.events);
      const sessionRequest=sessions.get(record.sessionId);
      sessionRequest.onsuccess=()=>{
        if(!sessionRequest.result) { try { tx.abort(); } catch {} return; }
        events.add(record);
        sessions.put({...sessionRequest.result,updatedAt:nowISO()});
      };
      return ()=>record;
    });
  }
  async function getSessionEvents(sessionId) {
    const db=await getDb();
    return runTransaction(db,[STORES.events],"readonly",tx=>{
      const request=tx.objectStore(STORES.events).index("sessionId").getAll(sessionId);
      return ()=>((request.result||[]).sort((a,b)=>String(a.timestamp).localeCompare(String(b.timestamp))));
    });
  }
  async function deleteSession(id) {
    const db=await getDb();
    return runTransaction(db,[STORES.sessions,STORES.events],"readwrite",tx=>{
      tx.objectStore(STORES.sessions).delete(id);
      const cursorRequest=tx.objectStore(STORES.events).index("sessionId").openCursor(id);
      cursorRequest.onsuccess=()=>{
        const cursor=cursorRequest.result;
        if(cursor) { cursor.delete(); cursor.continue(); }
      };
      return true;
    });
  }
  async function saveSetting(key,value) {
    if(!key||typeof key!=="string") throw new TypeError("La configuración requiere una clave de texto.");
    const db=await getDb();
    return runTransaction(db,[STORES.settings],"readwrite",tx=>{
      const request=tx.objectStore(STORES.settings).put({key,value,updatedAt:nowISO()});
      return ()=>request.result;
    });
  }
  async function getSetting(key,fallback=null) {
    const db=await getDb();
    return runTransaction(db,[STORES.settings],"readonly",tx=>{
      const request=tx.objectStore(STORES.settings).get(key);
      return ()=>request.result?request.result.value:fallback;
    });
  }
  async function listSettings() {
    const db=await getDb();
    return runTransaction(db,[STORES.settings],"readonly",tx=>{
      const request=tx.objectStore(STORES.settings).getAll();
      return ()=>request.result||[];
    });
  }
  async function saveTournament(tournament) {
    ensureObject(tournament,"El torneo");
    if(!tournament.id||typeof tournament.id!=="string") throw new TypeError("El torneo requiere un id de texto.");
    const record={...tournament,updatedAt:nowISO()}, db=await getDb();
    return runTransaction(db,[STORES.tournaments],"readwrite",tx=>{
      const request=tx.objectStore(STORES.tournaments).put(record);
      return ()=>request.result;
    });
  }
  async function getTournament(id) {
    const db=await getDb();
    return runTransaction(db,[STORES.tournaments],"readonly",tx=>{
      const request=tx.objectStore(STORES.tournaments).get(id);
      return ()=>request.result??null;
    });
  }
  async function listTournaments({limit=100}={}) {
    const db=await getDb();
    return runTransaction(db,[STORES.tournaments],"readonly",tx=>{
      const request=tx.objectStore(STORES.tournaments).index("updatedAt").getAll(null,limit);
      return ()=>((request.result||[]).sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt))));
    });
  }
  async function saveMetadata(key,value) {
    if(!key||typeof key!=="string") throw new TypeError("Los metadatos requieren una clave de texto.");
    const db=await getDb();
    return runTransaction(db,[STORES.metadata],"readwrite",tx=>{
      const request=tx.objectStore(STORES.metadata).put({key,value,updatedAt:nowISO()});
      return ()=>request.result;
    });
  }
  async function getMetadata(key,fallback=null) {
    const db=await getDb();
    return runTransaction(db,[STORES.metadata],"readonly",tx=>{
      const request=tx.objectStore(STORES.metadata).get(key);
      return ()=>request.result?request.result.value:fallback;
    });
  }
  async function estimateStorage() {
    if(!navigator.storage?.estimate) return null;
    return navigator.storage.estimate();
  }
  async function requestPersistentStorage() {
    if(!navigator.storage?.persist) return {supported:false,persisted:false};
    return {supported:true,persisted:await navigator.storage.persist()};
  }
  async function close() {
    if(dbPromise) { const db=await dbPromise; db.close(); dbPromise=null; }
  }
  async function deleteDatabase() {
    await close();
    return new Promise((resolve,reject)=>{
      const request=indexedDB.deleteDatabase(name);
      request.onsuccess=()=>resolve(true);
      request.onerror=()=>reject(request.error||new Error("No se pudo eliminar la base de datos."));
      request.onblocked=()=>reject(new Error("La eliminación está bloqueada por otra pestaña abierta."));
    });
  }
  return Object.freeze({open:getDb,saveSession,getSession,listSessions,appendEvent,getSessionEvents,deleteSession,saveSetting,getSetting,listSettings,saveTournament,getTournament,listTournaments,saveMetadata,getMetadata,estimateStorage,requestPersistentStorage,close,deleteDatabase});
}
export const storage=createStorage();
