/* Portal/p5 public facade sketch. Controls use QoS 0, never retained or queued. */
'use strict';
const PREFIX='illutron-facade-dmx112-gd32f307-4universe-7c92e6b4a8134f60a9d2';
const EFFECTS=[
 {name:'Solid',id:9,icon:'<circle cx="12" cy="12" r="7" fill="currentColor" stroke="none"/>'},
 {name:'Flow',id:1,icon:'<path d="M3 6q3-3 6 0t6 0t6 0M3 12q3-3 6 0t6 0t6 0M3 18q3-3 6 0t6 0t6 0"/>'},
 {name:'Fire',id:0,icon:'<path d="M13 3c1 5 6 7 6 12a7 7 0 0 1-14 0c0-2 1-4 3-6 0 3 2 4 3 4 2-3 2-6 2-10Z"/>'},
 {name:'Chase',id:2,icon:'<path d="m12 5 7 7-7 7M4 5l7 7-7 7"/>'},
 {name:'Sparkle',id:5,icon:'<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5ZM20 2v4m-2-2h4"/>'},
 {name:'Pulse',id:4,icon:'<path d="M3 10v4m4-8v12m5-16v20m5-16v12m4-8v4"/>'},
 {name:'Rainbow',id:3,icon:'<path d="M3 20v-3a9 9 0 0 1 18 0v3M6 20v-3a6 6 0 0 1 12 0v3M9 20v-3a3 3 0 0 1 6 0v3"/>'},
 {name:'Lightning',id:7,icon:'<path d="m14 2-9 12h6l-1 8 9-12h-6Z"/>'},
 {name:'Moving Gradient',id:8,icon:'<path d="M4 5v14" opacity=".25"/><path d="M8 5v14" opacity=".5"/><path d="M12 5v14" opacity=".75"/><path d="M16 5v14m3-10 3 3-3 3"/>'}
];
let selectedEffect=9,automatic=false;
const $=id=>document.getElementById(id);
let client,lastState=0,mode='unknown',rgb=[255,100,20],selectedHue=22,selectedSaturation=.92;
const lastSent=new Map(),pendingSend=new Map();
const pendingEdits=new Map();
const EDIT_TIMEOUT_MS=2500;
let confirmedState=null,editTimer;
function clearEdits(){
 clearTimeout(editTimer);pendingEdits.clear();
 for(const entry of pendingSend.values())clearTimeout(entry.timer);
 pendingSend.clear();
}
function expireEdits(){
 const now=Date.now();
 for(const [field,edit] of pendingEdits)if(now>=edit.until)pendingEdits.delete(field);
 if(confirmedState)renderState(confirmedState);
 scheduleExpiry();
}
function scheduleExpiry(){
 clearTimeout(editTimer);
 if(pendingEdits.size)editTimer=setTimeout(expireEdits,Math.max(0,Math.min(...[...pendingEdits.values()].map(edit=>edit.until))-Date.now()));
}
function reconcile(field,value,state){
 const edit=pendingEdits.get(field);
 if(!edit)return value;
 const matches=JSON.stringify(edit.value)===JSON.stringify(value);
 // Scheduled colours are not acknowledgements of manual commands.
 if(!state.auto_active&&matches){pendingEdits.delete(field);return value;}
 if(Date.now()>=edit.until){pendingEdits.delete(field);return value;}
 return edit.value;
}
function renderState(state){
 mode=state.mode;
 if(artist()||mode==='mqtt'||mode===1)clearEdits();
 selectedEffect=reconcile('effect',state.effect,state);
 const color=reconcile('color',state.color,state);
 const brightness=reconcile('brightness',state.brightness,state);
 const speed=reconcile('speed',state.speed,state);
 automatic=!!state.auto_active&&!pendingEdits.size;
 rgb=automatic&&Array.isArray(state.auto_color)?state.auto_color:color;
 colourUI();effectUI();
 for(const [field,value] of [['brightness',automatic?(state.auto_on?255:0):brightness],['speed',speed]]){
  if(!Number.isInteger(value)||value<(field==='speed'?1:0)||value>(field==='brightness'?255:400))continue;
  $(field).value=value;sliderUI(field);
 }
 connection();scheduleExpiry();
}
function ready(){return !!client?.connected&&Date.now()-lastState<35000;}
function artist(){return mode==='artist'||mode==='raw'||mode===2||mode===3;}
function connection(){
 const live=ready(),custom=mode==='mqtt'||mode===1;
 $('controls').disabled=!live||artist()||custom;
 document.querySelector('.connection').classList.toggle('online',live);
 $('connection').textContent=live?'':client?.connected?'Waiting for facade':'Not connected';
 document.querySelector('.connection').setAttribute('aria-label',live?'Connected':client?.connected?'Waiting for facade':'Not connected');
 $('mode').textContent=artist()?'An artist is performing. Your controls will return afterwards.':custom?'A live animation is playing. Your controls will return when it ends.':!live?'Waiting for the facade.':'';
}
function effectUI(){
 const supported=EFFECTS.some(effect=>effect.id===selectedEffect);
 for(const button of $('effects').children)button.setAttribute('aria-pressed',String(!automatic&&+button.dataset.effect===selectedEffect));
 const fire=!automatic&&selectedEffect===0;
 $('colour-caption').textContent=fire?'Tint the flames':'Choose a colour';
 $('colour-hint').textContent=fire?'A subtle tint. Fire keeps its warm glow.':!automatic&&selectedEffect===1?'Your colour, flowing through deep blue.':!automatic&&!supported?'Choose a colour to switch to Solid.':'Make the night your own.';
 const calm=!automatic&&selectedEffect===9;
 $('speed').disabled=calm;
 document.querySelector('.energy').classList.toggle('inactive',calm);
 $('energy-description').textContent=calm?'':'Gentle ↔ Wild';
}
function sliderUI(field){
 const input=$(field),v=+input.value;
 input.style.setProperty('--fill',`${(v-input.min)/(input.max-input.min)*100}%`);
 if(field==='brightness')$('brightness-value').textContent=Math.round(v*100/255)+'%';
 else input.setAttribute('aria-valuetext',(v/100).toFixed(2)+'× speed');
}
function send(suffix,data){
 if(!ready()||$('controls').disabled)return;
 const field=suffix.slice('/set/'.length);
 const value=field==='color'?[data.r,data.g,data.b]:data;
 const edit={value,until:Date.now()+EDIT_TIMEOUT_MS};
 pendingEdits.set(field,edit);scheduleExpiry();
 const pending=pendingSend.get(suffix);if(pending)clearTimeout(pending.timer);
 pendingSend.delete(suffix);
 const publish=()=>{
  pendingSend.delete(suffix);
  if(!ready()||$('controls').disabled)return;
  lastSent.set(suffix,Date.now());
  client.publish(PREFIX+suffix,JSON.stringify(data),{qos:0,retain:false}).catch(()=>{
   if(pendingEdits.get(field)===edit)pendingEdits.delete(field);
   if(confirmedState)renderState(confirmedState);
   $('connection').textContent='Could not send. Please try again.';
  });
 };
 const wait=Math.max(0,60-(Date.now()-(lastSent.get(suffix)||0)));
 if(wait)pendingSend.set(suffix,{timer:setTimeout(publish,wait)});
 else publish();
}
function colourUI(){const hex='#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('');$('colour').value=hex;document.documentElement.style.setProperty('--chosen',hex);const max=Math.max(...rgb),min=Math.min(...rgb),d=max-min;selectedSaturation=max?d/max:0;if(d){let h=max===rgb[0]?(rgb[1]-rgb[2])/d:max===rgb[1]?2+(rgb[2]-rgb[0])/d:4+(rgb[0]-rgb[1])/d;selectedHue=(h*60+360)%360;}}
function updateColour(values){
 if($('controls').disabled)return;
 // A colour gesture exits the schedule using a predictable, colour-led effect.
 if(automatic||!EFFECTS.some(effect=>effect.id===selectedEffect)){selectedEffect=9;send('/set/effect',9);}
 automatic=false;rgb=values;colourUI();effectUI();send('/set/color',{r:rgb[0],g:rgb[1],b:rgb[2]});
}
EFFECTS.forEach(effect=>{
 const b=document.createElement('button');b.type='button';b.dataset.effect=effect.id;b.setAttribute('aria-label',effect.name);b.title=effect.name;
 b.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true">${effect.icon}</svg>`;
 b.setAttribute('aria-pressed','false');
 b.onclick=()=>{
  if($('controls').disabled)return;
  selectedEffect=effect.id;automatic=false;effectUI();
  send('/set/color',{r:rgb[0],g:rgb[1],b:rgb[2]});send('/set/effect',effect.id);
 };
 $('effects').append(b);
});
$('colour').oninput=e=>updateColour([1,3,5].map(i=>parseInt(e.target.value.slice(i,i+2),16)));
for(const field of ['brightness','speed']){
 $(field).oninput=e=>{sliderUI(field);send('/set/'+field,+e.target.value);};
 $(field).onchange=e=>{lastSent.delete('/set/'+field);send('/set/'+field,+e.target.value);};
}
function message({topic,message}){let state;try{state=JSON.parse(message);}catch{return;}if(topic===PREFIX+'/status'&&state.online===false){lastState=0;clearEdits();connection();return;}if(topic!==PREFIX+'/state'||!state||typeof state!=='object')return;if(!Number.isInteger(state.effect)||state.effect<0||state.effect>=10||!Array.isArray(state.color)||state.color.length!==3||!state.color.every(v=>Number.isInteger(v)&&v>=0&&v<=255))return;
lastState=Date.now();confirmedState=state;renderState(state);}
async function start(){client=new PortalMqtt({broker:'wss://public.cloud.shiftr.io',clientId:'facade-visitor-'+crypto.randomUUID(),options:{username:'public',password:'public',clean:true,reconnectPeriod:1500,connectTimeout:10000,queueQoSZero:false},onConnect:()=>{client.client.subscribe([PREFIX+'/state',PREFIX+'/status'],{qos:0});connection();},onDisconnect:()=>{lastState=0;clearEdits();connection();},onError:()=>{$('connection').textContent='Connection interrupted. Retrying…';},onMessage:message});try{await client.init();}catch{$('connection').textContent='Unable to connect yet. Retrying…';}}
new p5(p=>{let wheel;const size=360,radius=164; p.setup=()=>{p.createCanvas(size,size).parent('wheel');p.pixelDensity(Math.min(window.devicePixelRatio||1,2));p.frameRate(15);wheel=p.createGraphics(size,size);wheel.pixelDensity(1);wheel.loadPixels();
for(let y=0;y<size;y++)for(let x=0;x<size;x++){
 const dx=x-size/2,dy=y-size/2,r=Math.hypot(dx,dy),h=(Math.atan2(dy,dx)*180/Math.PI+360)%360,s=Math.min(1,r/radius),c=255*s,q=c*(1-Math.abs(h/60%2-1)),m=255-c;
 const parts=h<60?[c,q,0]:h<120?[q,c,0]:h<180?[0,c,q]:h<240?[0,q,c]:h<300?[q,0,c]:[c,0,q],index=4*(y*size+x);
 for(let k=0;k<3;k++)wheel.pixels[index+k]=parts[k]+m;
 wheel.pixels[index+3]=Math.max(0,Math.min(1,radius-r))*255;
}wheel.updatePixels(); };p.draw=()=>{p.clear();p.image(wheel,0,0);const angle=selectedHue*Math.PI/180,rad=selectedSaturation*radius;p.stroke(255);p.strokeWeight(4);p.fill(...rgb);p.circle(size/2+Math.cos(angle)*rad,size/2+Math.sin(angle)*rad,23);};function touch(){if($('controls').disabled)return;const dx=p.mouseX-size/2,dy=p.mouseY-size/2,dist=Math.hypot(dx,dy);if(dist>radius+8)return;const h=(Math.atan2(dy,dx)*180/Math.PI+360)%360,s=Math.min(1,dist/radius),c=255*s,x=c*(1-Math.abs(h/60%2-1)),m=255-c;const parts=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];updateColour(parts.map(v=>Math.round(v+m)));return false;}p.mousePressed=touch;p.mouseDragged=touch;p.touchStarted=touch;p.touchMoved=touch;});
colourUI();effectUI();sliderUI('speed');sliderUI('brightness');start();setInterval(connection,2000);
