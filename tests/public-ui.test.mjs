import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/sketch.js',import.meta.url),'utf8');
function fixture(){
 let now=10000;
 const timers=new Map();let sequence=0;
 function element(){return {value:100,min:1,max:400,disabled:false,children:[],dataset:{},style:{setProperty(){}},classList:{toggle(){}},setAttribute(k,v){this[k]=v},append(b){this.children.push(b)}};}
 const elements=new Map();
 const get=id=>{if(!elements.has(id))elements.set(id,element());return elements.get(id)};
 const sent=[];
 class PortalMqtt{constructor(options){this.options=options;this.connected=true;this.client={subscribe(){}}}async init(){}async publish(topic,data){sent.push([topic,JSON.parse(data)])}}
 const context=vm.createContext({document:{getElementById:get,createElement:element,documentElement:element(),querySelector:get},PortalMqtt,crypto:{randomUUID:()=> 'test'},p5:function(){},Date:{now:()=>now},setInterval(){},setTimeout(fn,delay){const id=++sequence;timers.set(id,{fn,at:now+delay});return id},clearTimeout:id=>timers.delete(id)});
 const run=code=>vm.runInContext(code,context);
 run(source);
 const state={effect:9,color:[255,0,0],brightness:128,speed:100,mode:0,auto_active:false};
 function receive(patch={}){run(`message({topic:PREFIX+'/state',message:${JSON.stringify(JSON.stringify({...state,...patch}))}})`)}
 receive();
 return {get,run,receive,sent,advance(ms){now+=ms;for(const [id,timer] of [...timers])if(timer.at<=now){timers.delete(id);timer.fn()}},snapshot(){return JSON.parse(run('JSON.stringify({rgb,selectedEffect,automatic,pending:pendingEdits.size})'))}};
}
test('old colour echoes do not interrupt a drag; latest confirmation releases it',()=>{
 const f=fixture();f.run('updateColour([0,255,0])');f.advance(70);f.run('updateColour([0,0,255])');
 f.receive({color:[0,255,0]});assert.deepEqual(f.snapshot().rgb,[0,0,255]);
 f.receive({color:[0,0,255]});assert.equal(f.snapshot().pending,0);
 f.receive({color:[255,255,0]});assert.deepEqual(f.snapshot().rgb,[255,255,0]);
});
test('mode remains selected through partial colour acknowledgements',()=>{
 const f=fixture();f.get('effects').children[2].onclick();
 f.receive();assert.equal(f.snapshot().selectedEffect,0);
 f.receive({effect:0});assert.equal(f.snapshot().pending,0);
});
test('stale schedule updates do not restore automatic colour after a gesture',()=>{
 const f=fixture();const auto={mode:4,auto_active:true,auto_color:[20,30,40]};f.receive(auto);
 f.run('updateColour([0,0,255])');f.receive(auto);
 assert.equal(f.snapshot().automatic,false);assert.deepEqual(f.snapshot().rgb,[0,0,255]);
 f.receive({color:[0,0,255]});assert.equal(f.snapshot().pending,0);
});
test('sliders keep input through stale state, then resume shared updates',()=>{
 const f=fixture();f.get('brightness').value=200;f.get('brightness').oninput({target:{value:200}});
 f.receive();assert.equal(f.get('brightness').value,200);
 f.receive({brightness:200});assert.equal(f.snapshot().pending,0);
 f.receive({brightness:50});assert.equal(f.get('brightness').value,50);
});
test('unconfirmed changes expire even without another incoming message',()=>{
 const f=fixture();f.run('updateColour([0,0,255])');f.advance(2501);
 assert.deepEqual(f.snapshot().rgb,[255,0,0]);assert.equal(f.snapshot().pending,0);
});
test('artist takeover and disconnect cancel pending edits and delayed sends',()=>{
 for(const disconnect of [false,true]){
  const f=fixture();f.run('updateColour([0,255,0]);updateColour([0,0,255])');
  const count=f.sent.length;
  if(disconnect)f.run('client.connected=false;client.options.onDisconnect()');
  else f.receive({mode:2});
  f.advance(100);assert.equal(f.sent.length,count);assert.equal(f.snapshot().pending,0);assert.equal(f.get('controls').disabled,true);
 }
});
