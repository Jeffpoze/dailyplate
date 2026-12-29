/* NutriJournal format-3 exchange, based on its actual backup.js, pantry.js and shopping.js.
   No network calls; no medication, health samples, notes, doses or encrypted vault secrets retained. */
(function(root){
'use strict';
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const validN=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
const amount=(name,n,u)=>u==='each'?n+' items':n+' '+u;
const clone=x=>JSON.parse(JSON.stringify(x));
function readBackup(data){
  if(!data||data.app!=='nutrition-journal'||!Number.isInteger(data.format)||data.format<1||data.format>3||!Array.isArray(data.entries))throw Error('Choose a supported NutriJournal backup (format 1–3).');
  const arr=k=>Array.isArray(data[k])?data[k]:[];
  if(data.entries.some(e=>!e||typeof e.id!=='string'||!validDate(e.day)||typeof e.name!=='string'))throw Error('Unreadable food records. Nothing imported.');
  if(arr('pantry').some(x=>!x||typeof x.id!=='string'||typeof x.name!=='string'||!['g','mL','item'].includes(x.unit)))throw Error('Unreadable pantry records.');
  const balances=new Map();
  for(const m of arr('pantryMoves'))if(typeof m?.pantryId==='string'&&Number.isFinite(m.delta))balances.set(m.pantryId,(balances.get(m.pantryId)||0)+Math.round(m.delta*10));
  for(const e of data.entries){const u=e.pantryUsage;if(!e.hidden&&u?.quantity>0&&Number.isFinite(u.quantity))balances.set(u.pantryId,(balances.get(u.pantryId)||0)-Math.round(u.quantity*10))}
  const pantry=arr('pantry').filter(x=>!x.hidden).map(x=>({id:x.id,name:x.name,unit:x.unit==='item'?'each':x.unit,qty:Math.max(0,(balances.get(x.id)||0)/10),location:typeof x.location==='string'?x.location:'Pantry',threshold:validN(x.threshold)?x.threshold:0})).filter(x=>x.qty>0);
  const entries=data.entries.filter(e=>!e.hidden&&e.kind!=='supplement'&&e.source!=='summary').map(e=>({id:e.id,day:e.day,name:e.name,meal:typeof e.meal==='string'?e.meal:'',amount:typeof e.amount==='string'?e.amount:'',kcal:validN(e.kcal)?e.kcal:null,protein:validN(e.protein)?e.protein:null,carbs:validN(e.carbs)?e.carbs:null,fat:validN(e.fat)?e.fat:null}));
  const shopping=arr('shopping').filter(x=>x?.type==='manual'&&!x.checked&&typeof x.name==='string'&&typeof x.id==='string').map(x=>({id:x.id,name:x.name,store:x.store==='Costco'?'Costco':'Grocery store'}));
  return {exportedAt:typeof data.exportedAt==='string'?data.exportedAt:null,importedAt:new Date().toISOString(),pantry,entries,shopping};
}
function buildBackup({date,recipes=[],servings=1,shopping=[],consumed=[]}){
  if(!validDate(date)||!Number.isInteger(servings)||servings<1||servings>12)throw Error('Invalid date or servings.');
  const mealPlans=recipes.map(r=>({id:'tikwit:plan:'+date+':'+r.id,day:date,name:r.name,items:r.ingredients.map(([name,n,u])=>({name,amount:amount(name,n,u),kcal:null,protein:null,carbs:null,fat:null,fiber:null})),portions:servings,done:false}));
  const records=[...new Map(shopping.map(x=>[x.name.toLowerCase().trim(),x])).values()].map(x=>({id:'tikwit:shopping:'+date+':'+encodeURIComponent(x.name.toLowerCase().trim()),day:date,name:x.name,type:'manual',store:x.store==='Costco'?'Costco':'Grocery store',since:Date.now()}));
  const entries=consumed.filter(x=>x.confirmedConsumed===true&&validDate(x.date)&&typeof x.id==='string').map(x=>({id:'tikwit:eaten:'+x.id,day:x.date,meal:x.slot==='Snack'?'Snack':x.slot,name:x.name,source:'manual',time:'',amount:String(x.consumedServings||x.servings)+' serving(s)',kcal:null,protein:null,carbs:null,fat:null,fiber:null,hidden:false,pantryHandledByRecipe:true}));
  return {app:'nutrition-journal',format:3,appVersion:'TiKwit 0.2',schemaVersion:1,exportedAt:new Date().toISOString(),entries,favorites:[],settings:{},workouts:[],doses:[],health:[],meals:[],drinks:[],notes:[],scans:[],pantry:[],pantryMoves:[],shopping:records,mealPlans};
}
const api={readBackup,buildBackup};if(typeof module!=='undefined')module.exports=api;else root.NutriBridge=api;
})(typeof window==='undefined'?globalThis:window);
