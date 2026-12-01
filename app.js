// Kuatal — Buku Kas Organisasi
// Gunakan publishable key di frontend; jangan pernah memasukkan service_role key.
const SUPABASE_URL = "https://qvnnvbmhewxmwjveofqq.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_zDBjMo7V2z2esNkn0eOIiA_y6lIktqg";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = id => document.getElementById(id);
let user=null,org=null,role=null,transactions=[],auditRows=[];
const rupiah=n=>new Intl.NumberFormat("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0}).format(Number(n||0));
const today=()=>new Date().toLocaleDateString("en-CA");
const roleNames={owner:"Ketua / Pemilik",admin:"Pengurus / Admin",staff:"Pencatat / Bendahara",viewer:"Pemeriksa"};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function notice(id,text,good=false){$(id).textContent=text;$(id).style.color=good?"#28734d":"#b14b3e"}
function toast(text){$("global-message").textContent=text;$("global-message").classList.remove("hidden");setTimeout(()=>$("global-message").classList.add("hidden"),3500)}
function showScreen(id){["auth-screen","org-screen","app-screen"].forEach(x=>$(x).classList.toggle("hidden",x!==id))}
function showPage(page){document.querySelectorAll(".app-page").forEach(x=>x.classList.toggle("hidden",x.id!=="page-"+page));document.querySelectorAll(".nav-tab").forEach(x=>x.classList.toggle("active",x.dataset.page===page))}
function statusTag(s){return '<span class="status status-'+s+'">'+({pending:"Menunggu",approved:"Disetujui",rejected:"Ditolak"}[s]||s)+'</span>'}
const canApprove=()=>["owner","admin"].includes(role);
function proofLink(path){return path?'<a class="link-proof" href="#" data-proof="'+esc(path)+'">Lihat bukti</a>':"—"}
async function init(){
 $("tx-date").value=today();
 document.querySelectorAll("[data-auth]").forEach(b=>b.onclick=()=>{document.querySelectorAll("[data-auth]").forEach(x=>x.classList.toggle("active",x===b));$("login-form").classList.toggle("hidden",b.dataset.auth!=="login");$("signup-form").classList.toggle("hidden",b.dataset.auth!=="signup");notice("auth-message","",true)});
 $("login-form").onsubmit=login;$("signup-form").onsubmit=signup;$("org-form").onsubmit=createOrg;$("logout").onclick=logout;
 document.querySelectorAll(".nav-tab").forEach(b=>b.onclick=()=>showPage(b.dataset.page));document.querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>showPage(b.dataset.go));
 $("transaction-form").onsubmit=saveTransaction;$("tx-filter").onchange=renderTransactions;$("apply-report").onclick=renderReport;$("export-csv").onclick=exportCsv;$("approval-list").addEventListener("click",approvalClick);document.body.addEventListener("click",proofClick);
 const {data:{session},error}=await db.auth.getSession();if(error){notice("auth-message",error.message);return}if(session){user=session.user;await loadOrganization()}else showScreen("auth-screen");
}
async function login(e){e.preventDefault();const {data,error}=await db.auth.signInWithPassword({email:$("login-email").value.trim(),password:$("login-password").value});if(error){notice("auth-message",error.message);return}user=data.user;await loadOrganization()}
async function signup(e){e.preventDefault();const {data,error}=await db.auth.signUp({email:$("signup-email").value.trim(),password:$("signup-password").value,options:{data:{full_name:$("signup-name").value.trim()},emailRedirectTo:location.origin+location.pathname}});if(error){notice("auth-message",error.message);return}if(data.session){user=data.user;await loadOrganization()}else notice("auth-message","Akun dibuat. Buka email konfirmasi, lalu masuk. Jika email belum terkirim, pengaturan konfirmasi email atau SMTP Supabase perlu diperiksa.",true)}
async function createOrg(e){e.preventDefault();const {error}=await db.rpc("create_kuatal_organization",{organization_name:$("org-name").value.trim()});if(error){notice("org-message",error.message);return}await loadOrganization()}
async function loadOrganization(){
 showScreen("org-screen");$("logout").classList.remove("hidden");$("user-label").textContent=user.user_metadata?.full_name||user.email||"Pengguna";
 const {data,error}=await db.from("organization_members").select("role,organizations(id,name)").eq("user_id",user.id);
 if(error){notice("org-message","Gagal memuat organisasi: "+error.message);return}if(!data?.length){showScreen("org-screen");return}
 org=data[0].organizations;role=data[0].role;$("org-title").textContent=org.name;$("role-label").textContent=(roleNames[role]||role)+" · "+(user.email||"");
 document.querySelector('[data-page="approval"]').classList.toggle("hidden",!canApprove());showScreen("app-screen");await refreshAll();
}
async function refreshAll(){
 const [tx,au]=await Promise.all([db.from("cash_transactions").select("*").eq("organization_id",org.id).order("transaction_date",{ascending:false}).order("created_at",{ascending:false}),db.from("audit_logs").select("*").eq("organization_id",org.id).order("created_at",{ascending:false}).limit(100)]);
 if(tx.error){toast("Database belum siap. Jalankan migrasi buku kas: "+tx.error.message);return}if(au.error){toast("Riwayat audit belum tersedia. Jalankan migrasi database.");auditRows=[]}else auditRows=au.data||[];
 transactions=tx.data||[];renderOverview();renderTransactions();renderApprovals();renderAudit();renderReport();
}
const approved=()=>transactions.filter(t=>t.status==="approved");
function renderOverview(){
 const done=approved(),income=done.filter(t=>t.type==="income").reduce((s,t)=>s+Number(t.amount),0),expense=done.filter(t=>t.type==="expense").reduce((s,t)=>s+Number(t.amount),0),pending=transactions.filter(t=>t.status==="pending").length;
 $("stat-balance").textContent=rupiah(income-expense);$("stat-income").textContent=rupiah(income);$("stat-expense").textContent=rupiah(expense);$("stat-pending").textContent=pending;$("pending-count").textContent=pending;$("recent-list").innerHTML=tableTransactions(transactions.slice(0,6),false);
}
function tableTransactions(rows,actions){
 if(!rows.length)return '<div class="empty">Belum ada transaksi.</div>';
 return '<table><thead><tr><th>Tanggal</th><th>Jenis / Kategori</th><th>Keterangan</th><th>Nominal</th><th>Status</th><th>Bukti</th>'+(actions?'<th>Aksi</th>':'')+'</tr></thead><tbody>'+rows.map(t=>'<tr><td>'+esc(t.transaction_date)+'</td><td><b>'+(t.type==="income"?"Pemasukan":"Pengeluaran")+'</b><br><span class="muted">'+esc(t.category)+'</span></td><td>'+esc(t.description)+'</td><td class="amount-'+t.type+'">'+(t.type==="income"?"+":"−")+rupiah(t.amount)+'</td><td>'+statusTag(t.status)+'</td><td>'+proofLink(t.proof_path)+'</td>'+(actions?'<td><div class="row-actions"><button class="btn btn-mini btn-approve" data-action="approve" data-id="'+t.id+'">Setujui</button><button class="btn btn-mini btn-reject" data-action="reject" data-id="'+t.id+'">Tolak</button></div></td>':'')+'</tr>').join("")+'</tbody></table>';
}
function renderTransactions(){const f=$("tx-filter").value;const rows=f==="all"?transactions:transactions.filter(t=>t.status===f);$("transaction-list").innerHTML=tableTransactions(rows,false)}
function renderApprovals(){if(!canApprove())return;const rows=transactions.filter(t=>t.status==="pending");$("approval-list").innerHTML=rows.length?tableTransactions(rows,true):'<div class="empty">Tidak ada transaksi yang menunggu persetujuan.</div>'}
async function saveTransaction(e){
 e.preventDefault();const file=$("tx-proof").files[0];if(file&&file.size>5*1024*1024){notice("tx-message","Ukuran bukti maksimal 5 MB.");return}if(file&&!["image/jpeg","image/png","application/pdf"].includes(file.type)){notice("tx-message","Format bukti harus JPG, PNG, atau PDF.");return}
 const payload={organization_id:org.id,transaction_date:$("tx-date").value,type:$("tx-type").value,amount:Number($("tx-amount").value),category:$("tx-category").value,description:$("tx-description").value.trim(),created_by:user.id};
 if(!payload.transaction_date||payload.amount<=0||!payload.description){notice("tx-message","Lengkapi tanggal, nominal, dan keterangan.");return}
 const {data,error}=await db.from("cash_transactions").insert(payload).select("id").single();if(error){notice("tx-message","Gagal menyimpan: "+error.message);return}
 if(file){const safe=file.name.replace(/[^a-zA-Z0-9._-]/g,"_"),path=org.id+"/"+data.id+"/"+Date.now()+"-"+safe;const up=await db.storage.from("transaction-proofs").upload(path,file,{upsert:false,contentType:file.type});if(up.error)toast("Transaksi tercatat, tetapi bukti gagal diunggah: "+up.error.message);else{const upd=await db.from("cash_transactions").update({proof_path:path}).eq("id",data.id);if(upd.error)toast("Bukti terunggah tetapi tautan bukti gagal disimpan.")}}
 e.target.reset();$("tx-date").value=today();notice("tx-message","Transaksi berhasil dicatat dan menunggu persetujuan.",true);await refreshAll();
}
async function approvalClick(e){
 const b=e.target.closest("[data-action]");if(!b)return;const id=b.dataset.id,action=b.dataset.action,row=transactions.find(t=>t.id===id);if(!row||row.status!=="pending")return;
 let note="";if(action==="reject"){note=prompt("Alasan penolakan (wajib diisi):")||"";if(note.trim().length<3){toast("Alasan penolakan minimal 3 karakter.");return}}
 if(!confirm(action==="approve"?"Setujui transaksi ini?":"Tolak transaksi ini?"))return;
 const {error}=await db.from("cash_transactions").update({status:action==="approve"?"approved":"rejected",reviewed_by:user.id,review_note:note||null,reviewed_at:new Date().toISOString()}).eq("id",id).eq("status","pending");
 if(error){toast("Gagal memproses: "+error.message);return}toast("Status transaksi berhasil diperbarui.");await refreshAll();
}
async function proofClick(e){const a=e.target.closest("[data-proof]");if(!a)return;e.preventDefault();const {data,error}=await db.storage.from("transaction-proofs").createSignedUrl(a.dataset.proof,60);if(error){toast("Bukti tidak dapat dibuka: "+error.message);return}window.open(data.signedUrl,"_blank","noopener")}
function renderReport(){
 const from=$("report-from").value,to=$("report-to").value,rows=approved().filter(t=>(!from||t.transaction_date>=from)&&(!to||t.transaction_date<=to)).sort((a,b)=>a.transaction_date.localeCompare(b.transaction_date));
 const income=rows.filter(t=>t.type==="income").reduce((s,t)=>s+Number(t.amount),0),expense=rows.filter(t=>t.type==="expense").reduce((s,t)=>s+Number(t.amount),0);
 $("report-summary").innerHTML='<div class="report-chip">Pemasukan disetujui<b>'+rupiah(income)+'</b></div><div class="report-chip">Pengeluaran disetujui<b>'+rupiah(expense)+'</b></div><div class="report-chip">Selisih periode<b>'+rupiah(income-expense)+'</b></div><div class="report-chip">Jumlah transaksi<b>'+rows.length+'</b></div>';$("report-list").innerHTML=tableTransactions(rows,false);
}
function exportCsv(){
 const from=$("report-from").value,to=$("report-to").value,rows=approved().filter(t=>(!from||t.transaction_date>=from)&&(!to||t.transaction_date<=to));
 const csv=[["Tanggal","Jenis","Kategori","Keterangan","Nominal","Status","ID Transaksi"],...rows.map(t=>[t.transaction_date,t.type==="income"?"Pemasukan":"Pengeluaran",t.category,t.description,t.amount,t.status,t.id])].map(r=>r.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
 const blob=new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="laporan-kuatal-"+today()+".csv";a.click();URL.revokeObjectURL(url);
}
function renderAudit(){if(!auditRows.length){$("audit-list").innerHTML='<div class="empty">Belum ada aktivitas yang tercatat.</div>';return}$("audit-list").innerHTML='<table><thead><tr><th>Waktu</th><th>Aktivitas</th><th>Objek</th><th>Pengguna</th><th>Detail</th></tr></thead><tbody>'+auditRows.map(a=>'<tr><td>'+new Date(a.created_at).toLocaleString("id-ID")+'</td><td>'+esc(a.action_label)+'</td><td>Transaksi</td><td>'+esc(a.actor_email||"Pengguna")+'</td><td>'+esc(a.details||"—")+'</td></tr>').join("")+'</tbody></table>'}
async function logout(){await db.auth.signOut();location.reload()}
init();