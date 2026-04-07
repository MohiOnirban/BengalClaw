import { useState, useRef, useEffect, useCallback, useMemo } from "react";
 
// ─────────────────────────────────────────────────────────────────────────────
// SUPABASE — pure fetch() REST API. No SDK, no CDN, no imports, no races.
// Works in any browser environment guaranteed.
// ─────────────────────────────────────────────────────────────────────────────
const SB_URL = "https://qicnscarfmhkaixalryf.supabase.co";
const SB_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFpY25zY2FyZm1oa2FpeGFscnlmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ4MjQyNTcsImV4cCI6MjA5MDQwMDI1N30.BlSJxZBrtri5B3ycpGBC5ps7PvvDFTRJfcQ1QaZIeT8";
const TABLE  = "bc_flights";
const REST   = `${SB_URL}/rest/v1/${TABLE}`;
const HEADERS = {
  "Content-Type":  "application/json",
  "apikey":        SB_KEY,
  "Authorization": `Bearer ${SB_KEY}`,
  "Prefer":        "return=representation",
};
 
// Expose a minimal client-like object for console testing
// Usage: window._bengalSB.select()   window._bengalSB.upsert({...})
window._bengalSB = {
  select: () => fetch(`${REST}?order=created_at.asc`, { headers: HEADERS }).then(r => r.json()),
  upsert: (row) => fetch(REST, { method:"POST", headers:{...HEADERS,"Prefer":"resolution=merge-duplicates,return=representation"}, body: JSON.stringify(row) }).then(r => r.json()),
  delete: (id)  => fetch(`${REST}?id=eq.${id}`, { method:"DELETE", headers: HEADERS }).then(r => r.ok),
};
console.log("✅ Bengal Claw DB ready. Test: window._bengalSB.select()");
 
// ── Core REST helpers ─────────────────────────────────────────────────────────
 
async function dbLoadAll() {
  try {
    const res = await fetch(
      `${REST}?order=created_at.asc`,
      { headers: HEADERS }
    );
    if (!res.ok) {
      const txt = await res.text();
      console.error("dbLoadAll HTTP error:", res.status, txt);
      return null;
    }
    const rows = await res.json();
    console.log("dbLoadAll: got", rows.length, "rows");
    return rows.map(row => {
      const d = row?.data || {};
      // Ensure every array field exists so calcFlight never crashes
      return {
        ...d,
        luggage:    Array.isArray(d.luggage)    ? d.luggage    : [{ id:Date.now()+Math.random(), allowedKg:23, extraKg:0, extraFeePer:0, extraCur:"BDT" }],
        extraCosts: Array.isArray(d.extraCosts) ? d.extraCosts : [],
        shipments:  Array.isArray(d.shipments)  ? d.shipments  : [],
      };
    });
  } catch(err) {
    console.error("dbLoadAll fetch error:", err);
    return null;
  }
}
 
async function dbSave(flight) {
  try {
    const row = {
      id:         String(flight.id),
      data:       flight,
      updated_at: new Date().toISOString(),
    };
    console.log("dbSave: upserting flight", row.id);
    const res = await fetch(REST, {
      method:  "POST",
      headers: { ...HEADERS, "Prefer": "resolution=merge-duplicates,return=representation" },
      body:    JSON.stringify(row),
    });
    if (!res.ok) {
      const txt = await res.text();
      console.error("dbSave HTTP error:", res.status, txt);
      return false;
    }
    console.log("dbSave: ✅ success for", row.id);
    return true;
  } catch(err) {
    console.error("dbSave fetch error:", err);
    return false;
  }
}
 
async function dbDelete(flightId) {
  try {
    const res = await fetch(
      `${REST}?id=eq.${encodeURIComponent(String(flightId))}`,
      { method: "DELETE", headers: HEADERS }
    );
    if (!res.ok) console.error("dbDelete HTTP error:", res.status);
  } catch(err) {
    console.error("dbDelete fetch error:", err);
  }
}
 
// Realtime via Supabase broadcast polling (simple interval fallback since
// WebSocket channel requires the SDK). Polls every 4 seconds for changes.
function dbSubscribe(onUpsert, _onDelete) {
  let lastSeen = new Date().toISOString();
  const timer = setInterval(async () => {
    try {
      const res = await fetch(
        `${REST}?updated_at=gt.${encodeURIComponent(lastSeen)}&order=updated_at.asc`,
        { headers: HEADERS }
      );
      if (!res.ok) return;
      const rows = await res.json();
      if (rows.length > 0) {
        lastSeen = rows[rows.length - 1].updated_at;
        rows.forEach(row => onUpsert(row));
      }
    } catch {}
  }, 4000);
  return () => clearInterval(timer);
}
 
// ─────────────────────────────────────────────────────────────────────────────
// CONSTANTS & HELPERS
 
// ─────────────────────────────────────────────────────────────────────────────
const DEFAULT_FX = { JPY:1, USD:149.5, RMB:20.6, BDT:1.27, PHP:0.37, THB:4.15, SGD:110.2, KRW:0.11 };
const CURRENCIES = ["BDT","RMB","USD","JPY","PHP","THB","SGD","KRW"];
const CUR_SYM = { JPY:"¥", USD:"$", RMB:"¥", BDT:"৳", PHP:"₱", THB:"฿", SGD:"S$", KRW:"₩" };
 
const CREDENTIALS = {
  Mohi:  { password:"mohi1234",  color:"#7C3AED" },
  Jaber: { password:"jaber1234", color:"#0891B2" },
};
const USERS = Object.keys(CREDENTIALS);
 
 
 
function toJPY(amt,cur,fx){ return Number(amt||0)*(fx[cur]||1); }
function fromJPY(amt,cur,fx){ return amt/(fx[cur]||1); }
function fmt(n,cur="BDT"){
  if(!isFinite(n)) return "—";
  const sym=CUR_SYM[cur]||"";
  if(cur==="JPY"||cur==="KRW") return sym+Math.round(n).toLocaleString();
  return sym+Number(n.toFixed(2)).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
}
function nowISO(){ return new Date().toISOString(); }
function fmtTime(iso){
  if(!iso) return "";
  const d=new Date(iso);
  return d.toLocaleDateString()+" "+d.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});
}
function payStatus(totalJPY,paidJPY){
  const t=Number(totalJPY||0),p=Number(paidJPY||0);
  if(p<=0) return "due";
  if(p>=t) return "paid";
  return "partial";
}
 
// ─────────────────────────────────────────────────────────────────────────────
// DATA FACTORIES
// ─────────────────────────────────────────────────────────────────────────────
function newLuggage(){ return { id:Date.now()+Math.random(), allowedKg:23, extraKg:0, extraFeePer:0, extraCur:"BDT" }; }
function newCost(label,cur="RMB"){ return { id:Date.now()+Math.random(), label, amount:"", currency:cur, created_by:"", created_at:nowISO(), updated_at:nowISO(), updated_by:"" }; }
function newShipment(user=""){
  return { id:Date.now()+Math.random(), customerName:"", description:"", weightKg:"", itemCount:"", ratePerKg:"", ratePerItem:"", rateCur:"BDT", customsDuty:"", customsCur:"BDT", notes:"", amountPaid:"", paymentNotes:"", created_by:user, created_at:nowISO(), updated_at:nowISO(), updated_by:user };
}
function newFlight(user=""){
  return {
    id: Date.now(), flightId:"", flyerName:"", route:"China → Bangladesh", departDate:"", returnDate:"",
    ticketCost:"", ticketCur:"RMB",
    luggage:[newLuggage()],
    extraCosts:[newCost("Transport in China","RMB"),newCost("Transport in Bangladesh","BDT"),newCost("Hotel","RMB"),newCost("Flyer Incentive","BDT")],
    shipments:[newShipment(user)],
    created_by:user, created_at:nowISO(), updated_at:nowISO(), updated_by:user
  };
}
 
// ─────────────────────────────────────────────────────────────────────────────
// THEMES
// ─────────────────────────────────────────────────────────────────────────────
const THEMES = {
  light:{
    bg:"#F8FAFC",card:"#FFFFFF",primary:"#2563EB",primaryHover:"#1D4ED8",
    textMain:"#0F172A",textSub:"#64748B",border:"#E2E8F0",
    success:"#16A34A",danger:"#DC2626",warning:"#D97706",
    inputBg:"#F8FAFC",headerBg:"#FFFFFF",
    shadow:"0 1px 3px rgba(0,0,0,0.08),0 1px 2px rgba(0,0,0,0.04)",
    activeTab:"#EFF6FF",activeTabText:"#2563EB",
    statBg:"#F8FAFC",chipBg:"#F1F5F9",monoFont:"'IBM Plex Mono',monospace"
  },
  dark:{
    bg:"#0F172A",card:"#1E293B",primary:"#3B82F6",primaryHover:"#2563EB",
    textMain:"#E2E8F0",textSub:"#94A3B8",border:"#334155",
    success:"#22C55E",danger:"#EF4444",warning:"#F59E0B",
    inputBg:"#0F172A",headerBg:"#1E293B",
    shadow:"0 1px 3px rgba(0,0,0,0.3),0 1px 2px rgba(0,0,0,0.2)",
    activeTab:"#1e3a5f",activeTabText:"#60A5FA",
    statBg:"#0F172A",chipBg:"#334155",monoFont:"'IBM Plex Mono',monospace"
  }
};
 
// ─────────────────────────────────────────────────────────────────────────────
// STABLE UI COMPONENTS (outside App — never remounted)
// ─────────────────────────────────────────────────────────────────────────────
function BengalClawLogo({color,size=28}){
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      <path d="M8 26 C7 20,10 15,14 10 C12 15,13 21,16 26" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M14 26 C13 19,16 13,20 8 C18 14,18 20,20 26" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M20 26 C19 20,21 14,25 9 C23 15,23 21,24 26" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
      <line x1="6" y1="26" x2="26" y2="26" stroke={color} strokeWidth="2" strokeLinecap="round"/>
    </svg>
  );
}
 
function Field({label,value,onChange,placeholder,type="text",T,style={}}){
  const [focused,setFocused]=useState(false);
  return (
    <div style={style}>
      {label&&<label style={{fontSize:11,fontWeight:600,letterSpacing:"0.05em",textTransform:"uppercase",color:T.textSub,display:"block",marginBottom:5}}>{label}</label>}
      <input type={type} value={value} placeholder={placeholder}
        onChange={e=>onChange(e.target.value)}
        onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)}
        style={{width:"100%",background:T.inputBg,border:`1px solid ${focused?T.primary:T.border}`,borderRadius:8,color:T.textMain,padding:"9px 12px",fontSize:14,outline:"none",fontFamily:"'Plus Jakarta Sans',sans-serif",transition:"border-color 0.15s"}}
      />
    </div>
  );
}
 
function CurField({label,value,onChange,cur,onCurChange,T}){
  const [focused,setFocused]=useState(false);
  const base={width:"100%",background:T.inputBg,border:`1px solid ${focused?T.primary:T.border}`,borderRadius:8,color:T.textMain,padding:"9px 12px",fontSize:14,outline:"none",fontFamily:"'Plus Jakarta Sans',sans-serif",transition:"border-color 0.15s"};
  return (
    <div>
      {label&&<label style={{fontSize:11,fontWeight:600,letterSpacing:"0.05em",textTransform:"uppercase",color:T.textSub,display:"block",marginBottom:5}}>{label}</label>}
      <div style={{display:"flex",gap:6}}>
        <input type="number" value={value} placeholder="0" onChange={e=>onChange(e.target.value)} onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)} style={{...base,flex:1}}/>
        <select value={cur} onChange={e=>onCurChange(e.target.value)} style={{...base,width:74,padding:"9px 6px",cursor:"pointer"}}>
          {CURRENCIES.map(c=><option key={c}>{c}</option>)}
        </select>
      </div>
    </div>
  );
}
 
function PayBadge({status}){
  const cfg={paid:{bg:"#16A34A22",color:"#16A34A",label:"Paid"},partial:{bg:"#D9770622",color:"#D97706",label:"Partial"},due:{bg:"#DC262622",color:"#DC2626",label:"Due"}};
  const c=cfg[status]||cfg.due;
  return <span style={{background:c.bg,color:c.color,border:`1px solid ${c.color}55`,borderRadius:20,padding:"2px 10px",fontSize:11,fontWeight:700}}>{c.label}</span>;
}
 
function UserBadge({user}){
  if(!user) return null;
  const color=CREDENTIALS[user]?.color||"#64748B";
  return <span style={{background:color+"22",color,border:`1px solid ${color}55`,borderRadius:20,padding:"2px 9px",fontSize:10,fontWeight:700}}>{user}</span>;
}
 
function MetaLine({item,T}){
  if(!item?.created_by) return null;
  return (
    <div style={{fontSize:10,color:T.textSub,marginTop:6,display:"flex",gap:8,flexWrap:"wrap"}}>
      <span>Added by <b>{item.created_by}</b> · {fmtTime(item.created_at)}</span>
      {item.updated_by&&item.updated_by!==item.created_by&&
        <span>· Last edited by <b>{item.updated_by}</b> at {fmtTime(item.updated_at)}</span>}
    </div>
  );
}
 
// ─────────────────────────────────────────────────────────────────────────────
// SUPABASE SETUP SCREEN
// Shows once — saves credentials to localStorage permanently.
// ─────────────────────────────────────────────────────────────────────────────
function SupabaseSetup({onDone}){
  const [url,setUrl]=useState("");
  const [key,setKey]=useState("");
  const [testing,setTesting]=useState(false);
  const [error,setError]=useState("");
 
  async function handleConnect(){
    if(!url.trim()||!key.trim()){ setError("Both fields are required."); return; }
    if(!url.startsWith("https://")){ setError("URL must start with https://"); return; }
    setTesting(true); setError("");
    try {
      // Try to init and do a simple query to verify credentials
      const sb = initSupabase(url.trim(), key.trim());
      // Try creating the table if it doesn't exist via a simple select
      const { error: e } = await sb.from(TABLE).select("id").limit(1);
      if(e && e.code !== "PGRST116") {
        // PGRST116 = table not found — we'll handle with SQL
        if(e.message?.includes("does not exist")){
          setError("⚠ Table 'bc_flights' not found. See setup instructions below.");
          setTesting(false); return;
        }
        setError("Connection failed: "+e.message);
        setTesting(false); return;
      }
      // Save to localStorage
      localStorage.setItem(LS_SB_URL, url.trim());
      localStorage.setItem(LS_SB_KEY, key.trim());
      onDone();
    } catch(err){
      setError("Error: "+err.message);
    }
    setTesting(false);
  }
 
  const SQL = `-- Run this SQL in your Supabase SQL Editor:
create table if not exists bc_flights (
  id text primary key,
  data jsonb not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
 
-- Enable real-time
alter publication supabase_realtime add table bc_flights;
 
-- Allow all operations (adjust for production)
create policy "allow all" on bc_flights for all using (true) with check (true);
alter table bc_flights enable row level security;`;
 
  return (
    <div style={{minHeight:"100vh",background:"#0F172A",display:"flex",alignItems:"flex-start",justifyContent:"center",fontFamily:"'Plus Jakarta Sans',sans-serif",padding:"40px 20px",overflowY:"auto"}}>
      <style>{"@import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=IBM+Plex+Mono:wght@400;600&display=swap');"}</style>
      <div style={{width:"100%",maxWidth:580}}>
        <div style={{textAlign:"center",marginBottom:28}}>
          <div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:10,marginBottom:8}}>
            <BengalClawLogo color="#3B82F6" size={30}/>
            <span style={{fontSize:24,fontWeight:800,color:"#E2E8F0",letterSpacing:"-0.03em"}}>Bengal<span style={{color:"#3B82F6"}}>Claw</span></span>
          </div>
          <p style={{color:"#94A3B8",fontSize:13,margin:0}}>One-time database setup · Takes 3 minutes</p>
        </div>
 
        {/* Step 1 */}
        <div style={{background:"#1E293B",border:"1px solid #334155",borderRadius:14,padding:24,marginBottom:16}}>
          <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:16}}>
            <span style={{background:"#2563EB",color:"#fff",borderRadius:"50%",width:24,height:24,display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:800,flexShrink:0}}>1</span>
            <span style={{color:"#E2E8F0",fontWeight:700,fontSize:14}}>Create a free Supabase project</span>
          </div>
          <p style={{color:"#94A3B8",fontSize:13,lineHeight:1.7,margin:"0 0 12px"}}>Go to <b style={{color:"#60A5FA"}}>supabase.com</b> → New Project → choose any name (e.g. "bengal-claw") → create it. It takes ~1 minute to provision.</p>
          <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer"
            style={{display:"inline-block",background:"#2563EB",color:"#fff",borderRadius:8,padding:"8px 16px",fontSize:12,fontWeight:700,textDecoration:"none"}}>
            Open Supabase Dashboard ↗
          </a>
        </div>
 
        {/* Step 2 */}
        <div style={{background:"#1E293B",border:"1px solid #334155",borderRadius:14,padding:24,marginBottom:16}}>
          <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:16}}>
            <span style={{background:"#2563EB",color:"#fff",borderRadius:"50%",width:24,height:24,display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:800,flexShrink:0}}>2</span>
            <span style={{color:"#E2E8F0",fontWeight:700,fontSize:14}}>Create the database table</span>
          </div>
          <p style={{color:"#94A3B8",fontSize:13,lineHeight:1.7,margin:"0 0 12px"}}>In your Supabase project → <b style={{color:"#E2E8F0"}}>SQL Editor</b> → New Query → paste and run this:</p>
          <pre style={{background:"#0F172A",border:"1px solid #334155",borderRadius:10,padding:14,fontSize:11,color:"#94A3B8",overflowX:"auto",margin:0,lineHeight:1.6,fontFamily:"'IBM Plex Mono',monospace",whiteSpace:"pre-wrap"}}>{SQL}</pre>
        </div>
 
        {/* Step 3 */}
        <div style={{background:"#1E293B",border:"1px solid #334155",borderRadius:14,padding:24,marginBottom:16}}>
          <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:16}}>
            <span style={{background:"#2563EB",color:"#fff",borderRadius:"50%",width:24,height:24,display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:800,flexShrink:0}}>3</span>
            <span style={{color:"#E2E8F0",fontWeight:700,fontSize:14}}>Enter your Supabase credentials</span>
          </div>
          <p style={{color:"#94A3B8",fontSize:13,lineHeight:1.7,margin:"0 0 16px"}}>In your Supabase project → <b style={{color:"#E2E8F0"}}>Settings → API</b> → copy the Project URL and anon public key below.</p>
 
          <div style={{marginBottom:12}}>
            <label style={{fontSize:11,fontWeight:700,color:"#64748B",letterSpacing:"0.08em",textTransform:"uppercase",display:"block",marginBottom:6}}>Project URL</label>
            <input value={url} onChange={e=>{setUrl(e.target.value);setError("");}} placeholder="https://xxxxxxxxxxxx.supabase.co"
              style={{width:"100%",background:"#0F172A",border:`1px solid ${error&&!url?"#EF4444":"#334155"}`,borderRadius:8,color:"#E2E8F0",padding:"10px 14px",fontSize:13,outline:"none",fontFamily:"'IBM Plex Mono',monospace",boxSizing:"border-box"}}
              onFocus={e=>e.target.style.borderColor="#3B82F6"} onBlur={e=>e.target.style.borderColor="#334155"}/>
          </div>
          <div style={{marginBottom:error?12:20}}>
            <label style={{fontSize:11,fontWeight:700,color:"#64748B",letterSpacing:"0.08em",textTransform:"uppercase",display:"block",marginBottom:6}}>Anon Public Key</label>
            <input value={key} onChange={e=>{setKey(e.target.value);setError("");}} placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
              style={{width:"100%",background:"#0F172A",border:`1px solid ${error&&!key?"#EF4444":"#334155"}`,borderRadius:8,color:"#E2E8F0",padding:"10px 14px",fontSize:13,outline:"none",fontFamily:"'IBM Plex Mono',monospace",boxSizing:"border-box"}}
              onFocus={e=>e.target.style.borderColor="#3B82F6"} onBlur={e=>e.target.style.borderColor="#334155"}/>
          </div>
 
          {error&&(
            <div style={{background:"#EF444418",border:"1px solid #EF444455",borderRadius:8,padding:"10px 14px",marginBottom:16,fontSize:13,color:"#EF4444"}}>⚠ {error}</div>
          )}
 
          <button onClick={handleConnect} disabled={testing||!url.trim()||!key.trim()}
            style={{width:"100%",background:testing?"#1e3a5f":"#2563EB",border:"none",borderRadius:10,cursor:(testing||!url.trim()||!key.trim())?"not-allowed":"pointer",color:"#fff",padding:"13px 0",fontSize:15,fontFamily:"inherit",fontWeight:700,transition:"all 0.15s",opacity:(testing||!url.trim()||!key.trim())?0.6:1}}>
            {testing?"Testing connection…":"Connect & Save"}
          </button>
        </div>
 
        <p style={{color:"#475569",fontSize:11,textAlign:"center"}}>
          Credentials are saved in your browser's localStorage. They never leave your device.
        </p>
      </div>
    </div>
  );
}
 
// ─────────────────────────────────────────────────────────────────────────────
// LOGIN SCREEN
// ─────────────────────────────────────────────────────────────────────────────
function LoginScreen({onLogin, onResetDB}){
  const [selectedUser,setSelectedUser]=useState("Mohi");
  const [password,setPassword]=useState("");
  const [error,setError]=useState("");
  const [showPw,setShowPw]=useState(false);
  const [loading,setLoading]=useState(false);
  const pwRef=useRef(null);
 
  function handleLogin(e){
    e&&e.preventDefault();
    setError(""); setLoading(true);
    setTimeout(()=>{
      const correct=CREDENTIALS[selectedUser]?.password;
      if(password===correct){ onLogin(selectedUser); }
      else { setError("Incorrect password. Please try again."); setPassword(""); pwRef.current?.focus(); }
      setLoading(false);
    },300);
  }
 
  function selectUser(u){ setSelectedUser(u); setPassword(""); setError(""); setTimeout(()=>pwRef.current?.focus(),50); }
 
  return (
    <div style={{minHeight:"100vh",background:"#0F172A",display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"'Plus Jakarta Sans',sans-serif",padding:20}}>
      <style>{"@import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=IBM+Plex+Mono:wght@400;600&display=swap');"}</style>
      <div style={{width:"100%",maxWidth:400}}>
        <div style={{textAlign:"center",marginBottom:32}}>
          <div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:10,marginBottom:8}}>
            <BengalClawLogo color="#3B82F6" size={34}/>
            <span style={{fontSize:28,fontWeight:800,color:"#E2E8F0",letterSpacing:"-0.03em"}}>Bengal<span style={{color:"#3B82F6"}}>Claw</span></span>
          </div>
          <p style={{color:"#94A3B8",fontSize:13,margin:0}}>Air Cargo Management · China → Bangladesh</p>
        </div>
        <div style={{background:"#1E293B",border:"1px solid #334155",borderRadius:16,padding:32,boxShadow:"0 8px 40px rgba(0,0,0,0.4)"}}>
          <h2 style={{color:"#E2E8F0",fontSize:16,fontWeight:700,marginBottom:6}}>Sign in</h2>
          <p style={{color:"#64748B",fontSize:12,marginBottom:24}}>Select your name and enter your password.</p>
          <div style={{marginBottom:20}}>
            <label style={{fontSize:11,fontWeight:700,letterSpacing:"0.08em",textTransform:"uppercase",color:"#64748B",display:"block",marginBottom:10}}>Who are you?</label>
            <div style={{display:"flex",gap:10}}>
              {USERS.map(u=>{
                const active=selectedUser===u;
                const col=CREDENTIALS[u].color;
                return <button key={u} onClick={()=>selectUser(u)} style={{flex:1,padding:"12px 0",background:active?col+"18":"transparent",border:`2px solid ${active?col:"#334155"}`,borderRadius:10,cursor:"pointer",color:active?col:"#94A3B8",fontFamily:"inherit",fontWeight:700,fontSize:15,transition:"all 0.15s"}}>{u}</button>;
              })}
            </div>
          </div>
          <div style={{marginBottom:error?12:20}}>
            <label style={{fontSize:11,fontWeight:700,letterSpacing:"0.08em",textTransform:"uppercase",color:"#64748B",display:"block",marginBottom:8}}>Password</label>
            <div style={{position:"relative"}}>
              <input ref={pwRef} type={showPw?"text":"password"} value={password}
                onChange={e=>{setPassword(e.target.value);setError("");}} onKeyDown={e=>e.key==="Enter"&&handleLogin()}
                placeholder="Enter your password" autoFocus
                style={{width:"100%",background:"#0F172A",border:`1px solid ${error?"#EF4444":"#334155"}`,borderRadius:8,color:"#E2E8F0",padding:"11px 44px 11px 14px",fontSize:14,outline:"none",fontFamily:"inherit",transition:"border-color 0.15s",boxSizing:"border-box"}}
                onFocus={e=>!error&&(e.target.style.borderColor="#3B82F6")} onBlur={e=>!error&&(e.target.style.borderColor="#334155")}/>
              <button onClick={()=>setShowPw(v=>!v)} style={{position:"absolute",right:12,top:"50%",transform:"translateY(-50%)",background:"none",border:"none",cursor:"pointer",color:"#64748B",fontSize:14,padding:2}}>{showPw?"🙈":"👁"}</button>
            </div>
          </div>
          {error&&<div style={{background:"#EF444418",border:"1px solid #EF444455",borderRadius:8,padding:"10px 14px",marginBottom:16,fontSize:13,color:"#EF4444"}}>⚠ {error}</div>}
          <button onClick={handleLogin} disabled={!password.trim()||loading}
            style={{width:"100%",background:loading?"#1e3a5f":"#2563EB",border:"none",borderRadius:10,cursor:(!password.trim()||loading)?"not-allowed":"pointer",color:"#fff",padding:"13px 0",fontSize:15,fontFamily:"inherit",fontWeight:700,transition:"all 0.15s",opacity:(!password.trim()||loading)?0.6:1}}>
            {loading?"Signing in…":`Sign in as ${selectedUser}`}
          </button>
          <p style={{color:"#475569",fontSize:11,textAlign:"center",marginTop:16,marginBottom:0}}>
            Passwords: <b style={{color:"#64748B",fontFamily:"monospace"}}>mohi1234</b> / <b style={{color:"#64748B",fontFamily:"monospace"}}>jaber1234</b>
          </p>
          <button onClick={onResetDB} style={{display:"block",width:"100%",marginTop:12,background:"none",border:"1px solid #334155",borderRadius:8,cursor:"pointer",color:"#475569",padding:"8px 0",fontSize:11,fontFamily:"inherit",fontWeight:600}}>
            ⚙ Change database connection
          </button>
        </div>
      </div>
    </div>
  );
}
 
// ─────────────────────────────────────────────────────────────────────────────
// SYNC STATUS INDICATOR
// ─────────────────────────────────────────────────────────────────────────────
function SyncBadge({status}){
  const cfg={
    idle:    {color:"#64748B",dot:"#64748B",label:"Saved"},
    saving:  {color:"#D97706",dot:"#D97706",label:"Saving…"},
    saved:   {color:"#16A34A",dot:"#22C55E",label:"Saved ✓"},
    error:   {color:"#DC2626",dot:"#EF4444",label:"Save failed"},
    loading: {color:"#3B82F6",dot:"#3B82F6",label:"Loading…"},
    live:    {color:"#16A34A",dot:"#22C55E",label:"Live ●"},
  };
  const c=cfg[status]||cfg.idle;
  return (
    <div style={{display:"flex",alignItems:"center",gap:5,fontSize:11,color:c.color,fontWeight:600}}>
      <span style={{width:6,height:6,borderRadius:"50%",background:c.dot,display:"inline-block",animation:status==="saving"||status==="loading"?"pulse 1s infinite":"none"}}/>
      {c.label}
    </div>
  );
}
 
// ─────────────────────────────────────────────────────────────────────────────
// MAIN APP
// ─────────────────────────────────────────────────────────────────────────────
function MainApp({currentUser, onLogout}){
  const [dark,setDark]=useState(false);
  const T=dark?THEMES.dark:THEMES.light;
 
  const [fx,setFx]=useState(DEFAULT_FX);
  const [dc,setDc]=useState("BDT");
  const [flights,setFlights]=useState([]);           // starts empty — filled from DB
  const [activeFlight,setActiveFlight]=useState(0);
  const [tab,setTab]=useState("flight");
  const [showFX,setShowFX]=useState(false);
  const [userFilter,setUserFilter]=useState("all");
  const [syncStatus,setSyncStatus]=useState("loading"); // loading|saving|saved|error|live
  const [dbReady,setDbReady]=useState(false);
 
  const [aiMsgs,setAiMsgs]=useState([{role:"assistant",content:"Welcome to Bengal Claw! 👋\n\nData is stored in Supabase — fully persistent and shared with your partner in real time.\n\nQuick Entry examples:\n\"Add Siam 10kg 800/kg\"\n\"Add Riyad 5kg 900/kg paid 3000\"\n\"Add Nadia 8kg 750/kg fully paid\""}]);
  const [aiInput,setAiInput]=useState("");
  const [aiLoading,setAiLoading]=useState(false);
  const [pendingEntry,setPendingEntry]=useState(null);
  const chatEnd=useRef(null);
  useEffect(()=>{chatEnd.current?.scrollIntoView({behavior:"smooth"});},[aiMsgs]);
 
  // ── Load all flights from DB on mount ────────────────────────────────────
  useEffect(()=>{
    let unsub=()=>{};
    async function load(){
      setSyncStatus("loading");
      const rows = await dbLoadAll();
      if(rows === null){
        // DB unreachable — work offline
        const def = newFlight(currentUser);
        setFlights([def]);
        setSyncStatus("error");
        setDbReady(true);
        return;
      }
      if(rows.length === 0){
        // First launch — save one default flight
        const def = newFlight(currentUser);
        setFlights([def]);
        const ok = await dbSave(def);
        setSyncStatus(ok ? "saved" : "error");
        setTimeout(()=>setSyncStatus("live"), 1500);
      } else {
        setFlights(rows);
        setSyncStatus("live");
      }
      setDbReady(true);
 
      // Real-time: another user changed data
      unsub = dbSubscribe(
        (row) => {
          const incoming = { ...row.data };
          setFlights(prev => {
            const idx = prev.findIndex(f => String(f.id) === String(row.id));
            if(idx === -1) return [...prev, incoming];
            const next = [...prev];
            next[idx] = incoming;
            return next;
          });
          setSyncStatus("live");
        },
        (deletedId) => {
          setFlights(prev => prev.filter(f => String(f.id) !== String(deletedId)));
        }
      );
    }
    load();
    return () => unsub();
  },[]);
 
  // ── Immediate save — called every time a flight mutates ──────────────────
  // Uses a ref so the timer always has the latest flight data.
  // Debounced 600ms so fast typing doesn't hammer the DB, but always fires.
  const saveTimer = useRef(null);
  const latestFlight = useRef(null);
 
  function scheduleSave(flight){
    latestFlight.current = flight;      // always capture latest
    setSyncStatus("saving");
    if(saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      const f = latestFlight.current;
      if(!f) return;
      latestFlight.current = null;
      const ok = await dbSave(f);
      setSyncStatus(ok ? "saved" : "error");
      setTimeout(() => setSyncStatus("live"), 1500);
    }, 600);
  }
 
  // ── helpers ───────────────────────────────────────────────────────────────
  const show=(jpy)=>fmt(fromJPY(jpy,dc,fx),dc);
  const fl=flights[activeFlight]??flights[0]??newFlight(currentUser);
  const touch=(obj)=>({...obj,updated_by:currentUser,updated_at:nowISO()});
 
  const setFl=useCallback((upd)=>{
    setFlights(fs=>{
      const next=fs.map((f,i)=>{
        if(i!==activeFlight) return f;
        const updated=touch(typeof upd==="function"?upd(f):{...f,...upd});
        scheduleSave(updated);
        return updated;
      });
      return next;
    });
  },[activeFlight,currentUser,dbReady]);
 
  const setLug=useCallback((li,upd)=>{ setFl(f=>({...f,luggage:(f.luggage||[]).map((l,i)=>i===li?{...l,...upd}:l)})); },[setFl]);
  const setCost=useCallback((ci,upd)=>{ setFl(f=>({...f,extraCosts:(f.extraCosts||[]).map((c,i)=>i===ci?touch({...c,...upd}):c)})); },[setFl,currentUser]);
  const setShip=useCallback((si,upd)=>{ setFl(f=>({...f,shipments:(f.shipments||[]).map((s,i)=>i===si?touch({...s,...upd}):s)})); },[setFl,currentUser]);
 
  // ── New flight ────────────────────────────────────────────────────────────
  async function addFlight(){
    const f=newFlight(currentUser);
    setFlights(prev=>[...prev,f]);
    setActiveFlight(flights.length);
    setSyncStatus("saving");
    const ok2 = await dbSave(f);
    setSyncStatus(ok2 ? "saved" : "error");
    setTimeout(()=>setSyncStatus("live"),2000);
  }
 
  // ── Delete flight ─────────────────────────────────────────────────────────
  async function deleteFlight(flightId){
    const ni=Math.max(0,activeFlight-1);
    setFlights(fs=>fs.filter(f=>String(f.id)!==String(flightId)));
    setActiveFlight(ni);
    await dbDelete(flightId);
  }
 
  // ── calculations ──────────────────────────────────────────────────────────
  function calcFlight(f){
    if(!f) return {totalCapKg:0,ticketJPY:0,extraLugJPY:0,extraCostsJPY:0,totalCostJPY:0,shipRows:[],totalRevJPY:0,totalCustomsJPY:0,totalWeightKg:0,profitJPY:0,util:0,marginPct:0,totalPaidJPY:0,totalDueJPY:0};
    // Defensive: ensure all array fields exist even if DB returned incomplete data
    const luggage    = Array.isArray(f.luggage)    ? f.luggage    : [];
    const extraCosts = Array.isArray(f.extraCosts) ? f.extraCosts : [];
    const shipments  = Array.isArray(f.shipments)  ? f.shipments  : [];
 
    const totalCapKg    = luggage.reduce((s,l)=>s+Number(l?.allowedKg||0)+Number(l?.extraKg||0),0);
    const ticketJPY     = toJPY(f.ticketCost, f.ticketCur||"RMB", fx);
    const extraLugJPY   = luggage.reduce((s,l)=>s+toJPY(Number(l?.extraKg||0)*Number(l?.extraFeePer||0), l?.extraCur||"BDT", fx),0);
    const extraCostsJPY = extraCosts.reduce((s,c)=>s+toJPY(c?.amount||0, c?.currency||"BDT", fx),0);
    const totalCostJPY  = ticketJPY + extraLugJPY + extraCostsJPY;
 
    const shipRows = shipments.map(s=>{
      if(!s) return {revenueJPY:0,customsJPY:0,netJPY:0,totalWeightKg:0,paidJPY:0,dueJPY:0,status:"due"};
      const kgRev     = toJPY(Number(s.weightKg||0)*Number(s.ratePerKg||0),  s.rateCur||"BDT", fx);
      const itemRev   = toJPY(Number(s.itemCount||0)*Number(s.ratePerItem||0), s.rateCur||"BDT", fx);
      const revenueJPY  = kgRev + itemRev;
      const customsJPY  = toJPY(s.customsDuty||0, s.customsCur||"BDT", fx);
      const paidJPY     = toJPY(s.amountPaid||0,  s.rateCur||"BDT",    fx);
      const dueJPY      = Math.max(0, revenueJPY - paidJPY);
      const status      = payStatus(revenueJPY, paidJPY);
      return {...s, revenueJPY, customsJPY, netJPY:revenueJPY-customsJPY,
              totalWeightKg:Number(s.weightKg||0), paidJPY, dueJPY, status};
    });
 
    const totalRevJPY     = shipRows.reduce((s,r)=>s+(r.revenueJPY||0), 0);
    const totalCustomsJPY = shipRows.reduce((s,r)=>s+(r.customsJPY||0), 0);
    const totalWeightKg   = shipRows.reduce((s,r)=>s+(r.totalWeightKg||0), 0);
    const totalPaidJPY    = shipRows.reduce((s,r)=>s+(r.paidJPY||0), 0);
    const totalDueJPY     = shipRows.reduce((s,r)=>s+(r.dueJPY||0), 0);
    const profitJPY       = totalRevJPY - totalCustomsJPY - totalCostJPY;
    const util            = totalCapKg>0 ? Math.min(100,(totalWeightKg/totalCapKg)*100) : 0;
    const marginPct       = totalRevJPY>0 ? (profitJPY/totalRevJPY)*100 : 0;
    return {totalCapKg,ticketJPY,extraLugJPY,extraCostsJPY,totalCostJPY,shipRows,
            totalRevJPY,totalCustomsJPY,totalWeightKg,profitJPY,util,marginPct,
            totalPaidJPY,totalDueJPY};
  }
 
  const calc=useMemo(()=>{
    try {
      return fl ? calcFlight(fl) : calcFlight({});
    } catch(err) {
      console.error("calcFlight error (DB data issue):", err.message);
      // Return safe zero-state so UI never goes black
      return {totalCapKg:0,ticketJPY:0,extraLugJPY:0,extraCostsJPY:0,
              totalCostJPY:0,shipRows:[],totalRevJPY:0,totalCustomsJPY:0,
              totalWeightKg:0,profitJPY:0,util:0,marginPct:0,
              totalPaidJPY:0,totalDueJPY:0};
    }
  },[fl,fx]);
  if(!calc) return null; // Should never happen — try/catch above guarantees calc
  const profitColor=calc.profitJPY>0?T.success:calc.profitJPY<0?T.danger:T.textSub;
 
  // ── AI ────────────────────────────────────────────────────────────────────
  function buildCtx(){
    return `You are the AI for "Bengal Claw" — air luggage shipping China→Bangladesh. Current user: ${currentUser}.
QUICK ENTRY: If user says "Add [name] [N]kg [rate]/kg" respond ONLY with JSON (no markdown):
{"type":"quick_entry","name":"...","weightKg":10,"ratePerKg":800,"total":8000,"paid":0,"due":8000,"status":"due","confirm_msg":"Added: [name] | 10kg | Total ৳8,000 | Due ৳8,000"}
For "fully paid": paid=total,due=0,status="paid". For partial: set correct values.
Active flight: "${fl.flightId||"unnamed"}" | ${fl.route} | ${fl.departDate||"?"} to ${fl.returnDate||"?"}
Capacity:${calc.totalCapKg}kg Used:${calc.totalWeightKg}kg Revenue:${show(calc.totalRevJPY)} Cost:${show(calc.totalCostJPY)} Profit:${show(calc.profitJPY)} Paid:${show(calc.totalPaidJPY)} Due:${show(calc.totalDueJPY)}
Shipments: ${(fl.shipments||[]).map(s=>`${s?.customerName||"?"}:${s?.weightKg||0}kg@${s?.ratePerKg||0}${s?.rateCur||"BDT"}/kg paid:${s?.amountPaid||0}`).join("; ")}`;
  }
 
  async function sendAI(){
    if(!aiInput.trim()||aiLoading) return;
    const msg=aiInput.trim(); setAiInput("");
    const msgs=[...aiMsgs,{role:"user",content:msg}];
    setAiMsgs(msgs); setAiLoading(true);
    try{
      const res=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({model:"claude-sonnet-4-20250514",max_tokens:600,system:buildCtx(),messages:msgs.slice(1).map(m=>({role:m.role,content:m.content}))})});
      const data=await res.json();
      const raw=data.content?.find(b=>b.type==="text")?.text||"";
      try{
        const j=JSON.parse(raw.replace(/```json|```/g,"").trim());
        if(j.type==="quick_entry"){ setPendingEntry(j); setAiMsgs(m=>[...m,{role:"assistant",content:`✅ ${j.confirm_msg}\n\nClick Confirm & Save to add, or Cancel to discard.`}]); setAiLoading(false); return; }
      }catch{}
      setAiMsgs(m=>[...m,{role:"assistant",content:raw}]);
    }catch{ setAiMsgs(m=>[...m,{role:"assistant",content:"Connection error. Please try again."}]); }
    setAiLoading(false);
  }
 
  function confirmEntry(){
    if(!pendingEntry) return;
    const e=pendingEntry;
    const s={...newShipment(currentUser),customerName:e.name||"",weightKg:String(e.weightKg||""),ratePerKg:String(e.ratePerKg||""),rateCur:"BDT",amountPaid:String(e.paid||0),paymentNotes:"Via AI quick entry"};
    setFl(f=>({...f,shipments:[...f.shipments,s]}));
    setPendingEntry(null);
    setAiMsgs(m=>[...m,{role:"assistant",content:`✅ Saved! ${e.name} (${e.weightKg}kg) added and synced to database.`}]);
    setTab("shipments");
  }
 
  // ── style atoms ───────────────────────────────────────────────────────────
  const cardStyle={background:T.card,border:`1px solid ${T.border}`,borderRadius:12,padding:20,boxShadow:T.shadow};
  const inputBase={width:"100%",background:T.inputBg,border:`1px solid ${T.border}`,borderRadius:8,color:T.textMain,padding:"9px 12px",fontSize:14,outline:"none",fontFamily:"'Plus Jakarta Sans',sans-serif",transition:"border-color 0.15s"};
  const labelSt={fontSize:11,fontWeight:600,letterSpacing:"0.05em",textTransform:"uppercase",color:T.textSub,display:"block",marginBottom:5};
  const userColor=CREDENTIALS[currentUser]?.color||"#64748B";
 
  function StatCard({label,value,sub,color,icon}){
    return (
      <div style={{...cardStyle,padding:"18px 20px"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:10}}>
          <span style={{fontSize:12,fontWeight:600,color:T.textSub,textTransform:"uppercase",letterSpacing:"0.05em"}}>{label}</span>
          {icon&&<span style={{fontSize:18,opacity:0.5}}>{icon}</span>}
        </div>
        <div style={{fontFamily:T.monoFont,fontSize:22,fontWeight:700,color:color||T.textMain,letterSpacing:"-0.02em"}}>{value}</div>
        {sub&&<div style={{fontSize:12,color:T.textSub,marginTop:5}}>{sub}</div>}
      </div>
    );
  }
 
  const TABS=[{id:"flight",label:"Flight",icon:"✈"},{id:"costs",label:"Costs",icon:"💰"},{id:"shipments",label:"Shipments",icon:"📦"},{id:"summary",label:"Summary",icon:"📊"},{id:"ai",label:"AI / Quick Entry",icon:"✦"}];
 
  // ── Loading overlay ───────────────────────────────────────────────────────
  if(!dbReady){
    return (
      <div style={{minHeight:"100vh",background:T.bg,display:"flex",alignItems:"center",justifyContent:"center",flexDirection:"column",gap:16,fontFamily:"'Plus Jakarta Sans',sans-serif"}}>
        <style>{"@import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&family=IBM+Plex+Mono:wght@400;600&display=swap');@keyframes spin{to{transform:rotate(360deg);}}"}</style>
        <BengalClawLogo color={T.primary} size={36}/>
        <div style={{fontSize:16,color:T.textMain,fontWeight:700}}>Bengal<span style={{color:T.primary}}>Claw</span></div>
        <div style={{fontSize:13,color:T.textSub,fontWeight:500}}>Loading your data…</div>
        <div style={{width:32,height:32,border:`3px solid ${T.border}`,borderTopColor:T.primary,borderRadius:"50%",animation:"spin 0.8s linear infinite"}}/>
        {syncStatus==="error"&&(
          <div style={{fontSize:12,color:"#EF4444",marginTop:8,textAlign:"center",maxWidth:300}}>
            Database connection failed.<br/>Check your internet connection.
          </div>
        )}
      </div>
    );
  }
 
  return (
    <div style={{minHeight:"100vh",background:T.bg,color:T.textMain,fontFamily:"'Plus Jakarta Sans',sans-serif",transition:"background 0.25s,color 0.25s"}}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&family=IBM+Plex+Mono:wght@400;500;600&display=swap');
        *{box-sizing:border-box;margin:0;padding:0;}
        input::-webkit-outer-spin-button,input::-webkit-inner-spin-button{-webkit-appearance:none;}
        input::placeholder{color:#94A3B8;}
        select option{background:${T.card};color:${T.textMain};}
        ::-webkit-scrollbar{width:4px;height:4px;}::-webkit-scrollbar-track{background:transparent;}::-webkit-scrollbar-thumb{background:${T.border};border-radius:4px;}
        @keyframes fadeSlide{from{opacity:0;transform:translateY(8px);}to{opacity:1;transform:translateY(0);}}
        @keyframes pulse{0%,100%{opacity:1;}50%{opacity:0.3;}}
        .fade{animation:fadeSlide 0.25s ease;}
        .dadd{width:100%;background:transparent;border:1px dashed ${T.border};border-radius:10px;padding:10px;color:${T.textSub};font-size:13px;font-weight:600;cursor:pointer;font-family:inherit;transition:all 0.15s;}
        .dadd:hover{border-color:${T.primary};color:${T.primary};}
      `}</style>
 
      {/* NAVBAR */}
      <header style={{background:T.headerBg,borderBottom:`1px solid ${T.border}`,position:"sticky",top:0,zIndex:200,boxShadow:T.shadow}}>
        <div style={{maxWidth:1100,margin:"0 auto",padding:"0 20px",height:60,display:"flex",alignItems:"center",justifyContent:"space-between"}}>
          <div style={{display:"flex",alignItems:"center",gap:10}}>
            <BengalClawLogo color={T.primary} size={26}/>
            <span style={{fontSize:17,fontWeight:800,color:T.textMain,letterSpacing:"-0.03em"}}>Bengal<span style={{color:T.primary}}>Claw</span></span>
            <span style={{fontSize:10,fontWeight:600,color:T.textSub,background:T.chipBg,borderRadius:20,padding:"2px 8px",letterSpacing:"0.05em",textTransform:"uppercase",border:`1px solid ${T.border}`}}>Logistics</span>
          </div>
          <div style={{display:"flex",alignItems:"center",gap:12}}>
            <SyncBadge status={syncStatus}/>
            <div style={{display:"flex",alignItems:"center",gap:8,background:T.chipBg,border:`1px solid ${T.border}`,borderRadius:20,padding:"5px 14px"}}>
              <span style={{width:7,height:7,borderRadius:"50%",background:userColor,display:"inline-block"}}/>
              <span style={{fontSize:13,fontWeight:700,color:T.textMain}}>{currentUser}</span>
              <span style={{fontSize:11,color:T.textSub}}>·</span>
              <button onClick={onLogout} style={{background:"none",border:"none",cursor:"pointer",color:T.textSub,fontSize:12,fontFamily:"inherit",fontWeight:600,padding:0}}>Sign out</button>
            </div>
            <div style={{display:"flex",alignItems:"center",gap:6}}>
              <span style={{fontSize:12,color:T.textSub,fontWeight:500}}>Display:</span>
              <select value={dc} onChange={e=>setDc(e.target.value)} style={{background:T.inputBg,border:`1px solid ${T.border}`,borderRadius:8,color:T.textMain,padding:"5px 8px",fontSize:13,cursor:"pointer",fontFamily:"inherit"}}>
                {CURRENCIES.map(c=><option key={c}>{c}</option>)}
              </select>
            </div>
            <button onClick={()=>setShowFX(v=>!v)} style={{background:showFX?T.activeTab:T.chipBg,border:`1px solid ${showFX?T.primary:T.border}`,borderRadius:8,cursor:"pointer",color:showFX?T.primary:T.textSub,padding:"6px 12px",fontSize:12,fontFamily:"inherit",fontWeight:600,transition:"all 0.15s"}}>FX Rates</button>
            <button onClick={()=>setDark(d=>!d)} style={{background:T.chipBg,border:`1px solid ${T.border}`,borderRadius:20,cursor:"pointer",padding:"5px 10px",display:"flex",alignItems:"center",gap:6}}>
              <span style={{fontSize:14}}>{dark?"☀":"🌙"}</span>
              <span style={{fontSize:11,fontWeight:600,color:T.textSub}}>{dark?"Light":"Dark"}</span>
            </button>
          </div>
        </div>
      </header>
 
      {/* FX Panel */}
      {showFX&&(
        <div style={{background:T.card,borderBottom:`1px solid ${T.border}`,padding:"14px 20px"}}>
          <div style={{maxWidth:1100,margin:"0 auto"}}>
            <div style={{fontSize:11,fontWeight:700,color:T.primary,letterSpacing:"0.08em",textTransform:"uppercase",marginBottom:10}}>Exchange Rates (1 unit → JPY)</div>
            <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
              {CURRENCIES.filter(c=>c!=="JPY").map(c=>(
                <div key={c} style={{display:"flex",alignItems:"center",gap:6,background:T.bg,border:`1px solid ${T.border}`,borderRadius:8,padding:"6px 10px"}}>
                  <span style={{fontSize:12,fontWeight:700,color:T.textSub,minWidth:30}}>{c}</span>
                  <input type="number" value={fx[c]} onChange={e=>setFx(f=>({...f,[c]:Number(e.target.value)}))} style={{...inputBase,width:80,padding:"4px 8px",fontSize:13}}/>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
 
      <div style={{maxWidth:1100,margin:"0 auto",padding:"24px 20px 60px"}}>
 
        {/* FLIGHT SELECTOR */}
        <div style={{display:"flex",gap:8,marginBottom:20,alignItems:"center",flexWrap:"wrap"}}>
          <span style={{fontSize:12,fontWeight:600,color:T.textSub,marginRight:4}}>FLIGHTS</span>
          {flights.map((f,i)=>(
            <button key={f.id} onClick={()=>setActiveFlight(i)}
              style={{background:i===activeFlight?T.primary:"transparent",border:`1px solid ${i===activeFlight?T.primary:T.border}`,borderRadius:20,cursor:"pointer",padding:"5px 14px",fontSize:12,fontWeight:600,color:i===activeFlight?"#fff":T.textSub,transition:"all 0.15s",fontFamily:"inherit"}}>
              {f.flightId||f.flyerName||`Flight ${i+1}`}
            </button>
          ))}
          <button onClick={addFlight}
            style={{background:"transparent",border:`1px dashed ${T.border}`,borderRadius:20,cursor:"pointer",padding:"5px 14px",fontSize:12,fontWeight:600,color:T.textSub,fontFamily:"inherit",transition:"all 0.15s"}}
            onMouseEnter={e=>{e.currentTarget.style.borderColor=T.primary;e.currentTarget.style.color=T.primary;}}
            onMouseLeave={e=>{e.currentTarget.style.borderColor=T.border;e.currentTarget.style.color=T.textSub;}}>
            + New Flight
          </button>
          {flights.length>1&&(
            <button onClick={()=>deleteFlight(fl.id)}
              style={{background:"transparent",border:`1px solid ${T.danger}22`,borderRadius:20,cursor:"pointer",padding:"5px 12px",fontSize:12,fontWeight:600,color:T.danger,fontFamily:"inherit",opacity:0.7}}>Delete Flight</button>
          )}
        </div>
 
        {/* DASHBOARD HEADER */}
        <div style={{...cardStyle,marginBottom:20,padding:"20px 24px",position:"relative",overflow:"hidden"}}>
          <div style={{position:"absolute",top:0,right:0,width:200,height:"100%",background:`linear-gradient(135deg,transparent,${T.primary}08)`,pointerEvents:"none"}}/>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",flexWrap:"wrap",gap:16}}>
            <div>
              <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:6}}>
                <BengalClawLogo color={T.primary} size={18}/>
                <span style={{fontSize:11,fontWeight:700,color:T.primary,textTransform:"uppercase",letterSpacing:"0.08em"}}>Active Flight</span>
                {fl.created_by&&<UserBadge user={fl.created_by}/>}
              </div>
              <h1 style={{fontSize:22,fontWeight:800,color:T.textMain,letterSpacing:"-0.03em",marginBottom:4}}>
                {fl.flightId||"Untitled Flight"}
                {fl.flyerName&&<span style={{fontSize:14,fontWeight:500,color:T.textSub,marginLeft:10}}>· {fl.flyerName}</span>}
              </h1>
              <div style={{display:"flex",gap:12,alignItems:"center",flexWrap:"wrap"}}>
                <span style={{fontSize:13,color:T.textSub}}>✈ {fl.route||"Route not set"}</span>
                {fl.departDate&&<span style={{fontSize:12,background:T.chipBg,border:`1px solid ${T.border}`,borderRadius:6,padding:"2px 10px",color:T.textSub,fontWeight:600}}>Dep: {fl.departDate}</span>}
                {fl.returnDate&&<span style={{fontSize:12,background:T.chipBg,border:`1px solid ${T.border}`,borderRadius:6,padding:"2px 10px",color:T.textSub,fontWeight:600}}>Ret: {fl.returnDate}</span>}
              </div>
            </div>
            <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
              {[
                {label:"Total Revenue",val:show(calc.totalRevJPY),color:T.success,icon:"↑"},
                {label:"Total Cost",val:show(calc.totalCostJPY),color:T.danger,icon:"↓"},
                {label:"Net Profit",val:show(calc.profitJPY),color:profitColor,icon:calc.profitJPY>=0?"✓":"✗"},
                {label:"Total Paid",val:show(calc.totalPaidJPY),color:T.success,icon:"💳"},
                {label:"Total Due",val:show(calc.totalDueJPY),color:calc.totalDueJPY>0?T.danger:T.textSub,icon:"⚠"},
              ].map(s=>(
                <div key={s.label} style={{background:T.statBg,border:`1px solid ${s.label==="Total Due"&&calc.totalDueJPY>0?T.danger+"55":T.border}`,borderRadius:10,padding:"12px 16px",minWidth:110,textAlign:"right"}}>
                  <div style={{fontSize:10,fontWeight:700,color:T.textSub,textTransform:"uppercase",letterSpacing:"0.05em",marginBottom:5}}>{s.label}</div>
                  <div style={{fontFamily:T.monoFont,fontSize:15,fontWeight:700,color:s.color}}><span style={{fontSize:11,marginRight:3,opacity:0.6}}>{s.icon}</span>{s.val}</div>
                </div>
              ))}
            </div>
          </div>
          <div style={{marginTop:16,paddingTop:16,borderTop:`1px solid ${T.border}`}}>
            <div style={{display:"flex",justifyContent:"space-between",marginBottom:6}}>
              <span style={{fontSize:11,fontWeight:600,color:T.textSub,textTransform:"uppercase",letterSpacing:"0.05em"}}>Cargo Utilization</span>
              <span style={{fontSize:11,fontFamily:T.monoFont,color:T.textSub}}>{calc.totalWeightKg.toFixed(1)} / {calc.totalCapKg} kg · {calc.util.toFixed(1)}%</span>
            </div>
            <div style={{height:6,background:T.statBg,borderRadius:99,border:`1px solid ${T.border}`,overflow:"hidden"}}>
              <div style={{height:"100%",width:calc.util+"%",background:`linear-gradient(90deg,${T.primary},${T.success})`,borderRadius:99,transition:"width 0.4s ease"}}/>
            </div>
          </div>
        </div>
 
        {/* TAB NAV */}
        <div style={{display:"flex",gap:2,marginBottom:20,background:T.card,borderRadius:10,padding:4,border:`1px solid ${T.border}`,width:"fit-content",boxShadow:T.shadow}}>
          {TABS.map(t=>(
            <button key={t.id} onClick={()=>setTab(t.id)}
              style={{background:tab===t.id?T.activeTab:"transparent",border:"none",cursor:"pointer",padding:"7px 16px",borderRadius:8,fontSize:13,fontWeight:600,color:tab===t.id?T.activeTabText:T.textSub,fontFamily:"inherit",transition:"all 0.15s",display:"flex",alignItems:"center",gap:6,whiteSpace:"nowrap"}}>
              <span style={{fontSize:14}}>{t.icon}</span>{t.label}
            </button>
          ))}
        </div>
 
        {/* ═══ FLIGHT TAB ═══ */}
        {tab==="flight"&&(
          <div style={{display:"flex",flexDirection:"column",gap:16}} className="fade">
            <div style={cardStyle}>
              <h3 style={{fontSize:14,fontWeight:700,color:T.textMain,marginBottom:16,paddingBottom:12,borderBottom:`1px solid ${T.border}`}}>Flight Information</h3>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:14,marginBottom:14}}>
                <Field label="Flight ID / Name" value={fl.flightId} onChange={v=>setFl({flightId:v})} placeholder="e.g. BC-2024-06" T={T}/>
                <Field label="Flyer Name" value={fl.flyerName} onChange={v=>setFl({flyerName:v})} placeholder="e.g. Rahman Ali" T={T}/>
                <Field label="Route" value={fl.route} onChange={v=>setFl({route:v})} placeholder="China → Bangladesh" T={T}/>
                <Field label="Departure Date" value={fl.departDate} onChange={v=>setFl({departDate:v})} type="date" T={T}/>
                <Field label="Return Date" value={fl.returnDate} onChange={v=>setFl({returnDate:v})} type="date" T={T}/>
                <CurField label="Ticket Cost" value={fl.ticketCost} onChange={v=>setFl({ticketCost:v})} cur={fl.ticketCur} onCurChange={v=>setFl({ticketCur:v})} T={T}/>
              </div>
              <MetaLine item={fl} T={T}/>
            </div>
            <div style={cardStyle}>
              <h3 style={{fontSize:14,fontWeight:700,color:T.textMain,marginBottom:16,paddingBottom:12,borderBottom:`1px solid ${T.border}`}}>Luggage Bags</h3>
              {(fl.luggage||[]).map((bag,i)=>(
                <div key={bag.id} style={{background:T.bg,border:`1px solid ${T.border}`,borderRadius:10,padding:16,marginBottom:10}}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
                    <span style={{fontSize:12,fontWeight:700,color:T.textSub,textTransform:"uppercase",letterSpacing:"0.05em"}}>Bag {i+1}</span>
                    {(fl.luggage||[]).length>1&&<button onClick={()=>setFl(f=>({...f,luggage:(f.luggage||[]).filter((_,j)=>j!==i)}))} style={{background:"none",border:`1px solid ${T.danger}44`,borderRadius:6,cursor:"pointer",color:T.danger,fontSize:12,padding:"3px 10px",fontFamily:"inherit",fontWeight:600}}>Remove</button>}
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr 1fr",gap:12}}>
                    <Field label="Free Allowance (kg)" value={bag.allowedKg} onChange={v=>setLug(i,{allowedKg:v})} type="number" T={T}/>
                    <Field label="Extra Bags (kg)" value={bag.extraKg} onChange={v=>setLug(i,{extraKg:v})} type="number" T={T}/>
                    <Field label="Extra Fee / kg" value={bag.extraFeePer} onChange={v=>setLug(i,{extraFeePer:v})} type="number" T={T}/>
                    <div><label style={labelSt}>Currency</label><select value={bag.extraCur} onChange={e=>setLug(i,{extraCur:e.target.value})} style={{...inputBase,cursor:"pointer"}}>{CURRENCIES.map(c=><option key={c}>{c}</option>)}</select></div>
                  </div>
                  <div style={{marginTop:10,fontSize:12,color:T.textSub}}>Capacity: <b style={{color:T.primary}}>{Number(bag.allowedKg||0)+Number(bag.extraKg||0)} kg</b>{Number(bag.extraKg)>0&&<> · Extra fee: <b style={{color:T.danger}}>{show(toJPY(Number(bag.extraKg)*Number(bag.extraFeePer||0),bag.extraCur,fx))}</b></>}</div>
                </div>
              ))}
              <button className="dadd" onClick={()=>setFl(f=>({...f,luggage:[...f.luggage,newLuggage()]}))}>+ Add Bag</button>
              <div style={{marginTop:14,display:"flex",gap:24,padding:"12px 16px",background:T.statBg,borderRadius:10,border:`1px solid ${T.border}`}}>
                {[["Total Capacity",`${calc.totalCapKg} kg`,T.primary],["Weight Used",`${calc.totalWeightKg.toFixed(1)} kg`,T.textMain],["Remaining",`${(calc.totalCapKg-calc.totalWeightKg).toFixed(1)} kg`,T.success]].map(([l,v,c])=>(
                  <div key={l}><div style={{fontSize:10,fontWeight:700,color:T.textSub,textTransform:"uppercase",letterSpacing:"0.05em",marginBottom:4}}>{l}</div><div style={{fontFamily:T.monoFont,fontWeight:700,fontSize:16,color:c}}>{v}</div></div>
                ))}
              </div>
            </div>
          </div>
        )}
 
        {/* ═══ COSTS TAB ═══ */}
        {tab==="costs"&&(
          <div style={{display:"flex",flexDirection:"column",gap:16}} className="fade">
            <div style={cardStyle}>
              <h3 style={{fontSize:14,fontWeight:700,color:T.textMain,marginBottom:16,paddingBottom:12,borderBottom:`1px solid ${T.border}`}}>Flight Cost Breakdown</h3>
              {[{label:"✈ Flyer Ticket",val:calc.ticketJPY,sub:`${fl.ticketCost||0} ${fl.ticketCur} · Set in Flight tab`},...(calc.extraLugJPY>0?[{label:"🧳 Extra Luggage",val:calc.extraLugJPY,sub:"Set in Flight tab"}]:[])].map((row,i)=>(
                <div key={i} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"12px 14px",background:T.statBg,borderRadius:8,marginBottom:8,border:`1px solid ${T.border}`}}>
                  <div><div style={{fontSize:13,fontWeight:600,color:T.textMain}}>{row.label}</div><div style={{fontSize:11,color:T.textSub,marginTop:2}}>{row.sub}</div></div>
                  <div style={{fontFamily:T.monoFont,fontWeight:700,fontSize:14,color:T.danger}}>{show(row.val)}</div>
                </div>
              ))}
              <div style={{fontSize:11,fontWeight:700,color:T.textSub,textTransform:"uppercase",letterSpacing:"0.05em",marginTop:16,marginBottom:10}}>Variable Costs</div>
              {(fl.extraCosts||[]).map((cost,i)=>(
                <div key={cost.id} style={{marginBottom:10}}>
                  <div style={{display:"grid",gridTemplateColumns:"2fr 1.5fr 80px 100px 36px",gap:8,alignItems:"flex-end"}}>
                    <div>{i===0&&<label style={labelSt}>Cost Label</label>}<input value={cost.label} onChange={e=>setCost(i,{label:e.target.value})} style={inputBase} placeholder="e.g. Hotel" onFocus={e=>e.target.style.borderColor=T.primary} onBlur={e=>e.target.style.borderColor=T.border}/></div>
                    <div>{i===0&&<label style={labelSt}>Amount</label>}<input type="number" value={cost.amount} onChange={e=>setCost(i,{amount:e.target.value})} style={inputBase} placeholder="0" onFocus={e=>e.target.style.borderColor=T.primary} onBlur={e=>e.target.style.borderColor=T.border}/></div>
                    <div>{i===0&&<label style={labelSt}>Cur</label>}<select value={cost.currency} onChange={e=>setCost(i,{currency:e.target.value})} style={{...inputBase,cursor:"pointer"}}>{CURRENCIES.map(c=><option key={c}>{c}</option>)}</select></div>
                    <div>{i===0&&<label style={labelSt}>= {dc}</label>}<div style={{...inputBase,background:T.statBg,color:T.danger,fontFamily:T.monoFont,fontSize:13}}>{show(toJPY(cost.amount,cost.currency,fx))}</div></div>
                    <div>{i===0&&<label style={{...labelSt,opacity:0}}>x</label>}<button onClick={()=>setFl(f=>({...f,extraCosts:(f.extraCosts||[]).filter((_,j)=>j!==i)}))} style={{width:36,height:38,background:"none",border:`1px solid ${T.danger}33`,borderRadius:8,cursor:"pointer",color:T.danger,fontSize:16,display:"flex",alignItems:"center",justifyContent:"center"}}>×</button></div>
                  </div>
                  <MetaLine item={cost} T={T}/>
                </div>
              ))}
              <button className="dadd" onClick={()=>setFl(f=>({...f,extraCosts:[...f.extraCosts,newCost("New Cost","RMB")]}))}>+ Add Cost</button>
              <div style={{marginTop:20,padding:"16px 20px",background:dark?"rgba(239,68,68,0.08)":"#FEF2F2",border:`1px solid ${T.danger}33`,borderRadius:10,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                <div>
                  <div style={{fontSize:13,fontWeight:700,color:T.danger}}>Total Flight Cost</div>
                  <div style={{fontSize:11,color:T.textSub,marginTop:3}}>Break-even: <b style={{color:T.warning}}>{calc.totalCapKg>0?show(calc.totalCostJPY/calc.totalCapKg):"—"}</b> / kg at full capacity</div>
                </div>
                <div style={{fontFamily:T.monoFont,fontSize:24,fontWeight:800,color:T.danger}}>{show(calc.totalCostJPY)}</div>
              </div>
            </div>
          </div>
        )}
 
        {/* ═══ SHIPMENTS TAB ═══ */}
        {tab==="shipments"&&(
          <div style={{display:"flex",flexDirection:"column",gap:14}} className="fade">
            <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
              <span style={{fontSize:12,color:T.textSub,fontWeight:600}}>Filter:</span>
              {["all",...USERS].map(u=>(
                <button key={u} onClick={()=>setUserFilter(u)}
                  style={{background:userFilter===u?T.primary:T.chipBg,border:`1px solid ${userFilter===u?T.primary:T.border}`,borderRadius:20,cursor:"pointer",padding:"4px 14px",fontSize:12,fontWeight:600,color:userFilter===u?"#fff":T.textSub,fontFamily:"inherit",transition:"all 0.15s"}}>
                  {u==="all"?"All":u}
                </button>
              ))}
              <span style={{fontSize:11,color:T.textSub,marginLeft:4}}>({(fl.shipments||[]).filter(s=>userFilter==="all"||s.created_by===userFilter).length} shown)</span>
            </div>
 
            {(fl.shipments||[]).filter(s=>userFilter==="all"||s.created_by===userFilter).map((s,displayIdx)=>{
              const si=fl.shipments.indexOf(s);
              const row=calc.shipRows[si]||{};
              return (
                <div key={s.id} style={cardStyle}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14,paddingBottom:12,borderBottom:`1px solid ${T.border}`}}>
                    <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                      <span style={{background:T.primary,color:"#fff",borderRadius:6,width:24,height:24,display:"flex",alignItems:"center",justifyContent:"center",fontSize:11,fontWeight:800}}>{displayIdx+1}</span>
                      <span style={{fontSize:14,fontWeight:700,color:T.textMain}}>{s.customerName||`Shipment ${displayIdx+1}`}</span>
                      {s.weightKg&&<span style={{fontSize:11,background:T.chipBg,border:`1px solid ${T.border}`,borderRadius:20,padding:"2px 10px",color:T.textSub,fontWeight:600}}>{s.weightKg} kg</span>}
                      <PayBadge status={row.status||"due"}/>
                      <UserBadge user={s.created_by}/>
                    </div>
                    {(fl.shipments||[]).length>1&&<button onClick={()=>setFl(f=>({...f,shipments:(f.shipments||[]).filter((_,j)=>j!==si)}))} style={{background:"none",border:`1px solid ${T.danger}44`,borderRadius:6,cursor:"pointer",color:T.danger,fontSize:12,padding:"4px 12px",fontFamily:"inherit",fontWeight:600}}>Remove</button>}
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:12}}>
                    <Field label="Customer Name" value={s.customerName} onChange={v=>setShip(si,{customerName:v})} placeholder="e.g. Karim Traders" T={T}/>
                    <Field label="Item Description" value={s.description} onChange={v=>setShip(si,{description:v})} placeholder="e.g. Clothes, Electronics" T={T}/>
                  </div>
                  <div style={{background:T.statBg,border:`1px solid ${T.border}`,borderRadius:10,padding:14,marginBottom:12}}>
                    <div style={{fontSize:11,fontWeight:700,color:T.textSub,textTransform:"uppercase",letterSpacing:"0.05em",marginBottom:12}}>Pricing</div>
                    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr 1fr",gap:10}}>
                      <Field label="Weight (kg)" value={s.weightKg} onChange={v=>setShip(si,{weightKg:v})} type="number" placeholder="0" T={T}/>
                      <Field label="Rate / kg" value={s.ratePerKg} onChange={v=>setShip(si,{ratePerKg:v})} type="number" placeholder="0" T={T}/>
                      <Field label="Item Count" value={s.itemCount} onChange={v=>setShip(si,{itemCount:v})} type="number" placeholder="0" T={T}/>
                      <Field label="Rate / item" value={s.ratePerItem} onChange={v=>setShip(si,{ratePerItem:v})} type="number" placeholder="0" T={T}/>
                    </div>
                    <div style={{marginTop:10,display:"flex",alignItems:"center",gap:8}}>
                      <span style={{fontSize:12,color:T.textSub,fontWeight:500}}>Charge currency:</span>
                      <select value={s.rateCur} onChange={e=>setShip(si,{rateCur:e.target.value})} style={{...inputBase,width:"auto",padding:"6px 10px",fontSize:13,cursor:"pointer"}}>{CURRENCIES.map(c=><option key={c}>{c}</option>)}</select>
                    </div>
                  </div>
                  <div style={{background:T.statBg,border:`1px solid ${T.border}`,borderRadius:10,padding:14,marginBottom:12}}>
                    <div style={{fontSize:11,fontWeight:700,color:T.textSub,textTransform:"uppercase",letterSpacing:"0.05em",marginBottom:12}}>Payment Tracking</div>
                    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr 1fr",gap:10,marginBottom:10}}>
                      <div><label style={labelSt}>Total Amount</label><div style={{...inputBase,background:T.card,fontFamily:T.monoFont,fontWeight:700,color:T.textMain}}>{show(row.revenueJPY||0)}</div></div>
                      <Field label="Amount Paid" value={s.amountPaid} onChange={v=>setShip(si,{amountPaid:v})} type="number" placeholder="0" T={T}/>
                      <div><label style={labelSt}>Amount Due</label><div style={{...inputBase,background:T.card,fontFamily:T.monoFont,fontWeight:700,color:(row.dueJPY||0)>0?T.danger:T.success}}>{show(row.dueJPY||0)}</div></div>
                      <div><label style={labelSt}>Status</label><div style={{padding:"9px 12px",borderRadius:8,border:`1px solid ${T.border}`,display:"flex",alignItems:"center"}}><PayBadge status={row.status||"due"}/></div></div>
                    </div>
                    <Field label="Payment Notes" value={s.paymentNotes||""} onChange={v=>setShip(si,{paymentNotes:v})} placeholder="e.g. Cash received, bank transfer…" T={T}/>
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                    <div>
                      <label style={labelSt}>Customs / Duties</label>
                      <div style={{display:"flex",gap:6}}>
                        <input type="number" value={s.customsDuty} onChange={e=>setShip(si,{customsDuty:e.target.value})} placeholder="0" style={inputBase} onFocus={e=>e.target.style.borderColor=T.primary} onBlur={e=>e.target.style.borderColor=T.border}/>
                        <select value={s.customsCur} onChange={e=>setShip(si,{customsCur:e.target.value})} style={{...inputBase,width:72,padding:"9px 6px",cursor:"pointer"}}>{CURRENCIES.map(c=><option key={c}>{c}</option>)}</select>
                      </div>
                    </div>
                    <Field label="Notes" value={s.notes} onChange={v=>setShip(si,{notes:v})} placeholder="Optional" T={T}/>
                  </div>
                  {(s.weightKg||s.itemCount)&&(
                    <div style={{marginTop:14,display:"flex",gap:0,border:`1px solid ${T.border}`,borderRadius:10,overflow:"hidden"}}>
                      {[["Revenue",show(row.revenueJPY||0),T.success],["Customs","−"+show(row.customsJPY||0),T.danger],["Net",show(row.netJPY||0),(row.netJPY||0)>=0?T.success:T.danger],["Paid",show(row.paidJPY||0),T.success],["Due",show(row.dueJPY||0),(row.dueJPY||0)>0?T.danger:T.textSub]].map(([l,v,c],idx,arr)=>(
                        <div key={l} style={{flex:1,padding:"10px 12px",background:T.statBg,borderRight:idx<arr.length-1?`1px solid ${T.border}`:"none"}}>
                          <div style={{fontSize:10,fontWeight:700,color:T.textSub,textTransform:"uppercase",letterSpacing:"0.05em",marginBottom:4}}>{l}</div>
                          <div style={{fontFamily:T.monoFont,fontWeight:700,fontSize:13,color:c}}>{v}</div>
                        </div>
                      ))}
                    </div>
                  )}
                  <MetaLine item={s} T={T}/>
                </div>
              );
            })}
            <button className="dadd" onClick={()=>setFl(f=>({...f,shipments:[...f.shipments,newShipment(currentUser)]}))}>+ Add Shipment</button>
          </div>
        )}
 
        {/* ═══ SUMMARY TAB ═══ */}
        {tab==="summary"&&(
          <div style={{display:"flex",flexDirection:"column",gap:16}} className="fade">
            <div style={{...cardStyle,background:calc.profitJPY>=0?(dark?"rgba(34,197,94,0.08)":"rgba(22,163,74,0.04)"):(dark?"rgba(239,68,68,0.08)":"rgba(220,38,38,0.04)"),border:`1px solid ${calc.profitJPY>=0?T.success:T.danger}33`,padding:"24px 28px"}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                <div>
                  <div style={{fontSize:11,fontWeight:700,color:profitColor,textTransform:"uppercase",letterSpacing:"0.08em",marginBottom:8}}>Net Profit · {fl.flightId||"This Flight"}</div>
                  <div style={{fontFamily:T.monoFont,fontSize:38,fontWeight:800,color:profitColor,letterSpacing:"-0.02em"}}>{show(calc.profitJPY)}</div>
                  <div style={{fontSize:13,color:T.textSub,marginTop:8,display:"flex",gap:16}}>
                    <span>{calc.profitJPY>=0?"✓ Profitable":"✗ Loss"}</span>
                    <span>Margin: <b style={{color:profitColor}}>{calc.marginPct.toFixed(1)}%</b></span>
                  </div>
                </div>
                <div style={{textAlign:"center"}}>
                  <div style={{fontFamily:T.monoFont,fontSize:32,fontWeight:700,color:calc.util>85?T.success:T.warning}}>{calc.util.toFixed(0)}%</div>
                  <div style={{fontSize:11,color:T.textSub,fontWeight:600}}>Cargo Full</div>
                </div>
              </div>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:12}}>
              <StatCard label="Total Revenue" value={show(calc.totalRevJPY)} sub={`${(fl.shipments||[]).length} shipment(s)`} color={T.success} icon="↑"/>
              <StatCard label="Total Flight Cost" value={show(calc.totalCostJPY)} sub="All expenses" color={T.danger} icon="↓"/>
              <StatCard label="Customs Paid" value={show(calc.totalCustomsJPY)} sub="All duties" color={T.warning} icon="⚖"/>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:12}}>
              <StatCard label="Total Collected" value={show(calc.totalPaidJPY)} sub="Payments received" color={T.success} icon="💳"/>
              <StatCard label="Total Due" value={show(calc.totalDueJPY)} sub={calc.totalDueJPY>0?"⚠ Pending collection":"All clear ✓"} color={calc.totalDueJPY>0?T.danger:T.success} icon="⚠"/>
              <StatCard label="Break-even Rate" value={calc.totalCapKg>0?show(calc.totalCostJPY/calc.totalCapKg):"—"} sub="Per kg to cover costs" color={T.warning}/>
            </div>
            <div style={cardStyle}>
              <h3 style={{fontSize:14,fontWeight:700,color:T.textMain,marginBottom:14,paddingBottom:12,borderBottom:`1px solid ${T.border}`}}>Cost Breakdown</h3>
              {[{label:"Flyer Ticket",val:calc.ticketJPY},{label:"Extra Luggage Fees",val:calc.extraLugJPY},...(fl.extraCosts||[]).map(c=>({label:c?.label||"",val:toJPY(c?.amount||0,c?.currency||"BDT",fx)}))].map((row,i)=>(
                <div key={i} style={{display:"flex",justifyContent:"space-between",padding:"9px 0",borderBottom:`1px solid ${T.border}`}}>
                  <span style={{fontSize:13,color:T.textSub}}>{row.label}</span>
                  <span style={{fontFamily:T.monoFont,fontSize:13,fontWeight:600,color:T.textMain}}>{show(row.val)}</span>
                </div>
              ))}
              <div style={{display:"flex",justifyContent:"space-between",padding:"12px 0 0",marginTop:4}}>
                <span style={{fontSize:13,fontWeight:700,color:T.danger}}>TOTAL COSTS</span>
                <span style={{fontFamily:T.monoFont,fontSize:15,fontWeight:800,color:T.danger}}>{show(calc.totalCostJPY)}</span>
              </div>
            </div>
            <div style={cardStyle}>
              <h3 style={{fontSize:14,fontWeight:700,color:T.textMain,marginBottom:14,paddingBottom:12,borderBottom:`1px solid ${T.border}`}}>Customer Breakdown</h3>
              <div style={{overflowX:"auto"}}>
                <table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}>
                  <thead><tr style={{background:T.statBg}}>{["#","Customer","By","Weight","Revenue","Paid","Due","Status"].map(h=>(<th key={h} style={{textAlign:"left",padding:"8px 12px",fontSize:10,fontWeight:700,letterSpacing:"0.06em",textTransform:"uppercase",color:T.textSub,border:`1px solid ${T.border}`}}>{h}</th>))}</tr></thead>
                  <tbody>
                    {calc.shipRows.map((r,i)=>(
                      <tr key={i} style={{borderBottom:`1px solid ${T.border}`}}>
                        <td style={{padding:"10px 12px",color:T.textSub,fontWeight:600,border:`1px solid ${T.border}`}}>{i+1}</td>
                        <td style={{padding:"10px 12px",fontWeight:700,border:`1px solid ${T.border}`}}>{r.customerName||"—"}</td>
                        <td style={{padding:"10px 12px",border:`1px solid ${T.border}`}}><UserBadge user={r.created_by}/></td>
                        <td style={{padding:"10px 12px",fontFamily:T.monoFont,border:`1px solid ${T.border}`}}>{r.weightKg||0} kg</td>
                        <td style={{padding:"10px 12px",fontFamily:T.monoFont,color:T.success,fontWeight:700,border:`1px solid ${T.border}`}}>{show(r.revenueJPY)}</td>
                        <td style={{padding:"10px 12px",fontFamily:T.monoFont,color:T.success,border:`1px solid ${T.border}`}}>{show(r.paidJPY)}</td>
                        <td style={{padding:"10px 12px",fontFamily:T.monoFont,color:(r.dueJPY||0)>0?T.danger:T.textSub,fontWeight:(r.dueJPY||0)>0?700:400,border:`1px solid ${T.border}`}}>{show(r.dueJPY)}</td>
                        <td style={{padding:"10px 12px",border:`1px solid ${T.border}`}}><PayBadge status={r.status||"due"}/></td>
                      </tr>
                    ))}
                    <tr style={{background:T.statBg}}>
                      <td colSpan={4} style={{padding:"10px 12px",border:`1px solid ${T.border}`,color:T.textSub,fontSize:11,textTransform:"uppercase",fontWeight:700}}>Totals</td>
                      <td style={{padding:"10px 12px",fontFamily:T.monoFont,color:T.success,fontWeight:800,border:`1px solid ${T.border}`}}>{show(calc.totalRevJPY)}</td>
                      <td style={{padding:"10px 12px",fontFamily:T.monoFont,color:T.success,fontWeight:800,border:`1px solid ${T.border}`}}>{show(calc.totalPaidJPY)}</td>
                      <td style={{padding:"10px 12px",fontFamily:T.monoFont,color:calc.totalDueJPY>0?T.danger:T.textSub,fontWeight:800,border:`1px solid ${T.border}`}}>{show(calc.totalDueJPY)}</td>
                      <td style={{padding:"10px 12px",border:`1px solid ${T.border}`}}/>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
            {flights.length>1&&(
              <div style={cardStyle}>
                <h3 style={{fontSize:14,fontWeight:700,color:T.textMain,marginBottom:14,paddingBottom:12,borderBottom:`1px solid ${T.border}`}}>All Flights</h3>
                {flights.map((f,i)=>{const c=calcFlight(f);return(
                  <div key={f.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 0",borderBottom:`1px solid ${T.border}`}}>
                    <div><span style={{fontWeight:700}}>{f.flightId||f.flyerName||`Flight ${i+1}`}</span><span style={{fontSize:12,color:T.textSub,marginLeft:8}}>{f.route}</span>{f.departDate&&<span style={{fontSize:11,color:T.textSub,marginLeft:8}}>· {f.departDate}</span>}</div>
                    <div style={{display:"flex",gap:20}}>
                      <div style={{textAlign:"right"}}><div style={{fontSize:10,color:T.textSub}}>Revenue</div><div style={{fontFamily:T.monoFont,fontWeight:700,color:T.success,fontSize:13}}>{show(c.totalRevJPY)}</div></div>
                      <div style={{textAlign:"right"}}><div style={{fontSize:10,color:T.textSub}}>Profit</div><div style={{fontFamily:T.monoFont,fontWeight:700,color:c.profitJPY>=0?T.success:T.danger,fontSize:13}}>{show(c.profitJPY)}</div></div>
                      <div style={{textAlign:"right"}}><div style={{fontSize:10,color:T.textSub}}>Due</div><div style={{fontFamily:T.monoFont,fontWeight:700,color:c.totalDueJPY>0?T.danger:T.textSub,fontSize:13}}>{show(c.totalDueJPY)}</div></div>
                    </div>
                  </div>
                );})}
                <div style={{display:"flex",justifyContent:"space-between",padding:"14px 0 0",marginTop:4}}>
                  <span style={{fontWeight:700,fontSize:13}}>TOTAL ALL FLIGHTS</span>
                  <span style={{fontFamily:T.monoFont,fontWeight:800,fontSize:16,color:(flights||[]).reduce((s,f)=>s+(calcFlight(f)?.profitJPY||0),0)>=0?T.success:T.danger}}>{show((flights||[]).reduce((s,f)=>s+(calcFlight(f)?.profitJPY||0),0))}</span>
                </div>
              </div>
            )}
          </div>
        )}
 
        {/* ═══ AI / QUICK ENTRY TAB ═══ */}
        {tab==="ai"&&(
          <div style={{display:"flex",flexDirection:"column",gap:16}} className="fade">
            <div style={{...cardStyle,display:"flex",flexDirection:"column",height:600}}>
              <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:12,paddingBottom:12,borderBottom:`1px solid ${T.border}`}}>
                <div style={{width:8,height:8,background:T.success,borderRadius:"50%"}}/>
                <span style={{fontSize:13,fontWeight:700,color:T.textMain}}>Bengal Claw AI · Quick Entry</span>
                <span style={{fontSize:11,color:T.textSub,background:T.chipBg,borderRadius:20,padding:"2px 10px",border:`1px solid ${T.border}`}}>as {currentUser}</span>
              </div>
              <div style={{background:T.statBg,border:`1px solid ${T.border}`,borderRadius:10,padding:"10px 14px",marginBottom:12,fontSize:12,color:T.textSub,lineHeight:1.8}}>
                <b style={{color:T.primary}}>📝 Quick Entry:</b> <span style={{fontFamily:T.monoFont,fontSize:11}}>"Add Siam 10kg 800/kg"</span> · <span style={{fontFamily:T.monoFont,fontSize:11}}>"Add Riyad 5kg 900/kg paid 3000"</span> · <span style={{fontFamily:T.monoFont,fontSize:11}}>"Add Nadia 8kg 750/kg fully paid"</span>
              </div>
              <div style={{flex:1,overflowY:"auto",display:"flex",flexDirection:"column",gap:12,paddingRight:4}}>
                {aiMsgs.map((m,i)=>(
                  <div key={i} style={{display:"flex",justifyContent:m.role==="user"?"flex-end":"flex-start"}}>
                    <div style={{maxWidth:"82%",padding:"12px 16px",lineHeight:1.65,fontSize:14,whiteSpace:"pre-wrap",borderRadius:m.role==="user"?"16px 16px 4px 16px":"16px 16px 16px 4px",background:m.role==="user"?T.primary:T.statBg,color:m.role==="user"?"#fff":T.textMain,border:m.role==="user"?"none":`1px solid ${T.border}`,fontWeight:m.role==="user"?500:400}}>{m.content}</div>
                  </div>
                ))}
                {aiLoading&&<div style={{display:"flex"}}><div style={{background:T.statBg,border:`1px solid ${T.border}`,borderRadius:"16px 16px 16px 4px",padding:"12px 16px",color:T.textSub,fontSize:14}}>Thinking…</div></div>}
                {pendingEntry&&(
                  <div style={{display:"flex",gap:10,paddingLeft:4}}>
                    <button onClick={confirmEntry} style={{background:T.success,border:"none",borderRadius:8,cursor:"pointer",color:"#fff",padding:"10px 20px",fontSize:13,fontFamily:"inherit",fontWeight:700}}>✓ Confirm & Save</button>
                    <button onClick={()=>setPendingEntry(null)} style={{background:"none",border:`1px solid ${T.border}`,borderRadius:8,cursor:"pointer",color:T.textSub,padding:"10px 16px",fontSize:13,fontFamily:"inherit",fontWeight:600}}>✕ Cancel</button>
                  </div>
                )}
                <div ref={chatEnd}/>
              </div>
              <div style={{marginTop:14,borderTop:`1px solid ${T.border}`,paddingTop:14}}>
                <div style={{display:"flex",gap:6,marginBottom:10,flexWrap:"wrap"}}>
                  {["Is my margin good?","What's my break-even?","Add Siam 10kg 800/kg","Add Riyad 5kg 900/kg paid 3000","How to fill remaining space?"].map(q=>(
                    <button key={q} onClick={()=>setAiInput(q)}
                      style={{background:T.chipBg,border:`1px solid ${T.border}`,borderRadius:16,padding:"4px 12px",fontSize:11,color:T.textSub,cursor:"pointer",fontFamily:"inherit",fontWeight:600,transition:"all 0.15s"}}
                      onMouseEnter={e=>{e.currentTarget.style.borderColor=T.primary;e.currentTarget.style.color=T.primary;}}
                      onMouseLeave={e=>{e.currentTarget.style.borderColor=T.border;e.currentTarget.style.color=T.textSub;}}>
                      {q}
                    </button>
                  ))}
                </div>
                <div style={{display:"flex",gap:10}}>
                  <input value={aiInput} onChange={e=>setAiInput(e.target.value)} onKeyDown={e=>e.key==="Enter"&&!e.shiftKey&&sendAI()}
                    placeholder={`Ask anything, or "Add [name] [kg] [rate]/kg paid [amount]"…`}
                    style={{...inputBase,flex:1}} onFocus={e=>e.target.style.borderColor=T.primary} onBlur={e=>e.target.style.borderColor=T.border}/>
                  <button onClick={sendAI} disabled={!aiInput.trim()||aiLoading}
                    style={{background:T.primary,border:"none",borderRadius:8,cursor:"pointer",color:"#fff",padding:"0 20px",fontSize:13,fontFamily:"inherit",fontWeight:700,opacity:(!aiInput.trim()||aiLoading)?0.4:1,transition:"all 0.15s",whiteSpace:"nowrap"}}>Send ↑</button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
 
      <div style={{borderTop:`1px solid ${T.border}`,background:T.card,padding:"12px 20px",textAlign:"center"}}>
        <span style={{fontSize:11,color:T.textSub}}>Bengal Claw Logistics · Air Cargo Management · China → Bangladesh · {currentUser} · <span style={{color:syncStatus==="live"?T.success:T.textSub}}>● Live sync</span></span>
      </div>
    </div>
  );
}
 
// ─────────────────────────────────────────────────────────────────────────────
// ROOT — persists user in localStorage, SDK loads before anything renders
// ─────────────────────────────────────────────────────────────────────────────
const LS_USER = "bc_current_user"; // localStorage key for session
 
export default function App(){
  const [sdkReady, setSdkReady]       = useState(false);
  // Restore user from localStorage immediately — no flash to login screen
  // Validate the stored name is a known user to prevent stale/corrupted values
  const [loggedInUser, setLoggedInUser] = useState(()=>{
    try {
      const stored = localStorage.getItem(LS_USER);
      // Only restore if it's a valid known user
      return (stored && CREDENTIALS[stored]) ? stored : null;
    } catch { return null; }
  });
 
  // Pure fetch REST — no SDK to load, ready immediately on mount
  useEffect(()=>{
    console.log("✅ Bengal Claw starting. DB:", window._bengalSB ? "ready" : "not ready");
    setSdkReady(true);
  },[]);
 
  function handleLogin(user){
    try { localStorage.setItem(LS_USER, user); } catch {}
    setLoggedInUser(user);
  }
 
  function handleLogout(){
    try { localStorage.removeItem(LS_USER); } catch {}
    setLoggedInUser(null);
  }
 
  // ── Spinner while SDK loads (< 1s usually) ────────────────────────────────
  if(!sdkReady){
    return (
      <div style={{minHeight:"100vh",background:"#0F172A",display:"flex",alignItems:"center",justifyContent:"center",flexDirection:"column",gap:16,fontFamily:"sans-serif"}}>
        <style>{"@keyframes spin{to{transform:rotate(360deg);}}"}</style>
        <BengalClawLogo color="#3B82F6" size={36}/>
        <div style={{fontSize:14,color:"#94A3B8",fontWeight:600}}>Connecting to database…</div>
        <div style={{width:28,height:28,border:"3px solid #334155",borderTopColor:"#3B82F6",borderRadius:"50%",animation:"spin 0.8s linear infinite"}}/>
      </div>
    );
  }
 
  if(!loggedInUser) return <LoginScreen onLogin={handleLogin} onResetDB={()=>{}}/>;
  return <MainApp currentUser={loggedInUser} onLogout={handleLogout}/>;
}
 