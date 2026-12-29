const {test}=require('node:test');const assert=require('node:assert/strict');const {DatabaseSync}=require('node:sqlite');const {randomBytes}=require('node:crypto');
const R=require('../src/relay.cjs'),S=require('../src/db.cjs'),D=require('../src/domain.cjs');
class DB{constructor(){this.d=new DatabaseSync(':memory:')}async execAsync(q){this.d.exec(q)}async getFirstAsync(q,...a){return this.d.prepare(q).get(...a)}async getAllAsync(q,...a){return this.d.prepare(q).all(...a)}async runAsync(q,...a){return this.d.prepare(q).run(...a)}async withExclusiveTransactionAsync(fn){this.d.exec('BEGIN');try{await fn(this);this.d.exec('COMMIT')}catch(e){this.d.exec('ROLLBACK');throw e}}}
function server(){let rev=0,items=new Map();return {items,fetch:async(url,opts)=>{const u=new URL(url);if(u.pathname==='/v1/push'){for(const i of JSON.parse(opts.body).items){if(!items.has(i.id)||items.get(i.id).updated<=i.updated)items.set(i.id,{...i,rev:++rev})}return {ok:true,json:async()=>({ok:true,rev})}}let since=+u.searchParams.get('since'),limit=+u.searchParams.get('limit'),result=[...items.values()].filter(i=>i.rev>since).sort((a,b)=>a.rev-b.rev).slice(0,limit);return {ok:true,json:async()=>({items:result,next:result.at(-1)?.rev??since,more:result.length===limit})}}}}
const day='2026-12-29',now=1000;const stock={id:'p1',day,name:'Broccoli',unit:'g',location:'Fridge',threshold:30};
const change=(kind,id,body,updated=now,deleted=false)=>({kind,id,body,updated,deleted});
const recipe={id:'bowl',name:'Chicken bowl',slot:'Lunch',ingredients:[['Broccoli',100,'g',1],['Eggs',2,'each',1]]};
test('real NutriJournal crypto protocol round-trip, filtered records, durable replay and tombstones',async()=>{
 const keys=R.deriveKeys(Buffer.alloc(32,17)),srv=server(),a=await S.createDb(new DB()),b=await S.createDb(new DB());
 const ingest=async c=>srv.fetch('https://fixture/v1/push',{body:JSON.stringify({items:[R.seal(keys,c,randomBytes(24))]})});
 await ingest(change('pantry','p1',stock));await ingest(change('pantryMove','m1',{id:'m1',day,pantryId:'p1',delta:500}));
 await ingest(change('entry','e1',{id:'e1',day,name:'Broccoli',source:'manual',meal:'Lunch',amount:'50 g',kcal:20,protein:2,pantryUsage:{pantryId:'p1',quantity:50}}));
 await ingest(change('dose','dose1',{id:'dose1',day,medication:'PRIVATE FIXTURE'}));await ingest(change('entry','supp1',{id:'supp1',day,name:'Supplement',kind:'supplement',source:'manual'}));
 const sync=db=>R.runSync({url:'https://fixture',keys,store:S.adapter(db),randomBytes,fetchImpl:srv.fetch});
 await sync(a);assert.equal(D.stockBalances(await S.snapshot(a))[0].quantity,450);assert.equal((await S.snapshot(a)).entry.length,1);assert.equal((await a.getAllAsync('SELECT * FROM shared')).length,3);
 let snap=await S.snapshot(a);let mv=D.movementChanges({rows:snap,recipe,portions:1,day,now:2000});assert.equal(mv.selected[0].quantity,100);assert.equal(mv.unmatched.length,1);
 await S.queueBatch(a,mv.changes);let entry=D.entryChange({recipe,day,portions:1.5,rows:snap,now:2001});await S.queueBatch(a,[entry]);assert.equal(await S.pending(a),2);assert.equal(await S.queueBatch(a,[entry]),0);
 await sync(a);await sync(b);assert.equal(await S.pending(a),0);assert.equal(D.stockBalances(await S.snapshot(b))[0].quantity,350);assert.equal((await S.snapshot(b)).entry.find(e=>e.id===entry.id).kcal,null);assert.equal((await S.snapshot(b)).entry.find(e=>e.id===entry.id).amount,'1.5 serving(s)');
 await ingest(change('entry',entry.id,null,3000,true));await sync(a);assert(!(await S.snapshot(a)).entry.some(e=>e.id===entry.id));assert.equal(await S.queueBatch(a,[entry]),0);
 assert(!JSON.stringify([...srv.items.values()]).includes('Chicken bowl'));assert(!JSON.stringify(await a.getAllAsync('SELECT * FROM shared')).includes('PRIVATE FIXTURE'));
});
test('exact units only, conflicts, stable ids and positive pantry adjustment',()=>{
 const rows={pantry:[stock],pantryMove:[{pantryId:'p1',delta:50}],entry:[]};
 assert.equal(D.plannedWithdrawals(recipe,1,D.stockBalances(rows)).selected[0].quantity,50);
 assert.throws(()=>D.pantryChange({stock:{...stock,balance:50},delta:-51,day,id:'test'}));
 assert.throws(()=>D.entryChange({recipe,day,portions:1,rows:{entry:[{day,source:'summary'}]}}));
 assert.throws(()=>D.entryChange({recipe,day,portions:1,rows:{entry:[{day,source:'manual',name:'Chicken bowl',meal:'Lunch',id:'n'}]}}));
 const fresh=D.freshStock({name:'Eggs',u:'item',quantity:12,location:'Fridge',day,id:'egg',moveId:'restock'});assert.equal(fresh.length,2);assert.equal(fresh[1].body.delta,12);
 const g=D.groceryChange({name:'Eggs',day,store:'Costco'});assert.equal(g.body.type,'manual');assert.equal(g.body.store,'Costco');
});
test('offline pending queue survives failed relay and duplicate retries',async()=>{
 const db=await S.createDb(new DB());const item=D.groceryChange({name:'Eggs',day,store:'Costco'});await S.queueBatch(db,[item]);let keys=R.deriveKeys(Buffer.alloc(32,22));await assert.rejects(R.runSync({url:'https://fixture',keys,store:S.adapter(db),randomBytes,fetchImpl:async()=>{throw Error('offline')}}));assert.equal(await S.pending(db),1);
 const srv=server();await R.runSync({url:'https://fixture',keys,store:S.adapter(db),randomBytes,fetchImpl:srv.fetch});assert.equal(await S.pending(db),0);assert.equal(await S.queueBatch(db,[item]),0);assert.equal(srv.items.size,1);
});
