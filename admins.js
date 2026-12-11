/* ============================================================
   MOAS · Admins tab (super admin only)
   The super admin creates GROUP LEADER logins. Each leader is tied to one group and can only see
   and update the members of that group. The real enforcement is in the Firestore rules; this tab
   only manages the list.
   - A login is created with a second, temporary Firebase connection so the super admin stays signed in.
   - The leader gets a password-setup email; the temporary password is never shown to anyone.
   - Accounts are never deleted. "Disable" locks the person out and "Enable" restores access.
   Loaded by app.js:  const ADM = initAdmins({...helpers});
   ============================================================ */
import{initializeApp,deleteApp}from"https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import{initializeAuth,inMemoryPersistence,createUserWithEmailAndPassword,sendPasswordResetEmail,signOut}from"https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import{collection,onSnapshot,doc,writeBatch,serverTimestamp}from"https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ms=t=>t&&t.toMillis?t.toMillis():0;
/* 20 random characters. It is never shown or stored: the leader sets their own password from the email link. */
function tempPass(){
  const a=new Uint32Array(20);crypto.getRandomValues(a);
  const set="ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  return[...a].map(n=>set[n%set.length]).join("");
}

export function initAdmins(X){
  const{db,auth,cfg,$,ic,esc,busy,busyEnd,toast,showErr,errInfo,reauth,withTimeout,logH,GROUPS,GTIME,isActive}=X;
  let all=[],err=false,loaded=false;

  const isLeader=a=>a.role==="leader";
  const label=a=>a.name||a.email||(a.id===auth.currentUser?.uid&&auth.currentUser.email)||("Admin "+a.id.slice(0,6));

  function start(){
    return onSnapshot(collection(db,"admins"),
      s=>{err=false;loaded=true;all=s.docs.map(d=>({id:d.id,...d.data()}));if(isActive())draw()},
      ()=>{err=true;loaded=true;all=[];if(isActive())draw()});
  }
  const reset=()=>{all=[];err=false;loaded=false};

  function shell(){
    $("#v").innerHTML=`<div class="ph2"><div class="ptl"><span class="eb">Access Control</span><h2>Admins</h2><p>Give group leaders a login that shows only their own group's members.</p></div>
    <div class="acts"><button id="aadd" class="pri addb" aria-label="Add group leader">${ic("plus",18)}<span>Add Group Leader</span></button></div></div><div id="abody"></div>`;
    $("#aadd").onclick=()=>openForm(null);
    $("#abody").onclick=e=>{const r=e.target.closest("[data-aid2]");if(r)openAdmin(r.dataset.aid2)};
  }

  const gpill=a=>`<span class="pill n">Group ${esc(a.group||"?")}</span>`;
  const row=a=>`<button class="li" data-aid2="${esc(a.id)}"><span class="av rd">${ic(isLeader(a)?"flag":"crown",20)}</span><span class="lt"><b>${esc(label(a))}${a.id===auth.currentUser?.uid?" (You)":""}</b><small>${esc(a.email||"Created in the Firebase console")}</small></span><span class="fam">${isLeader(a)?gpill(a):'<span class="pill y">Super Admin</span>'}${a.active===false?'<span class="pill r">Disabled</span>':""}</span></button>`;

  function draw(){
    if(!$("#abody"))return;
    if(!loaded){$("#abody").innerHTML='<div class="box"><div class="skl" style="width:55%"></div><div class="skl"></div></div>';return}
    if(err){$("#abody").innerHTML='<div class="box"><p class="none">The admin list could not be loaded. Only super admins can open this tab, and the Firestore rules must allow it.</p></div>';return}
    const sup=all.filter(a=>!isLeader(a)),led=all.filter(isLeader).sort((a,b)=>String(a.group).localeCompare(String(b.group))||label(a).localeCompare(label(b)));
    const covered=new Set(led.filter(a=>a.active!==false).map(a=>String(a.group)));
    const missing=GROUPS.filter(g=>!covered.has(g));
    $("#abody").innerHTML=`<div class="box" style="margin-bottom:.75rem"><h3><span class="ic y">${ic("shield",16)}</span>How access works</h3>
      <p class="cps" style="margin:0"><b>Super admins</b> can use every feature. <b>Group leaders</b> sign in to a single screen that lists the members of their own group. They can view and update those members, and nothing else. Leaders cannot add or delete members, change a member's group or role, or see Activities, Finance, History or this tab.</p></div>
    <div class="box" style="margin-bottom:.75rem"><h3><span class="ic g">${ic("flag",16)}</span>Group Leaders${led.length?`<span class="tl"><span class="pill n">${led.length}</span></span>`:""}</h3>
      ${led.length?`<div class="bl">${led.map(row).join("")}</div>`:'<p class="none">No group leader accounts yet. Select Add Group Leader to create the first one.</p>'}
      ${missing.length&&led.length?`<p class="vac">Groups with no active leader login: ${missing.map(g=>"Group "+g).join(", ")}.</p>`:""}</div>
    <div class="box"><h3><span class="ic y">${ic("crown",16)}</span>Super Admins${sup.length?`<span class="tl"><span class="pill y">${sup.length}</span></span>`:""}</h3>
      ${sup.length?`<div class="bl">${sup.map(row).join("")}</div>`:'<p class="none">None found.</p>'}
      <p class="vac">Super admins are added or removed only in the Firebase console, so a leader account can never be turned into one from the app.</p></div>`;
  }

  /* ---------- Add / edit a group leader ---------- */
  function openForm(id){
    const a=id?all.find(x=>x.id===id):null;if(id&&!a)return;
    const o=a||{name:"",email:"",group:""};
    $("#dlg").innerHTML=`<form id="af2" novalidate><div class="dh"><h2>${id?"Edit Group Leader":"Add Group Leader"}</h2></div>
    <div class="bd"><div class="grid">
    <label class="w">Full name<input name="name" required maxlength="80" autocomplete="off" value="${esc(o.name)}"></label>
    <label class="w">Email<input name="email" type="email" required maxlength="120" autocomplete="off" inputmode="email" value="${esc(o.email)}"${id?" readonly":""}>${id?'<small class="hint">The email cannot be changed. Disable this account and add a new one instead.</small>':""}</label>
    <label class="w">Group they lead<select name="group" required><option value="">Select a group</option>${GROUPS.map(g=>`<option value="${g}"${o.group===g?" selected":""}>Group ${g}${GTIME[g]?" · "+GTIME[g]:""}</option>`).join("")}</select></label>
    </div>
    ${id?"":`<p class="cps">The app creates the login and emails a link so the leader can set their own password. Ask them to check their spam folder if it does not arrive.</p>`}
    <p class="err" id="afe" role="alert"></p></div>
    <div class="foot"><button type="button" id="cx">Cancel</button><button class="pri">${id?"Save Changes":"Create Login"}</button></div></form>`;
    const f=$("#af2"),el=f.elements;
    $("#cx").onclick=()=>id?openAdmin(id):$("#dlg").close();
    f.onsubmit=async e=>{e.preventDefault();const er=$("#afe");er.textContent="";
      const d={name:el.name.value.trim(),email:el.email.value.trim().toLowerCase(),group:el.group.value};
      if(!d.name){er.textContent="Please enter the leader's name.";el.name.focus();return}
      if(!EMAIL.test(d.email)){er.textContent="Please enter a valid email address.";el.email.focus();return}
      if(!GROUPS.includes(d.group)){er.textContent="Please choose a group.";el.group.focus();return}
      if(id)return saveEdit(a,d);
      create(d);
    };
    if(!$("#dlg").open)$("#dlg").showModal();
    el.name.focus();
  }

  async function create(d){
    if(all.some(x=>String(x.email||"").toLowerCase()===d.email)){
      $("#afe").textContent="This email is already on the admin list.";return}
    if(!await reauth())return;
    busy("Creating login…");
    let sec=null,uid="";
    try{
      /* A separate temporary connection, so the super admin stays signed in on the main one. */
      sec=initializeApp(cfg,"moas-create-"+Date.now());
      const sa=initializeAuth(sec,{persistence:inMemoryPersistence});
      const cred=await withTimeout(createUserWithEmailAndPassword(sa,d.email,tempPass()),20000);
      uid=cred.user.uid;
      try{await withTimeout(sendPasswordResetEmail(sa,d.email),20000)}catch(x){console.warn("Setup email failed:",x.code)}
      await signOut(sa).catch(()=>{});
      const b=writeBatch(db);
      b.set(doc(db,"admins",uid),{email:d.email,name:d.name,role:"leader",group:d.group,active:true,createdBy:auth.currentUser?.email||"unknown",createdAt:serverTimestamp()});
      logH(b,"Added","admin",uid,d.name,[{f:"Role",from:"",to:"Group Leader"},{f:"Group",from:"",to:d.group},{f:"Email",from:"",to:d.email}]);
      await withTimeout(b.commit(),20000);
      busyEnd();$("#dlg").close();
      toast("Login created. A password-setup email was sent to "+d.email+".");
    }catch(x){
      busyEnd();console.error("Create admin failed:",x.code,x.message);
      if(x.code==="auth/email-already-in-use")
        showErr({warn:1,title:"Email Already Has a Login",body:`<p><b>${esc(d.email)}</b> already has a login in this Firebase project.</p><p class="cfh">The app cannot look up its ID. In the Firebase console, open Authentication, copy that user's UID, then add a document with that UID to the “admins” collection with role “leader”, a group, and active true.</p>`});
      else if(x.code==="auth/operation-not-allowed")
        showErr({title:"Sign-Up Is Turned Off",body:`<p>Email and password sign-in is not enabled for creating accounts.</p><p class="cfh">In Firebase, open Authentication, Sign-in method, and make sure Email/Password is on.</p>`});
      else if(x.code==="auth/invalid-email")showErr({title:"Invalid Email",body:"<p>Please check the email address and try again.</p>"});
      else if(uid)showErr({warn:1,title:"Login Created, List Not Updated",body:`<p>The login was created but the admin list could not be saved.</p><p class="cfh">Details: ${esc(x.code||x.message||"unknown")}. User ID: <b>${esc(uid)}</b>. Add this ID to the “admins” collection in the Firebase console, or contact the developer.</p>`});
      else showErr(errInfo(x,"create this login"));
    }finally{if(sec)deleteApp(sec).catch(()=>{})}
  }

  async function saveEdit(a,d){
    const ch=[];
    if(a.name!==d.name)ch.push({f:"Name",from:a.name||"",to:d.name});
    if(a.group!==d.group)ch.push({f:"Group",from:a.group||"",to:d.group});
    if(!ch.length){$("#dlg").close();toast("No changes to save.");return}
    busy("Saving changes…");
    try{const b=writeBatch(db);
      b.update(doc(db,"admins",a.id),{name:d.name,email:a.email,role:"leader",group:d.group,active:a.active!==false});
      logH(b,"Edited","admin",a.id,d.name,ch);
      await withTimeout(b.commit(),20000);busyEnd();$("#dlg").close();toast("Changes saved.")}
    catch(x){busyEnd();console.error("Edit admin failed:",x.code,x.message);showErr(errInfo(x,"save this admin"))}
  }

  /* ---------- Details, disable / enable, resend email ---------- */
  function openAdmin(id){
    const a=all.find(x=>x.id===id);if(!a)return;
    const lead=isLeader(a),me=a.id===auth.currentUser?.uid,off=a.active===false;
    const f=(l,x,i)=>`<div class="f"><small>${i?`<span class="ri">${ic(i,14)}</span>`:""}${l}</small>${x?esc(x):'<span class="na">Not Provided</span>'}</div>`;
    const when=a.createdAt&&a.createdAt.toDate?a.createdAt.toDate().toLocaleDateString("en",{month:"long",day:"numeric",year:"numeric"}):"";
    $("#dlg").innerHTML=`<div class="fm"><div class="dh"><h2>${esc(label(a))}</h2><small class="hint">${lead?"Group Leader":"Super Admin"}${off?" · DISABLED":""}</small></div>
    <div class="bd">${off?`<p class="nt2" role="status"><b>Disabled.</b> This account cannot open any records until it is enabled again.</p>`:""}
    ${f("Email",a.email,"chat")}${lead?f("Group",a.group?"Group "+a.group+(GTIME[a.group]?" · "+GTIME[a.group]:""):"","users"):f("Access","Everything in the app","crown")}${lead?f("Can do","View and update members of this group only","shield"):""}${f("Added by",a.createdBy,"user")}${f("Added on",when,"cal")}
    ${lead?"":'<p class="cps">Super admins can only be changed in the Firebase console.</p>'}</div>
    <div class="foot">${lead&&!me?`<button type="button" class="${off?"":"del"}" id="atg">${off?"Enable Account":"Disable"}</button>`:""}${lead&&a.email&&!off?`<button type="button" id="ars">${ic("chat",16)}Resend Email</button>`:""}<button type="button" id="cx">Close</button>${lead&&!me?`<button type="button" class="pri" id="aed">${ic("edit",18)}Edit</button>`:""}</div></div>`;
    $("#cx").onclick=()=>$("#dlg").close();
    if($("#aed"))$("#aed").onclick=()=>openForm(id);
    if($("#ars"))$("#ars").onclick=()=>resend(a);
    if($("#atg"))$("#atg").onclick=()=>toggle(a);
    if(!$("#dlg").open)$("#dlg").showModal();
  }

  async function resend(a){
    busy("Sending email…");
    try{await withTimeout(sendPasswordResetEmail(auth,a.email),20000);busyEnd();toast("Password-setup email sent to "+a.email+".")}
    catch(x){busyEnd();showErr(errInfo(x,"send the email"))}
  }

  async function toggle(a){
    const off=a.active===false;
    const ok=X.ask?await X.ask({icon:"shield",danger:!off,title:off?"Enable This Account?":"Disable This Account?",ok:off?"Enable":"Disable",
      body:off?`<p><b>${esc(label(a))}</b> will be able to open the members of Group ${esc(a.group)} again.</p>`
        :`<p><b>${esc(label(a))}</b> will immediately lose access to every record. Their login is kept, and you can enable it again at any time.</p>`}):true;
    if(!ok||!await reauth())return;
    busy(off?"Enabling account…":"Disabling account…");
    try{const b=writeBatch(db);
      b.update(doc(db,"admins",a.id),{name:a.name||"",email:a.email||"",role:"leader",group:a.group,active:off});
      logH(b,off?"Enabled":"Disabled","admin",a.id,label(a),[{f:"Account",from:off?"Disabled":"Active",to:off?"Active":"Disabled"}]);
      await withTimeout(b.commit(),20000);busyEnd();$("#dlg").close();toast(off?"Account enabled.":"Account disabled.")}
    catch(x){busyEnd();console.error("Toggle admin failed:",x.code,x.message);showErr(errInfo(x,off?"enable this account":"disable this account"))}
  }

  return{start,reset,shell,draw};
}