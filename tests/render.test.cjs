const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
let els=new Map(),ls=new Map(),location={hash:'#today'},listeners={};
function el(s){if(!els.has(s))els.set(s,{innerHTML:'',textContent:'',value:'',classList:{add(){},remove(){}},addEventListener(){},showModal(){this.open=true},close(){this.open=false},click(){},style:{}});return els.get(s)}
let ctx=vm.createContext({console,Date,Math,Intl,JSON,Map,Set,Number,localStorage:{getItem:k=>ls.get(k),setItem:(k,v)=>ls.set(k,v)},document:{querySelector:el,createElement:()=>el('created'),body:{append(){}},addEventListener:(n,f)=>listeners[n]=f},location,window:{addEventListener(){},scrollTo(){}},setTimeout(){return 1},clearTimeout(){},setInterval(){},clearInterval(){},confirm:()=>true,prompt:()=> '1'});
for(let file of ['recipes.js','bridge.js','app.js'])vm.runInContext(fs.readFileSync('dist/'+file,'utf8'),ctx,{filename:file});
const run=code=>vm.runInContext(code,ctx);
assert.equal(run('recipes.length'),22);
for(const tab of ['today','recipes','pantry','grocery','journal','dev']){location.hash='#'+tab;run('render()');assert(el('#content').innerHTML.length>200,tab);console.log('PASS render '+tab)}
run('state.nj={pantry:[{id:"p",name:"Broccoli",unit:"g",qty:300,location:"Fridge"}],entries:[],shopping:[],importedAt:new Date().toISOString(),adjustments:{}}; addStock("Broccoli",-150,"g")');assert.equal(run('stock("Broccoli","g")'),150);run('addStock("Broccoli",150,"g")');assert.equal(run('stock("Broccoli","g")'),300);
location.hash='#journal';run('render()');assert(el('#content').innerHTML.includes('Broccoli'));assert(el('#content').innerHTML.includes('Live phone sync is not connected'));
location.hash='#today';run('render()');assert(el('#content').innerHTML.includes('Refresh ideas'));run('settings()');assert(el('#modal').innerHTML.includes('quickPref'));console.log('PASS recipes, imported stock adjustment, journal notice, quick mode preferences');
