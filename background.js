const DEFAULTS = {routes:[{origin:'JFK',destination:'HND',maxStopovers:0},{origin:'LGA',destination:'ORD',maxStopovers:2}],intervalSeconds:15,autoAccept:false,enabled:false,stoppedAfterAccept:false,tabId:null,siteOrigin:'',status:'Not started',alertActive:false};
const ALERT_ALARM='etb-attention-repeat';
chrome.runtime.onInstalled.addListener(async()=>{
  const current=await chrome.storage.local.get(null);
  await chrome.storage.local.set(Object.fromEntries(Object.entries(DEFAULTS).filter(([key])=>current[key]===undefined)));
});
async function pushAlert(mode,summary){
  await chrome.notifications.create('etb-attention-'+Date.now(),{
    type:'basic',iconUrl:'icon128.png',
    title:mode==='submitted'?'ETB final Accept clicked — verify outcome':'ETB match — manual confirmation needed',
    message:summary+' • Open the ETB tab and acknowledge the alert.',priority:2,requireInteraction:true
  });
}
async function startAlert(mode,summary){
  const alert={mode,summary,startedAt:Date.now()};
  // Opening the alert tab is the critical action. Don't allow an unsupported
  // Safari alarms/notifications API to prevent the tab from opening.
  await chrome.storage.local.set({alertActive:true,alert});
  // In-page alert UI/audio is owned by ETB's content script.
  // Do not create a separate alert tab.
  // Optional delivery channels should never abort the successfully opened tab.
  try { await chrome.alarms.clear(ALERT_ALARM); await chrome.alarms.create(ALERT_ALARM,{periodInMinutes:0.5}); }
  catch(e){ await chrome.storage.local.set({alertAlarmError:String(e?.message||e)}); }
  try { await pushAlert(mode,summary); }
  catch(e){ await chrome.storage.local.set({alertNotificationError:String(e?.message||e)}); }
}
async function acknowledge(){
  await chrome.storage.local.set({alertActive:false});
  try { await chrome.alarms.clear(ALERT_ALARM); } catch(_) {}
}
chrome.alarms.onAlarm.addListener(async alarm=>{
  if(alarm.name!==ALERT_ALARM)return;
  const {alertActive,alert}=await chrome.storage.local.get(['alertActive','alert']);
  if(alertActive && alert)await pushAlert(alert.mode,alert.summary);
});
chrome.runtime.onMessage.addListener((m,sender,respond)=>{
  (async()=>{
    if(m.type==='NOTIFY')await chrome.notifications.create({type:'basic',iconUrl:'icon128.png',title:m.title||'ETB Route Watcher',message:m.message||''});
    if(m.type==='STATUS' && sender.tab?.id)await chrome.storage.local.set({status:m.status});
    if(m.type==='ALERT_START')await startAlert(m.mode,m.summary);
    if(m.type==='ALERT_ACK')await acknowledge();
    respond({ok:true});
  })().catch(e=>respond({ok:false,error:String(e)}));
  return true;
});
