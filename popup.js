const $=id=>document.getElementById(id);
const api=globalThis.browser || globalThis.chrome;
const explain=e=>String(e?.message||e||'Unknown error');
let starting=false;
async function render(){
 try {
  const s=await api.storage.local.get(['enabled','status']);
  $('status').textContent=`${s.enabled?'Running':'Stopped'} · ${s.status||'Idle'}`;
  $('start').disabled=starting||!!s.enabled;
 }catch(e){$('status').textContent='Storage error: '+explain(e);$('start').disabled=starting;}
}
async function inject(tabId){
 if(api.scripting?.executeScript){await api.scripting.executeScript({target:{tabId},files:['content.js']});return;}
 if(api.tabs?.executeScript){await api.tabs.executeScript(tabId,{file:'content.js'});return;}
 throw Error('No supported injection API. Check Safari version and extension permissions.');
}
$('start').addEventListener('click',async()=>{
 if(starting)return;
 starting=true;
 $('start').disabled=true;
 const phase=async status=>{await api.storage.local.set({status});$('status').textContent=status;};
 try{
  // Query the tab before any storage writes so Chrome can request host
  // permission while the Start button's user activation is still available.
  const tabs=await api.tabs.query({active:true,currentWindow:true});
  const tab=tabs?.[0];
  if(!tab?.id)throw Error('No active tab. Keep ETB selected when starting.');
  if(!tab.url?.startsWith('https://'))throw Error('Cannot read HTTPS ETB tab URL. Grant Safari website access for ETB.');
  const origin=new URL(tab.url).origin;
  // Do not call window.confirm() inside Safari extension popups: it can close the popup
  // and invalidate the async startup sequence. User grants access in Safari settings.
  const permission={origins:[`${origin}/*`]};
  if(api.permissions?.contains){
   const granted=await api.permissions.contains(permission);
   if(!granted){
    // Chrome requires an explicit optional host-permission request.
    // Safari grants website access through its Extensions settings.
    const isChrome=/\b(?:Chrome|Chromium|CriOS)\//.test(navigator.userAgent) &&
      !/\b(?:Edg|OPR)\//.test(navigator.userAgent);
    if(isChrome && api.permissions.request){
     const allowed=await api.permissions.request(permission);
     if(!allowed)throw Error(`Chrome site access was denied for ${origin}.`);
    }else{
     throw Error(`ETB website access is not granted for ${origin}. Enable it in Safari → Settings → Extensions → ETB Route Watcher.`);
    }
   }
  }
  await api.storage.local.set({enabled:true,stoppedAfterAccept:false,tabId:tab.id,siteOrigin:origin,status:'Starting: injecting watcher'});
  await inject(tab.id);
  const latest=await api.storage.local.get(['enabled','status']);
  // Do not overwrite an error, stop, or match status emitted by the content script.
  if(latest.enabled && latest.status==='Starting: injecting watcher')await phase('Running: watcher initialized');
 }catch(e){
  await api.storage.local.set({enabled:false,status:'Start failed: '+explain(e)});
 }finally{starting=false;await render();}
});
$('ack').addEventListener('click',async()=>{try{await api.runtime.sendMessage({type:'ALERT_ACK'});}catch(e){$('status').textContent='Silence failed: '+explain(e);}await render();});
$('stop').addEventListener('click',async()=>{
 $('stop').disabled=true;
 try{
  const {tabId}=await api.storage.local.get('tabId');
  await api.storage.local.set({enabled:false,status:'Stopped by user'});
  if(tabId){
   try{await api.tabs.sendMessage(tabId,{type:'STOP'});}
   catch(_){} // The tab may have navigated or been closed.
  }
 }catch(e){$('status').textContent='Stop failed: '+explain(e);}
 finally{$('stop').disabled=false;await render();}
});
api.storage.onChanged.addListener(()=>{if(!starting)render();});
render();
