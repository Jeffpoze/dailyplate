import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { getRandomBytes, randomUUID } from 'expo-crypto';
import { openDatabaseAsync } from 'expo-sqlite';
const relay=require('./relay.cjs'), store=require('./db.cjs'), D=require('./domain.cjs');
const URL=require('../app.json').expo.extra.syncUrl;
const SECRET='tikwit.nutrijournal.pairing.v1';
const blank=()=>Object.fromEntries([...D.ALLOWED].map(k=>[k,[]]));
const canonical=code=>{const val=String(code).trim();if(!/^NJ1-[A-Za-z0-9_-]{43}$/.test(val)||relay.pairingCode(relay.readPairingCode(val))!==val)throw Error('Enter the full pairing code shown inside NutriJournal.');return val};
const fetchTimed=async(url,opts)=>{const ctrl=new AbortController(),t=setTimeout(()=>ctrl.abort(),18000);try{return await fetch(url,{...opts,signal:ctrl.signal})}finally{clearTimeout(t)}};
export function useJournal(){
 const dbRef=useRef(null), keysRef=useRef(null), busyRef=useRef(false), alive=useRef(true);
 const [status,setStatus]=useState({loading:true,paired:false,verified:false,syncing:false,last:null,pending:0,error:null});
 const [rows,setRows]=useState(blank),[prefs,setPrefs]=useState({quick:true,cuisine:'Mixed',portions:1,plan:{}});
 const update=x=>{if(alive.current)setStatus(s=>({...s,...x}))};
 async function publish(){let db=dbRef.current;if(!db)return;let keys=keysRef.current;const marker=await store.readMeta(db,'vault');if(!keys||marker!==keys.vault){if(alive.current)setRows(blank());return}
 const snap=await store.snapshot(db),verified=!!await store.readMeta(db,'verified');
 if(alive.current)setRows(snap);update({paired:true,verified,pending:await store.pending(db),last:await store.readMeta(db,'last')});
 }
 async function syncInternal(){
  const db=dbRef.current,keys=keysRef.current;if(!db||!keys)return null;
  if(await store.readMeta(db,'vault')!==keys.vault)throw Error('Pairing mismatch. Disconnect this device before pairing again.');
  update({syncing:true,error:null});
  try{
    const result=await relay.runSync({url:URL,keys,store:store.adapter(db),randomBytes:getRandomBytes,fetchImpl:fetchTimed});
    const snap=await store.snapshot(db);if(Object.values(snap).some(items=>items.length))await store.setMeta(db,'verified',true);
    await store.setMeta(db,'last',result.at);await publish();return result;
  }catch(e){await publish().catch(()=>{});update({error:'Sync unavailable. Saved changes stay on this device and will retry.'});throw e}
  finally{update({syncing:false})}
 }
 async function exclusive(task){if(busyRef.current)throw Error('Sync or another change is in progress. Try again shortly.');busyRef.current=true;try{return await task()}finally{busyRef.current=false}}
 async function syncNow(){if(!keysRef.current||busyRef.current)return null;return exclusive(syncInternal)}
 useEffect(()=>{
  alive.current=true;let active=true;
  (async()=>{try{
   const db=await store.createDb(await openDatabaseAsync('tikwit-companion-v1.db'));if(!active)return;
   dbRef.current=db;const p=await store.readMeta(db,'prefs');if(p&&active)setPrefs(p);
   const secret=await SecureStore.getItemAsync(SECRET),marker=await store.readMeta(db,'vault');
   if(secret){const keys=relay.deriveKeys(relay.readPairingCode(canonical(secret)));if(marker!==keys.vault)throw Error('Pairing cache mismatch. Clear this device pairing to reconnect.');keysRef.current=keys;await publish();await syncNow().catch(()=>{})}
   else if(marker)update({paired:false,error:'Previous pairing cache is locked. Clear pairing before connecting another vault.'});
  }catch(e){update({error:e.message})}finally{update({loading:false})}})();
  const interval=setInterval(()=>{if(AppState.currentState==='active')syncNow().catch(()=>{})},60_000);
  const sub=AppState.addEventListener('change',state=>{if(state==='active')syncNow().catch(()=>{})});
  return()=>{active=false;alive.current=false;clearInterval(interval);sub.remove()};
 },[]);
 async function connect(input){return exclusive(async()=>{
   const code=canonical(input),keys=relay.deriveKeys(relay.readPairingCode(code)),db=dbRef.current;if(!db)throw Error('Database is still opening.');
   const marker=await store.readMeta(db,'vault');if(marker&&marker!==keys.vault)throw Error('Disconnect the old pairing first to avoid mixing journals.');
   if(keysRef.current&&keysRef.current.vault!==keys.vault)throw Error('Disconnect the old pairing first.');
   await store.setMeta(db,'vault',keys.vault);
   try{await SecureStore.setItemAsync(SECRET,code,{keychainAccessible:SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY})}catch(e){if(!marker)await store.clearShared(db);throw e}
   keysRef.current=keys;update({paired:true,verified:false,error:null});await publish();await syncInternal();
 })}
 async function disconnect(){return exclusive(async()=>{
   const db=dbRef.current;if(!db)return;if(await store.pending(db)>0)throw Error('Unsynced edits are waiting. Sync them before disconnecting.');
   await SecureStore.deleteItemAsync(SECRET);keysRef.current=null;await store.clearShared(db);if(alive.current)setRows(blank());update({paired:false,verified:false,pending:0,last:null,error:null});
 })}
 async function change(build){return exclusive(async()=>{
   const db=dbRef.current;if(!db||!keysRef.current||!await store.readMeta(db,'verified'))throw Error('Pair with your existing NutriJournal and successfully pull its records first.');
   // Fresh pull before shared mutations: do not use a stale balance for deductions.
   await syncInternal();
   const current=await store.snapshot(db);
   const changes=build(current);const count=await store.queueBatch(db,changes);await publish();
   if(count===0)return {queued:0,synced:true};
   try{await syncInternal();return {queued:count,synced:true}}catch{return {queued:count,synced:false}}
 })}
 async function updatePrefs(patch){setPrefs(p=>({...p,...patch}));
   const db=dbRef.current;if(db){const old=await store.readMeta(db,'prefs')||prefs;await store.setMeta(db,'prefs',{...old,...patch})}
 }
 return {rows,status,prefs,updatePrefs,connect,disconnect,syncNow,change,notify:msg=>update({error:msg})};
}
export const uid=randomUUID;
