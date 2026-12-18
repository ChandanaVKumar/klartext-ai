import {Room,RoomEvent} from '/client.js';
const el=id=>document.getElementById(id);
let room,timer,poll,endsAt,busy=false,stopToken='';
const selected=new URLSearchParams(location.search).get('context');
if(['letter','move','formation','vehicle'].includes(selected))el('context').value=selected;
async function refresh(){
 const state=await(await fetch('/status')).json();
 el('budget').textContent=`Local calls reserved: ${state.reservationsUsed}/${state.reservationsLimit}. ${state.secondsReserved} seconds reserved; provider balance unavailable.`;
 el('start').disabled=busy||(state.started&&!state.ended)||!state.configured||!el('consent').checked||state.reservationsUsed>=state.reservationsLimit;
 if(!state.configured)el('status').textContent='Companion is disabled or keys are missing. No call can start.';
 else if(!busy)el('status').textContent=state.started&&!state.ended?'A call is active in another tab. End it there before starting another.':'Ready. Nothing is being shared.';
 return state;
}
el('consent').onchange=refresh;
function controls(active){for(const id of ['stop','camera','screen'])el(id).disabled=!active;el('context').disabled=active;}
async function hide(){
 if(room)await Promise.allSettled([room.localParticipant.setCameraEnabled(false),room.localParticipant.setScreenShareEnabled(false)]);
 el('preview').srcObject=null;el('preview').hidden=true;el('hide').disabled=true;
}
let ending=false;
async function end(){
 if(ending)return; ending=true; busy=false;
 clearInterval(timer);clearInterval(poll);
 await hide();if(room)await room.disconnect().catch(()=>{});
 if(stopToken)await fetch('/stop',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:stopToken})}).catch(()=>{});
 stopToken='';
 busy=false;controls(false);el('status').textContent='Call ended. Audio and video stopped.';
 await refresh(); ending=false;
}
el('start').onclick=async()=>{
 if(busy||!el('consent').checked)return;
 busy=true;el('start').disabled=true;el('status').textContent='Waiting for microphone permission…';
 try{
  const permission=await navigator.mediaDevices.getUserMedia({audio:true});permission.getTracks().forEach(t=>t.stop());
  const result=await fetch('/start?context='+encodeURIComponent(el('context').value),{method:'POST'});
  const data=await result.json();if(!result.ok)throw Error(data.error||'Call unavailable');
  stopToken=data.stopToken;
  endsAt=Date.now()+data.maxSeconds*1000;
  timer=setInterval(()=>{const s=Math.max(0,Math.ceil((endsAt-Date.now())/1000));el('timer').textContent=`${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;if(!s)void end();},500);
  room=new Room();room.on(RoomEvent.TrackSubscribed,t=>{if(t.kind==='audio')el('audio').append(t.attach());});
  room.on(RoomEvent.Disconnected,()=>{if(busy)void end();});
  await room.connect(data.url,data.token);await room.startAudio();await room.localParticipant.setMicrophoneEnabled(true);controls(true);
  poll=setInterval(async()=>{try{const state=await refresh();el('status').textContent=state.status;el('caption').textContent=state.caption||'';if(state.ended)await end();}catch{}},1200);
 }catch(error){await end();el('status').textContent=error.message;}
};
async function share(kind){
 if(!room||!busy)return;
 if(!confirm('This sends the selected video to Mazed without local masking. Use a fictional or redacted letter and hide other personal information. Continue?'))return;
 try{
  await hide();
  const publication=kind==='camera'?await room.localParticipant.setCameraEnabled(true,{resolution:{width:1280,height:720,frameRate:5}}):await room.localParticipant.setScreenShareEnabled(true,{audio:false});
  if(publication?.track){el('preview').srcObject=new MediaStream([publication.track.mediaStreamTrack]);el('preview').hidden=false;el('hide').disabled=false;}
 }catch{el('status').textContent='Video was not shared. You can continue with audio.';}
}
el('camera').onclick=()=>share('camera');el('screen').onclick=()=>share('screen');el('hide').onclick=hide;el('stop').onclick=end;
addEventListener('pagehide',()=>{if(stopToken)navigator.sendBeacon('/stop',new Blob([JSON.stringify({token:stopToken})],{type:'application/json'}));room?.disconnect();});
void refresh();
