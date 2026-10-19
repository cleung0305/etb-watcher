let context=null,timer=null,starting=false;
const $=id=>document.getElementById(id);
const setStatus=message=>{$('soundStatus').textContent=message;};

function playPattern(){
  if(!context || context.state!=='running')return;
  const now=context.currentTime;
  const frequencies=window.currentAlert?.mode==='submitted'?[523,659,784]:[880,660,880];
  frequencies.forEach((frequency,i)=>{
    const osc=context.createOscillator(),gain=context.createGain();
    osc.type='sine';
    osc.frequency.value=frequency;
    const start=now+i*0.22;
    gain.gain.setValueAtTime(0.0001,start);
    gain.gain.exponentialRampToValueAtTime(0.15,start+0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001,start+0.18);
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(start);
    osc.stop(start+0.19);
  });
}
function beginRepeating(){
  if(timer || !context || context.state!=='running')return;
  playPattern();
  timer=setInterval(playPattern,1800);
  setStatus('Repeating alert tone is playing.');
}
async function sound(){
  if(starting)return;
  starting=true;
  try{
    if(!context){
      const AudioContextClass=window.AudioContext||window.webkitAudioContext;
      if(!AudioContextClass)throw Error('Web Audio is unavailable in this Safari version.');
      context=new AudioContextClass();
      context.onstatechange=()=>{
        if(context?.state==='running')beginRepeating();
        else if(context?.state==='suspended' && !timer)
          setStatus('Safari paused audio. Click “Start / resume sound”.');
      };
    }
    if(context.state==='running'){beginRepeating();return;}
    setStatus('Safari is waiting for audio permission. Click “Start / resume sound” if it stays here.');
    // Safari may leave resume() pending until a user gesture. Do not await it:
    // an unresolved promise previously kept the UI at "Starting audible alert…".
    Promise.resolve(context.resume()).then(()=>{
      if(context?.state==='running')beginRepeating();
      else setStatus('Audio is still blocked. Click “Start / resume sound”.');
    }).catch(e=>setStatus('Audio could not start: '+(e?.message||String(e))));
  }catch(e){
    setStatus('Audio could not start: '+(e?.message||String(e)));
  }finally{starting=false;}
}
async function silence(){
  clearInterval(timer);timer=null;
  const old=context;context=null;
  if(old){old.onstatechange=null;try{await old.close();}catch(_){}}
}
async function render(){
  try{
    const {alertActive,alert}=await chrome.storage.local.get(['alertActive','alert']);
    if(!alertActive || !alert){
      await silence();
      $('heading').textContent='Alert acknowledged';
      $('summary').textContent='No active ETB alert.';
      $('sound').disabled=true;
      setStatus('Alert is inactive; sound stopped.');
      return false;
    }
    window.currentAlert=alert;
    $('heading').textContent=alert.mode==='submitted'?'Final Accept clicked — verify on ETB':'Matching Drop — manual confirmation required';
    $('summary').textContent=alert.summary||'ETB match found';
    $('instruction').textContent=alert.mode==='submitted'
      ?'The final Accept was clicked. This does not confirm ETB accepted the transaction. Check the redirected ETB page.'
      :'The first Accept was clicked. The confirmation modal is open and the final Accept was NOT clicked. Return to ETB to decide.';
    $('sound').disabled=false;
    return true;
  }catch(e){
    $('heading').textContent='ETB alert';
    setStatus('Could not load alert details: '+(e?.message||String(e)));
    return false;
  }
}
$('sound').addEventListener('click',sound);
$('ack').addEventListener('click',async()=>{
  try{
    const result=await chrome.runtime.sendMessage({type:'ALERT_ACK'});
    if(result?.ok===false)throw Error(result.error||'Acknowledgement failed');
    await render();
  }catch(e){setStatus('Could not acknowledge alert: '+(e?.message||String(e)));}
});
$('etb').addEventListener('click',async()=>{
  try{
    const {tabId}=await chrome.storage.local.get('tabId');
    if(tabId)await chrome.tabs.update(tabId,{active:true});
  }catch(e){setStatus('Could not switch to ETB: '+(e?.message||String(e)));}
});
chrome.storage.onChanged.addListener(changes=>{
  if(changes.alertActive || changes.alert)render();
});
setStatus('Loading alert details…');
render().then(active=>{
  if(active){
    setStatus('Attempting sound. Safari may require clicking “Start / resume sound”.');
    sound();
  }
});
