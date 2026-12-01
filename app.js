// Kuatal - Keungan Digital | KKN 41 UNPAND
// Masukkan Supabase Project URL dan anon/publishable key di bawah.
const SUPABASE_URL = "https://qvnnvbmhewxmwjveofqq.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_zDBjMo7V2z2esNkn0eOIiA_y6lIktqg";
const configured = SUPABASE_URL.startsWith("https://") && !SUPABASE_URL.includes("GANTI_") && !SUPABASE_ANON_KEY.includes("GANTI_");
const db = configured ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
const $ = id => document.getElementById(id);
let user=null, org=null, role=null, accounts=[], entries=[], lines=[];
const money=n=>new Intl.NumberFormat("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0}).format(Number(n||0));
function msg(id,text,bad=true){$(id).textContent=text;$(id).style.color=bad?"#b42318":"#27745b"}
function show(id){document.querySelectorAll(".view").forEach(v=>v.classList.toggle("hide",v.id!=="view-"+id))}
async function init(){
 if(!configured){$("setup").classList.remove("hide");$("auth").classList.add("hide");return}
 document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{ $("login").classList.toggle("hide",b.dataset.tab!=="login");$("signup").classList.toggle("hide",b.dataset.tab!=="signup");});
 $("login").onsubmit=async e=>{
  e.preventDefault();
  const {data,error}=await db.auth.signInWithPassword({email:$("le").value.trim(),password:$("lp").value});
  if(error){
   if(error.code==="email_not_confirmed")return msg("authmsg","Email belum dikonfirmasi. Buka email dari Supabase dan klik tautan konfirmasi terlebih dahulu.");
   return msg("authmsg","Gagal masuk: "+error.message);
  }
  user=data.user;await loadOrg();
 };
 $("signup").onsubmit=async e=>{
  e.preventDefault();
  const email=$("se").value.trim();
  const password=$("sp").value;
  const fullName=$("sn").value.trim();
  const redirectTo=window.location.origin+window.location.pathname;
  const {data,error}=await db.auth.signUp({
   email,password,
   options:{
    data:{full_name:fullName},
    emailRedirectTo:redirectTo
   }
  });
  if(error)return msg("authmsg","Pendaftaran gagal: "+error.message);
  if(data.session){
   user=data.user;
   msg("authmsg","Pendaftaran berhasil. Membuka akun...",false);
   await loadOrg();
  }else{
   msg("authmsg","Akun berhasil dibuat. Buka email konfirmasi, lalu klik tautan konfirmasi. Pastikan tautan kembali ke halaman Kuatal. Jika email tidak masuk, periksa folder Spam.",false);
  }
 };
 $("orgform").onsubmit=async e=>{e.preventDefault();const {error}=await db.rpc("create_kuatal_organization",{organization_name:$("orgname").value});if(error)return msg("ormsg",error.message);await loadOrg()};
 $("logout").onclick=async()=>{await db.auth.signOut();location.reload()};
 document.querySelectorAll("nav button[data-view]").forEach(b=>b.onclick=()=>show(b.dataset.view));
 $("coaform").onsubmit=async e=>{e.preventDefault();if(!["owner","admin"].includes(role))return alert("Hanya owner/admin yang dapat mengelola akun.");const {error}=await db.from("accounts").insert({organization_id:org.id,code:$("code").value.trim(),name:$("name").value.trim(),type:$("type").value,normal_balance:["asset","expense"].includes($("type").value)?"debit":"credit"});if(error)return alert(error.message);e.target.reset();await refresh()};
 $("addline").onclick=addLine;$("journalform").onsubmit=saveJournal;$("ledgerAccount").onchange=renderLedger;
 const {data:{session}}=await db.auth.getSession();if(session){user=session.user;await loadOrg()}
}
async function loadOrg(){
 $("auth").classList.add("hide");$("logout").classList.remove("hide");
 const {data,error}=await db.from("organization_members").select("role,organizations(id,name)").eq("user_id",user.id);
 if(error){msg("authmsg",error.message);return}
 if(!data.length){$("createorg").classList.remove("hide");return}
 $("createorg").classList.add("hide");org=data[0].organizations;role=data[0].role;$("orgtitle").textContent=org.name; $("app").classList.remove("hide");await refresh();
}
async function refresh(){
 const [a,e,l]=await Promise.all([db.from("accounts").select("*").eq("organization_id",org.id).eq("is_active",true).order("code"),db.from("journal_entries").select("*").eq("organization_id",org.id).order("entry_date",{ascending:false}),db.from("journal_lines").select("*,accounts(code,name,type,normal_balance),journal_entries!inner(entry_date,reference,memo,organization_id)").eq("journal_entries.organization_id",org.id)]);
 if(a.error||e.error||l.error){alert(a.error?.message||e.error?.message||l.error?.message);return}
 accounts=a.data;entries=e.data;lines=l.data;render();
}
function render(){
 const debit=lines.reduce((s,x)=>s+Number(x.debit),0),credit=lines.reduce((s,x)=>s+Number(x.credit),0);
 $("stats").innerHTML=[["Jumlah akun",accounts.length],["Jurnal tercatat",entries.length],["Total debit",money(debit)],["Total kredit",money(credit)]].map(([k,v])=>'<div class="stat">'+k+'<strong>'+v+'</strong></div>').join("");
 $("accountsList").innerHTML='<table><thead><tr><th>Kode</th><th>Nama akun</th><th>Jenis</th><th>Saldo normal</th></tr></thead><tbody>'+accounts.map(a=>'<tr><td>'+esc(a.code)+'</td><td>'+esc(a.name)+'</td><td>'+esc(a.type)+'</td><td>'+a.normal_balance+'</td></tr>').join("")+'</tbody></table>';
 $("ledgerAccount").innerHTML=accounts.map(a=>'<option value="'+a.id+'">'+esc(a.code+" - "+a.name)+'</option>').join("");
 document.querySelectorAll(".lineaccount").forEach(s=>{const old=s.value;s.innerHTML=accountOptions();s.value=old});
 renderTrial();renderLedger();
}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function accountOptions(){return accounts.map(a=>'<option value="'+a.id+'">'+esc(a.code+" - "+a.name)+'</option>').join("")}
function addLine(){const d=document.createElement("div");d.className="jline";d.innerHTML='<select class="lineaccount">'+accountOptions()+'</select><input class="debit" type="number" min="0" step="1" placeholder="Debit"><input class="credit" type="number" min="0" step="1" placeholder="Kredit"><button type="button" class="remove">Hapus</button>';d.querySelector(".remove").onclick=()=>d.remove();$("lines").append(d)}
async function saveJournal(e){
 e.preventDefault();
 const rows=[...document.querySelectorAll(".jline")].map(r=>({
  account_id:r.querySelector(".lineaccount").value,
  debit:Number(r.querySelector(".debit").value||0),
  credit:Number(r.querySelector(".credit").value||0)
 })).filter(x=>x.debit||x.credit);
 const debit=rows.reduce((s,x)=>s+x.debit,0);
 const credit=rows.reduce((s,x)=>s+x.credit,0);
 if(rows.length<2||debit<=0||debit!==credit)
  return msg("jmsg","Jurnal harus memiliki minimal dua baris dan total debit sama dengan kredit.");
 const {error}=await db.rpc("post_kuatal_journal",{
  p_organization_id:org.id,
  p_entry_date:$("date").value,
  p_reference:$("ref").value,
  p_memo:$("memo").value,
  p_lines:rows
 });
 if(error)return msg("jmsg",error.message);
 msg("jmsg","Jurnal berhasil disimpan.",false);
 e.target.reset();
 $("lines").innerHTML='<div class="jline"><select class="lineaccount">'+accountOptions()+'</select><input class="debit" type="number" placeholder="Debit" min="0" step="1"><input class="credit" type="number" placeholder="Kredit" min="0" step="1"></div>';
 await refresh();
}
function balances(){const m=new Map(accounts.map(a=>[a.id,{a,d:0,c:0}]));lines.forEach(l=>{const x=m.get(l.account_id);if(x){x.d+=Number(l.debit);x.c+=Number(l.credit)}});return [...m.values()]}
function renderTrial(){const rows=balances();$("trialTable").innerHTML='<table><thead><tr><th>Kode</th><th>Akun</th><th>Debit</th><th>Kredit</th></tr></thead><tbody>'+rows.map(x=>{let b=x.a.normal_balance==="debit"?x.d-x.c:x.c-x.d;return '<tr><td>'+esc(x.a.code)+'</td><td>'+esc(x.a.name)+'</td><td>'+money(Math.max(0,x.a.normal_balance==="debit"?b:-b))+'</td><td>'+money(Math.max(0,x.a.normal_balance==="credit"?b:-b))+'</td></tr>'}).join("")+'</tbody></table>'}
function renderLedger(){const id=$("ledgerAccount").value;const rows=lines.filter(l=>l.account_id===id).sort((a,b)=>a.journal_entries.entry_date.localeCompare(b.journal_entries.entry_date));let bal=0; $("ledgerTable").innerHTML='<table><thead><tr><th>Tanggal</th><th>Referensi</th><th>Keterangan</th><th>Debit</th><th>Kredit</th><th>Saldo</th></tr></thead><tbody>'+rows.map(l=>{const a=accounts.find(x=>x.id===id);bal+=(a?.normal_balance==="debit"?1:-1)*(Number(l.debit)-Number(l.credit));return '<tr><td>'+l.journal_entries.entry_date+'</td><td>'+esc(l.journal_entries.reference)+'</td><td>'+esc(l.journal_entries.memo)+'</td><td>'+money(l.debit)+'</td><td>'+money(l.credit)+'</td><td>'+money(bal)+'</td></tr>'}).join("")+'</tbody></table>'}
init();
