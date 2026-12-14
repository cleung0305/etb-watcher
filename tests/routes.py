"""Run from repository root with python tests/routes.py (Playwright and Chromium)."""
from playwright.sync_api import sync_playwright

FIXTURE = """
<button class="dropdown-toggle">Post Types</button><input type=checkbox id=ptDROP>
<button class="dropdown-toggle">RON</button>
<div id="ron-btn-menu">
<input type=checkbox id=ronAll><input type=checkbox id=ronHND value=HND>
<input type=checkbox id=ronEZE value=EZE>
</div>
<button id=buttonSearch>Search</button>
<div class=list-infinite hidden>
  <div class=tradedetail-container tradeid=42><span class=type-value>Drop</span></div>
  <div class=tradedetail-action-row tradeid=42>
    <div class=detail-col-1><div class=report-details><b>JFK</b></div></div>
    <div class=ron-equip-details><span class=ron-equip-label>RON</span><b id=ron></b></div>
    <div class=tradedetail-action-bar><button id=row>Accept</button></div>
  </div>
</div>
<section id=modal hidden><h3>Are you sure?</h3>Any changes made to your schedule are final
<button id=confirmTrade disabled>Accept</button></section>
<script>
const routes = ['HND','HND','EZE','EZE'].map((destination,i) =>
  ({origin:'JFK',destination,maxStopovers:[2,1,1,2][i]}));
const settings = {enabled:true,autoAccept:true,intervalSeconds:0.2,routes:routes.slice(0,2)};
let clicks=0, alertMode=null, searches=0;
chrome.storage={local:{get:async()=>structuredClone(settings),set:async v=>Object.assign(settings,v)},
  onChanged:{addListener(){}}};
chrome.runtime={onMessage:{addListener(){}},sendMessage:async m=>{
  if(m.type==='ALERT_START') alertMode=m.mode;
  if(m.type==='STATUS') settings.status=m.status;
}};
let markup;
buttonSearch.onclick=()=>{
  searches++;
  settings.routes=routes;
  document.querySelector('.list-infinite').hidden=!ronEZE.checked;
  document.querySelector('.list-infinite').innerHTML=ronEZE.checked ? markup : '';
};
document.addEventListener('click', event=>{
  if(event.target.id !== 'row') return;
  modal.hidden=false;
  if(window.enable) setTimeout(()=>confirmTrade.disabled=false,300);
});
confirmTrade.onclick=()=>clicks++;
</script>
"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    for ron_text, enable, expected in [
        ("EZE/", True, "submitted"),
        ("HND/", True, "submitted"),
        ("MIA/DFW-EZE/", True, "submitted"),
        ("EZE/MIA-", True, None),
        ("ORD/MIA/DFW/EZE/", True, None),
        ("EZE-", True, "submitted"),
        ("MIA-EZE-", True, "submitted"),
        ("MIA-DFW-EZE-", True, "submitted"),
        ("EZE-", False, "manual"),
        ("EZE-MIA-", True, None),
        ("ORD-MIA-DFW-EZE-", True, None),
    ]:
        page = browser.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(e))
        page.set_default_timeout(9000)
        page.set_content(FIXTURE)
        page.evaluate("([text,enable])=>{ron.textContent=text; markup=ron.closest('.list-infinite').innerHTML; window.enable=enable}",
                      [ron_text, enable])
        page.add_script_tag(path="content.js")
        page.wait_for_function("searches >= 2 && ronEZE.checked && ronHND.checked")
        if expected:
            page.wait_for_function("alertMode !== null || settings.status.includes('parsed 1/1')")
            assert page.evaluate("alertMode !== null"), page.evaluate("settings.status")
            assert page.evaluate("alertMode") == expected
            assert page.evaluate("!settings.enabled")
            if not enable:
                assert "not clicked" in page.evaluate("settings.status")
        else:
            page.wait_for_function("settings.status.includes('parsed 1/1')")
            assert page.locator("#modal").is_hidden()
        assert page.evaluate("clicks") == int(expected == "submitted")
        assert not errors, errors
        print(ron_text, expected or "no match", "passed")
        page.close()
    browser.close()
