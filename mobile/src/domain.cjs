// Compatible with NutriJournal pantry and diary ledger fields. No guessed unit conversions.
const ALLOWED=new Set(['entry','pantry','pantryMove','shopping','mealPlan']);
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const round=n=>Math.round(n*10)/10;
const norm=s=>String(s??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const unit=u=>u==='each'?'item':u;
const dateKey=(d=new Date())=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const validDay=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const key=(kind,id)=>kind+'\0'+id;
function accepted(c){
 if(!c||!ALLOWED.has(c.kind)||typeof c.id!=='string'||!c.id||c.id.length>1024||!Number.isSafeInteger(c.updated)||c.updated<=0)return false;
 if(c.deleted)return true;
 const b=c.body;if(!b||b.id!==c.id||!validDay(b.day))return false;
 if(c.kind==='entry')return b.kind!=='supplement'&&typeof b.name==='string'&&['manual','cronometer','summary'].includes(b.source);
 if(c.kind==='pantry')return typeof b.name==='string'&&['g','mL','item'].includes(b.unit);
 if(c.kind==='pantryMove')return typeof b.pantryId==='string'&&finite(b.delta);
 if(c.kind==='shopping')return typeof b.name==='string'&&['manual','store'].includes(b.type);
 return typeof b.name==='string'&&Array.isArray(b.items)&&Number.isInteger(b.portions);
}
function stockBalances(rows){
 const amounts=new Map();
 for(const m of rows.pantryMove||[])if(finite(m.delta))amounts.set(m.pantryId,(amounts.get(m.pantryId)||0)+Math.round(m.delta*10));
 for(const e of rows.entry||[]){const u=e.pantryUsage;if(!e.hidden&&u?.quantity>0&&finite(u.quantity))amounts.set(u.pantryId,(amounts.get(u.pantryId)||0)-Math.round(u.quantity*10))}
 return (rows.pantry||[]).map(p=>({...p,balance:(amounts.get(p.id)||0)/10,quantity:Math.max(0,(amounts.get(p.id)||0)/10)}));
}
const match=(stock,name,u)=>stock.unit===unit(u)&&[stock.name,...(stock.shoppingAliases||[])].some(n=>norm(n)===norm(name));
function plannedWithdrawals(recipe,portions,stocks){
 const remaining=new Map(stocks.map(s=>[s.id,s.quantity]));
 const selected=[],unmatched=[];
 for(const [name,amount,u] of recipe.ingredients){
   const need=round(amount*portions),matches=stocks.filter(s=>match(s,name,u)&&s.balance>=0);
   // Multiple items can be held in multiple locations; show each in review. No unit conversions.
   let left=need;
   for(const s of matches){let take=round(Math.min(left,remaining.get(s.id)||0));if(take>0){selected.push({pantryId:s.id,name:s.name,unit:s.unit,quantity:take,location:s.location});remaining.set(s.id,round(remaining.get(s.id)-take));left=round(left-take)}if(left<=0)break}
   if(left>0)unmatched.push({name,quantity:left,unit:u});
 }
 return {selected,unmatched};
}
function movementChanges({rows,recipe,portions,day,now=Date.now()}){
 if(!validDay(day)||!finite(portions)||portions<=0||portions>12)throw Error('Review portions first.');
 const w=plannedWithdrawals(recipe,portions,stockBalances(rows)),grouped=new Map();
 for(const x of w.selected){const old=grouped.get(x.pantryId);grouped.set(x.pantryId,{...x,quantity:round((old?.quantity||0)+x.quantity)})}
 return {...w,changes:[...grouped.values()].map(x=>{const id='tikwit:prep:'+day+':'+recipe.id+':'+x.pantryId;return {kind:'pantryMove',id,updated:now,deleted:false,body:{id,day,pantryId:x.pantryId,delta:-x.quantity,unit:x.unit,at:now,source:'TiKwit'}}})};
}
function entryChange({recipe,day,portions,rows,actual={},now=Date.now()}){
 if(!validDay(day)||!finite(portions)||portions<=0||portions>12)throw Error('Enter a valid portion count.');
 if((rows.entry||[]).some(e=>e.day===day&&e.source==='summary'))throw Error('NutriJournal has a daily-total entry for this date. Manage it in NutriJournal first.');
 const meal=recipe.slot==='Snack'?'Snacks':recipe.slot;
 const id='tikwit:eaten:'+day+':'+recipe.id;
 const similar=(rows.entry||[]).filter(e=>e.id!==id&&e.day===day&&e.meal===meal&&norm(e.name)===norm(recipe.name));
 if(similar.length)throw Error('A similar food is already logged in NutriJournal. Review it there before adding another.');
 const values=Object.fromEntries(['kcal','protein','carbs','fat','fiber'].map(k=>[k,finite(actual[k])&&actual[k]>=0?actual[k]:null]));
 return {kind:'entry',id,updated:now,deleted:false,body:{id,day,meal,name:recipe.name,source:'manual',time:'',amount:portions+' serving(s)',...values,pantryHandledByRecipe:true,origin:'TiKwit'}};
}
function groceryChange({name,day,store,now=Date.now()}){
 if(!name.trim()||!validDay(day))throw Error('Choose an ingredient.');
 const id='tikwit:shopping:'+day+':'+encodeURIComponent(norm(name));
 return {kind:'shopping',id,updated:now,deleted:false,body:{id,day,name:name.trim(),type:'manual',store:store==='Costco'?'Costco':'Grocery store',since:now,checked:false}};
}
function pantryChange({stock,delta,day,id,now=Date.now()}){
 if(!validDay(day)||!stock?.id||!finite(delta)||round(delta)===0||stock.balance+round(delta)<0)throw Error('Check stock and quantity. Not enough available.');
 const body={id,day,pantryId:stock.id,delta:round(delta),unit:stock.unit,at:now,source:'TiKwit'};
 if(delta>0)body.purchase={name:stock.name,location:stock.location,barcode:stock.barcode,shoppingAliases:stock.shoppingAliases};
 return {kind:'pantryMove',id,updated:now,deleted:false,body};
}
function freshStock({name,u,quantity,location,day,id,moveId,now=Date.now()}){
 if(!name.trim()||!['g','mL','item'].includes(u)||!finite(quantity)||quantity<=0||quantity>100000||!validDay(day))throw Error('Choose a valid item, unit and quantity.');
 const item={id,day,name:name.trim(),unit:u,location:['Pantry','Fridge','Freezer'].includes(location)?location:'Pantry',threshold:0};
 return [{kind:'pantry',id,updated:now,deleted:false,body:item},pantryChange({stock:{...item,balance:0},delta:quantity,day,id:moveId,now})];
}
function suggestions(recipes,day,stocks,quick=true,cuisine='Mixed',salt=0){
 return ['Breakfast','Lunch','Dinner','Snack'].map(slot=>{
 let list=recipes.filter(r=>r.slot===slot);const pref=list.filter(r=>r.cuisine.startsWith(cuisine));if(cuisine!=='Mixed'&&pref.length)list=pref;
 const easy=list.filter(r=>r.min<=25);if(quick&&easy.length)list=easy;
 const scored=list.map(r=>({r,coverage:r.ingredients.reduce((n,[name,q,u])=>n+Math.min(1,stocks.filter(s=>match(s,name,u)).reduce((a,s)=>a+s.quantity,0)/q),0)/r.ingredients.length})).sort((a,b)=>b.coverage-a.coverage);
 const pool=scored.filter(x=>x.coverage>=scored[0].coverage-.25);
 const hash=[...day+slot+salt].reduce((a,c)=>(Math.imul(a,31)+c.charCodeAt(0))>>>0,0);return pool[hash%pool.length].r;
 });
}
function groceries(recipes,servings,stocks){
 const m=new Map();for(const r of recipes)for(const [name,q,u,p] of r.ingredients){let k=norm(name)+'|'+u;let x=m.get(k)||{name,unit:u,need:0,price:p/q};x.need+=q*servings;m.set(k,x)}
 return [...m.values()].map(x=>{let have=stocks.filter(s=>match(s,x.name,x.unit)).reduce((a,s)=>a+s.quantity,0),missing=round(Math.max(0,x.need-have));return {...x,have,missing,cost:missing*x.price,store:/chicken|turkey|shrimp|salmon|broccoli|yogurt|eggs|berries|tuna/i.test(x.name)?'Costco':'Grocery store'}}).filter(x=>x.missing>0);
}
module.exports={ALLOWED,accepted,round,norm,unit,key,dateKey,validDay,stockBalances,plannedWithdrawals,movementChanges,entryChange,groceryChange,pantryChange,freshStock,suggestions,groceries};
function planChange(recipe,day,portions,now=Date.now()){
 if(!validDay(day)||!Number.isInteger(portions)||portions<1||portions>12)throw Error('Choose 1–12 meal-plan portions.');
 const id='tikwit:plan:'+day+':'+recipe.id;
 const items=recipe.ingredients.map(([name,q,u])=>({name,amount:q+' '+(u==='each'?'items':u),kcal:null,protein:null,carbs:null,fat:null,fiber:null}));
 return {kind:'mealPlan',id,updated:now,deleted:false,body:{id,day,name:recipe.name,items,portions,done:false}};
}
module.exports.planChange=planChange;
