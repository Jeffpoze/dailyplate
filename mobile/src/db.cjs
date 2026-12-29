// Minimal shared-record cache; only whitelisted NutriJournal kinds are persisted.
const { accepted, ALLOWED }=require('./domain.cjs');
async function createDb(db){
 await db.execAsync(`PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS shared (
 kind TEXT NOT NULL, id TEXT NOT NULL, updated INTEGER NOT NULL, deleted INTEGER NOT NULL,
 body TEXT, pending INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(kind,id));
 CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);`);
 return db;
}
const row=(db,kind,id)=>db.getFirstAsync('SELECT * FROM shared WHERE kind=? AND id=?',kind,id);
const readMeta=async(db,key)=>{const obj=await db.getFirstAsync('SELECT value FROM meta WHERE key=?',key);return obj?JSON.parse(obj.value):null};
const setMeta=(db,key,value)=>db.runAsync('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',key,JSON.stringify(value));
const pending=async db=>(await db.getFirstAsync('SELECT COUNT(*) AS count FROM shared WHERE pending=1')).count;
async function snapshot(db){
 const out=Object.fromEntries([...ALLOWED].map(k=>[k,[]]));
 for(const r of await db.getAllAsync('SELECT kind,body FROM shared WHERE deleted=0 AND body IS NOT NULL')){
   if(ALLOWED.has(r.kind))out[r.kind].push(JSON.parse(r.body));
 }
 return out;
}
async function write(t,c,queued){
 await t.runAsync(`INSERT INTO shared(kind,id,updated,deleted,body,pending) VALUES(?,?,?,?,?,?)
 ON CONFLICT(kind,id) DO UPDATE SET updated=excluded.updated,deleted=excluded.deleted,body=excluded.body,pending=excluded.pending`,
 c.kind,c.id,c.updated,c.deleted?1:0,c.body?JSON.stringify(c.body):null,queued?1:0);
}
async function apply(db,c){
 if(!accepted(c))return false;
 // Ignore deletions of never-cached items (e.g., private supplement tombstones), but keep food tombstones for existing IDs.
 let changed=false;
 await db.withExclusiveTransactionAsync(async t=>{
  const old=await row(t,c.kind,c.id);
  if(c.deleted&&!old&&!c.body&&!c.id.startsWith('tikwit:'))return;
  if(c.kind==='entry'&&c.body?.kind==='supplement')return;
  if(old&&old.updated>=c.updated)return;
  await write(t,{...c,body:c.deleted?null:c.body},false);changed=true;
 });return changed;
}
async function queueBatch(db,changes){
 if(!Array.isArray(changes)||!changes.length)return 0;
 let count=0;
 await db.withExclusiveTransactionAsync(async t=>{
  for(let c of changes){
   if(!accepted(c)||c.deleted)throw Error('Invalid shared change; nothing saved.');
   const old=await row(t,c.kind,c.id);
   // Append-only companion events; stable IDs avoid replay, including after sync or deletion.
   if(old)continue;
   await write(t,c,true);count++;
  }
 });
 return count;
}
function adapter(db){
 return {
 pending:()=>db.getAllAsync('SELECT kind,id,updated FROM shared WHERE pending=1 ORDER BY updated,id'),
 build:async c=>{const r=await row(db,c.kind,c.id);if(!r)throw Error('Queued record missing.');return {kind:r.kind,id:r.id,updated:r.updated,deleted:!!r.deleted,body:r.body?JSON.parse(r.body):null}},
 acknowledge:async list=>{await db.withExclusiveTransactionAsync(async t=>{for(const c of list)await t.runAsync('UPDATE shared SET pending=0 WHERE kind=? AND id=? AND updated=?',c.kind,c.id,c.updated)})},
 apply:c=>apply(db,c),cursor:async()=>Number(await readMeta(db,'cursor')||0),setCursor:n=>setMeta(db,'cursor',n)
 };
}
async function clearShared(db){await db.withExclusiveTransactionAsync(async t=>{await t.runAsync('DELETE FROM shared');await t.runAsync("DELETE FROM meta WHERE key IN ('vault','cursor','last','verified')")})}
module.exports={createDb,readMeta,setMeta,pending,snapshot,queueBatch,adapter,clearShared,apply};
