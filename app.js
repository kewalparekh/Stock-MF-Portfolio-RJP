// Authentication is enforced by Vercel serverless endpoints. The browser never stores the password.
async function checkSession(){
  try{
    const r=await fetch('/api/session',{credentials:'same-origin',cache:'no-store'});
    return r.ok && (await r.json()).authenticated===true;
  }catch{return false}
}
function showLogin(show){
  document.getElementById('loginScreen').hidden=!show;
  document.getElementById('appHeader').hidden=show;
  document.getElementById('appMain').hidden=show;
  document.querySelector('.bottom-nav').hidden=show;
  document.body.classList.toggle('auth-locked',show);
}
document.getElementById('loginForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const error=document.getElementById('loginError');
  const button=e.currentTarget.querySelector('button[type="submit"]');
  error.textContent='';button.disabled=true;button.textContent='Signing in…';
  try{
    const r=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({password:document.getElementById('loginPassword').value})});
    const data=await r.json().catch(()=>({}));
    if(!r.ok) throw new Error(data.error||'Unable to sign in.');
    document.getElementById('loginPassword').value='';
    showLogin(false);
  }catch(err){error.textContent=err.message||'Sign-in failed.'}
  finally{button.disabled=false;button.textContent='Sign in'}
});
document.getElementById('logoutBtn').addEventListener('click',async()=>{
  await fetch('/api/logout',{method:'POST',credentials:'same-origin'});
  showLogin(true);
});
(async()=>{const authenticated=await checkSession();showLogin(!authenticated);if(authenticated)await loadFromSheets()})();
async function loadFromSheets(){
  const label=document.getElementById("updatedLabel");
  try{
    label.textContent="Loading Google Sheets…";
    const response=await fetch("/api/holdings",{credentials:"same-origin",cache:"no-store"});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.error||"Could not load Google Sheets data.");
    if(!Array.isArray(data.holdings))throw new Error("Unexpected response from Google Sheets.");
    holdings=data.holdings;
    $("heroNote").textContent="Live portfolio · Google Sheets with market prices";
    localStorage.setItem(STORAGE_KEY,JSON.stringify(holdings));
    render();
    label.textContent="Google Sheets · Synced";
    toast("Holdings loaded from Google Sheets");
  }catch(error){
    label.textContent="Google Sheets not connected · Showing saved data";
    console.error("Google Sheets load failed:",error);
    toast("Could not load Google Sheets. Your saved dashboard is unchanged.");
  }
}

const STORAGE_KEY = "indian-investment-tracker-v1";
const sampleHoldings = [
 {id:"s1",type:"stock",name:"Reliance Industries",symbol:"RELIANCE",qty:20,buy:1280,price:1450,daily:1.85,weekly:3.2},
 {id:"s2",type:"stock",name:"HDFC Bank",symbol:"HDFCBANK",qty:40,buy:1720,price:1800,daily:-1.25,weekly:0.8},
 {id:"s3",type:"stock",name:"Tata Consultancy Services",symbol:"TCS",qty:15,buy:3650,price:3900,daily:0.8,weekly:2.1},
 {id:"s4",type:"stock",name:"Infosys",symbol:"INFY",qty:25,buy:1420,price:1510,daily:-0.35,weekly:-1.1},
 {id:"f1",type:"fund",name:"HDFC Flexi Cap Fund",symbol:"Direct Growth",qty:2500,buy:180,price:210,daily:0.42,weekly:1.35},
 {id:"f2",type:"fund",name:"SBI Small Cap Fund",symbol:"Direct Growth",qty:3000,buy:145,price:178,daily:0.65,weekly:2.4}
];
let holdings = loadHoldings();
let activeTab = "stocks";
let deferredInstallPrompt = null;
const $ = id => document.getElementById(id);
const money = n => new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(Number(n)||0);
const pct = n => `${Number(n)>=0?"+":""}${Number(n).toFixed(2)}%`;
const moveText = (h, ref, p) => {
  if (!(ref > 0)) return "—";
  const v = Number(h.qty) * (Number(h.price) - ref);
  return `${v >= 0 ? "+" : ""}${money(v)}`;
};
const value = h => h.qty*h.price;
const invested = h => h.qty*h.buy;
const gain = h => value(h)-invested(h);
function loadHoldings(){try{const x=JSON.parse(localStorage.getItem(STORAGE_KEY));return Array.isArray(x)?x:structuredClone(sampleHoldings)}catch{return structuredClone(sampleHoldings)}}
async function save(){
 localStorage.setItem(STORAGE_KEY,JSON.stringify(holdings));render();
 const label=$("updatedLabel");label.textContent="Saving to Google Sheets…";
 try{
  const response=await fetch("/api/holdings",{method:"PUT",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({holdings})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||"Could not save to Google Sheets.");
  label.textContent="Google Sheets · Synced";return true;
 }catch(error){label.textContent="Google Sheets · Sync failed";toast(error.message||"Sync failed. Your changes remain in this browser.");return false}
}
function toast(msg){const el=$("toast");el.textContent=msg;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2400)}
// Rupee move for one holding: exact when the reference price is known, otherwise derived from the % change.
function moveValue(h,ref,p){const q=Number(h.qty)||0,price=Number(h.price)||0;if(ref>0)return q*(price-ref);const v=q*price,r=Number(p)||0;return r>-100?v-v/(1+r/100):0}
let snapView="all";
function snapshotStats(view){
 const list=holdings.filter(h=>view==="all"||h.type===view);
 const current=list.reduce((s,h)=>s+value(h),0);
 const sum=(type,key,ref)=>list.filter(h=>!type||h.type===type).reduce((s,h)=>s+moveValue(h,h[ref],h[key]),0);
 const today=sum(null,"daily","dayRef"),week=sum(null,"weekly","weekRef");
 return {list,current,today,week,
  todayStocks:sum("stock","daily","dayRef"),todayFunds:sum("fund","daily","dayRef"),
  weekStocks:sum("stock","weekly","weekRef"),weekFunds:sum("fund","weekly","weekRef"),
  todayPct:current-today?today/(current-today)*100:0,weekPct:current-week?week/(current-week)*100:0}
}
const signedMoney=n=>(n>=0?"+":"")+money(n);
function latestFundNavDate(){const d=holdings.filter(h=>h.type==="fund"&&h.navDate).map(h=>h.navDate);return d.length?d[0]:""}
function renderSnapshot(){
 const st=snapshotStats(snapView);
 $("snapshotTitle").textContent=snapView==="all"?"Portfolio performance":snapView==="stock"?"Stock performance":"Mutual fund performance";
 document.querySelectorAll("[data-snap]").forEach(b=>b.classList.toggle("active",b.dataset.snap===snapView));
 const split=(s,f)=>snapView==="all"?` · Stocks ${signedMoney(s)} · Funds ${signedMoney(f)}`:"";
 $("todayChange").textContent=signedMoney(st.today);$("todayChange").className="metric-value "+(st.today>=0?"positive":"negative");
 $("todayPct").textContent=pct(st.todayPct)+split(st.todayStocks,st.todayFunds);
 $("weekChange").textContent=signedMoney(st.week);$("weekChange").className="metric-value "+(st.week>=0?"positive":"negative");
 $("weekPct").textContent=pct(st.weekPct)+split(st.weekStocks,st.weekFunds);
 const navDate=snapView!=="stock"?latestFundNavDate():"";
 $("snapshotNote").textContent=snapView==="stock"?"":`Mutual funds use the latest published NAV${navDate?` (${navDate})`:""}; today's change is the move on that NAV day.`;
 const sorted=[...st.list].sort((a,b)=>b.daily-a.daily),top=sorted[0],low=sorted[sorted.length-1];
 const label=h=>h.type==="stock"&&h.symbol?`${h.name} (${h.symbol})`:h.name;
 const none=snapView==="fund"?"No mutual funds added":snapView==="stock"?"No stocks added":"No holdings added";
 $("topGainer").textContent=top?label(top):none;$("topGainerPct").textContent=top?pct(top.daily):"—";
 $("topLoser").textContent=low?label(low):none;$("topLoserPct").textContent=low?pct(low.daily):"—";
}
document.querySelectorAll("[data-snap]").forEach(b=>b.addEventListener("click",()=>{snapView=b.dataset.snap;renderSnapshot()}));
function render(){
 const stocks=holdings.filter(h=>h.type==="stock"),funds=holdings.filter(h=>h.type==="fund");
 const stockValue=stocks.reduce((s,h)=>s+value(h),0),fundValue=funds.reduce((s,h)=>s+value(h),0);
 $("totalValue").textContent=money(stockValue+fundValue);$("heroStocks").textContent=money(stockValue);$("heroFunds").textContent=money(fundValue);
 renderSnapshot();
 $("stockCount").textContent=stocks.length;$("fundCount").textContent=funds.length;
 $("todayLabel").textContent=new Intl.DateTimeFormat("en-IN",{day:"numeric",month:"short",year:"numeric"}).format(new Date());
 const list=activeTab==="all"?holdings:holdings.filter(h=>h.type===(activeTab==="stocks"?"stock":"fund"));
 const total=list.reduce((s,h)=>s+value(h),0);
 $("sectionSummary").innerHTML=`<span>${activeTab==="all"?"All holdings":activeTab==="stocks"?"Stocks portfolio":"Mutual funds portfolio"} · ${list.length} holdings</span><strong>${money(total)}</strong>`;
 $("holdingsList").innerHTML=list.length?list.map(h=>`<article class="holding-card">
 <div><div class="holding-title">${esc(h.name)}</div><div class="holding-symbol">${esc(h.symbol||"")} · ${h.type==="stock"?"Stock":"Mutual fund"}</div></div>
 <div class="holding-value">${money(value(h))}<div class="${gain(h)>=0?"gain":"loss"}" style="font:600 11px 'DM Sans';margin-top:4px">${gain(h)>=0?"+":""}${money(gain(h))} (${pct(invested(h)?gain(h)/invested(h)*100:0)})</div></div>
 <div class="holding-details">
 <div><span class="detail-label">${h.type==="stock"?"Shares":"Units"}</span><span class="detail-value">${Number(h.qty).toLocaleString("en-IN",{maximumFractionDigits:4})}</span></div>
 <div><span class="detail-label">Buy price / NAV</span><span class="detail-value">${money(h.buy)}</span></div>
 <div><span class="detail-label">Current price / NAV</span><span class="detail-value">${money(h.price)}</span></div>
 <div><span class="detail-label">Invested value</span><span class="detail-value">${money(invested(h))}</span></div>
 <div><span class="detail-label">${h.type==="stock"?"Today's move":"Latest NAV move"}</span><span class="detail-value ${h.daily>=0?"positive":"negative"}">${moveText(h,h.dayRef,h.daily)}</span></div>
 <div><span class="detail-label">7-day move</span><span class="detail-value ${h.weekly>=0?"positive":"negative"}">${moveText(h,h.weekRef,h.weekly)}</span></div>
 </div><div class="holding-actions"><button class="small-action" data-edit="${h.id}">Edit</button><button class="small-action" data-delete="${h.id}">Delete</button></div></article>`).join(""):`<div class="empty-state">No holdings in this section yet.<br>Use “Add holding” to enter an investment.</div>`;
 $("holdingsList").querySelectorAll("[data-edit]").forEach(b=>b.addEventListener("click",()=>openEditor(b.dataset.edit)));
 $("holdingsList").querySelectorAll("[data-delete]").forEach(b=>b.addEventListener("click",()=>deleteHolding(b.dataset.delete)));
}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function switchTab(tab){activeTab=tab;document.querySelectorAll("[data-tab]").forEach(b=>b.classList.toggle("active",b.dataset.tab===tab));document.querySelectorAll(".bottom-link[data-tab]").forEach(b=>b.classList.toggle("selected",b.dataset.tab===tab));render()}
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>switchTab(b.dataset.tab)));
document.querySelectorAll(".bottom-link[data-tab]").forEach(b=>b.addEventListener("click",()=>switchTab(b.dataset.tab)));
function openEditor(id=null){
 const h=id?holdings.find(x=>x.id===id):null;$("holdingForm").reset();$("holdingId").value=h?.id||"";
 $("dialogTitle").textContent=h?"Edit holding":"Add holding";$("holdingType").value=h?.type|| (activeTab==="funds"?"fund":"stock");
 $("holdingName").value=h?.name||"";$("holdingSymbol").value=h?.symbol||"";$("holdingQty").value=h?.qty??"";
 $("holdingBuy").value=h?.buy??"";$("holdingPrice").value=h?.price??"";$("holdingDaily").value=h?.daily??0;$("holdingWeekly").value=h?.weekly??0;
 $("holdingDialog").showModal();
}
$("addBtn").addEventListener("click",()=>openEditor());$("bottomAdd").addEventListener("click",()=>openEditor());
$("closeDialog").addEventListener("click",()=>$("holdingDialog").close());$("cancelDialog").addEventListener("click",()=>$("holdingDialog").close());
$("holdingForm").addEventListener("submit",async e=>{e.preventDefault();const id=$("holdingId").value;const h={id:id||crypto.randomUUID(),type:$("holdingType").value,name:$("holdingName").value.trim(),symbol:$("holdingSymbol").value.trim(),qty:Number($("holdingQty").value),buy:Number($("holdingBuy").value),price:Number($("holdingPrice").value),daily:Number($("holdingDaily").value||0),weekly:Number($("holdingWeekly").value||0)};if(!h.name||!Number.isFinite(h.qty)||h.qty<=0||![h.buy,h.price,h.daily,h.weekly].every(Number.isFinite)||h.buy<0||h.price<0){toast("Please check the holding details.");return}if(id)holdings=holdings.map(x=>x.id===id?h:x);else holdings.push(h);const ok=await save();$("holdingDialog").close();if(ok)toast(id?"Holding updated":"Holding added");});
async function deleteHolding(id){const h=holdings.find(x=>x.id===id);if(!h||!confirm(`Delete ${h.name} from your portfolio?`))return;holdings=holdings.filter(x=>x.id!==id);if(await save())toast("Holding deleted")}
$("exportBtn").addEventListener("click",()=>{const blob=new Blob([JSON.stringify({version:1,currency:"INR",exportedAt:new Date().toISOString(),holdings},null,2)],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="investment-portfolio-backup.json";a.click();URL.revokeObjectURL(a.href);toast("Backup exported")});
$("importBtn").addEventListener("click",()=>$("importFile").click());
$("importFile").addEventListener("change",async e=>{const f=e.target.files[0];if(!f)return;try{const data=JSON.parse(await f.text());const rows=Array.isArray(data)?data:data.holdings;if(!Array.isArray(rows)||!rows.every(h=>h&&["stock","fund"].includes(h.type)&&typeof h.name==="string"&&Number(h.qty)>0&&Number.isFinite(Number(h.price))&&Number.isFinite(Number(h.buy))))throw Error("Invalid format");holdings=rows.map(h=>({...h,id:h.id||crypto.randomUUID(),qty:Number(h.qty),buy:Number(h.buy),price:Number(h.price),daily:Number(h.daily||0),weekly:Number(h.weekly||0)}));if(await save())toast("Backup imported")}catch(err){alert("Could not import this file. Please select a valid tracker JSON backup.")}e.target.value=""});
$("resetBtn").addEventListener("click",async()=>{if(!confirm("Replace all current holdings with the sample portfolio? Export a backup first if you need to keep your data."))return;holdings=structuredClone(sampleHoldings);if(await save())toast("Sample portfolio restored")});
if("serviceWorker" in navigator && location.protocol!=="file:"){window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}))}
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferredInstallPrompt=e;$("installBtn").hidden=false});
$("installBtn").addEventListener("click",async()=>{if(!deferredInstallPrompt)return;deferredInstallPrompt.prompt();await deferredInstallPrompt.userChoice;deferredInstallPrompt=null;$("installBtn").hidden=true});
$("updatedLabel").textContent="Sample data · Not live market prices";
render();
