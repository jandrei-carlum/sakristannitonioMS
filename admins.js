/* ============================================================
   MOAS · Admins tab (super admin only)
   The super admin creates two kinds of login:
   - GROUP LEADERS: fixed access. Each is tied to one group and can only see and update that group's members.
   - OFFICERS: the super admin chooses exactly what they can use (Dashboard, Members, Activities, Finance,
     History, and a few sensitive actions). Officers can never open this tab or add admins.
   The real enforcement is in the Firestore rules; this tab only manages the list.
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

  const isLeader=a=>a.role==="leader",isOfficer=a=>a.role==="officer";
  const LV=["No access","View only","View and edit"];
  const pv=a=>{const p=a.perms||{};return{dash:p.dash===true,members:+p.members||0,acts:+p.acts||0,fin:+p.fin||0,hist:p.hist===true,delMembers:p.delMembers===true,bulk:p.bulk===true,finVoid:p.finVoid===true}};
  const sumPerms=a=>{const p=pv(a),o=[];
    if(p.dash)o.push("Dashboard");
    [["members","Members"],["acts","Activities"],["fin","Finance"]].forEach(([k,l])=>{if(p[k])o.push(l+(p[k]>1?" (edit)":" (view)"))});
    if(p.hist)o.push("History");
    return o.length?o.join(", "):"Nothing granted yet"};
  const label=a=>a.name||a.email||(a.id===auth.currentUser?.uid&&auth.currentUser.email)||("Admin "+a.id.slice(0,6));

  function start(){
    return onSnapshot(collection(db,"admins"),
      s=>{err=false;loaded=true;all=s.docs.map(d=>({id:d.id,...d.data()}));if(isActive())draw()},
      ()=>{err=true;loaded=true;all=[];if(isActive())draw()});
  }
  const reset=()=>{all=[];err=false;loaded=false};

  function shell(){
    $("#v").innerHTML=`<div class="ph2"><div class="ptl"><span class="eb">Access Control</span><h2>Admins</h2><p>Give group leaders and officers their own logins, with the access you choose.</p></div></div><div id="abody"></div>`;
    $("#abody").onclick=e=>{
      if(e.target.closest("#aoff")){openForm(null,"officer");return}
      if(e.target.closest("#aadd")){openForm(null,"leader");return}
      const r=e.target.closest("[data-aid2]");if(r)openAdmin(r.dataset.aid2)};
  }

  const gpill=a=>`<span class="pill n">Group ${esc(a.group||"?")}</span>`;
  const row=a=>`<button class="li" data-aid2="${esc(a.id)}"><span class="av rd">${ic(isLeader(a)?"flag":isOfficer(a)?"user":"crown",20)}</span><span class="lt"><b>${esc(label(a))}${a.id===auth.currentUser?.uid?" (You)":""}</b><small>${esc(isOfficer(a)?(a.position?a.position+" · ":"")+sumPerms(a):a.email||"Created in the Firebase console")}</small></span><span class="fam">${isLeader(a)?gpill(a):isOfficer(a)?'<span class="pill g">Officer</span>':'<span class="pill y">Super Admin</span>'}${a.active===false?'<span class="pill r">Disabled</span>':""}</span></button>`;

  function draw(){
    if(!$("#abody"))return;
    if(!loaded){$("#abody").innerHTML='<div class="box"><div class="skl" style="width:55%"></div><div class="skl"></div></div>';return}
    if(err){$("#abody").innerHTML='<div class="box"><p class="none">The admin list could not be loaded. Only super admins can open this tab, and the Firestore rules must allow it.</p></div>';return}
    const sup=all.filter(a=>!isLeader(a)&&!isOfficer(a)),off=all.filter(isOfficer).sort((a,b)=>label(a).localeCompare(label(b))),led=all.filter(isLeader).sort((a,b)=>String(a.group).localeCompare(String(b.group))||label(a).localeCompare(label(b)));
    const covered=new Set(led.filter(a=>a.active!==false).map(a=>String(a.group)));
    const missing=GROUPS.filter(g=>!covered.has(g));
    $("#abody").innerHTML=`<div class="box" style="margin-bottom:.75rem"><h3><span class="ic y">${ic("shield",16)}</span>How access works</h3>
      <p class="cps" style="margin:0"><b>Super admins</b> can use every feature. <b>Officers</b> get only the features you tick for them, as view only or view and edit, and they can never open this tab or add admins. <b>Group leaders</b> have fixed access: they see only the members of their own group, can update those members, and nothing else.</p></div>
    <div class="box" style="margin-bottom:.75rem"><h3><span class="ic g">${ic("user",16)}</span>Officers${off.length?`<span class="tl"><span class="pill n">${off.length}</span></span>`:""}</h3>
      ${off.length?`<div class="bl">${off.map(row).join("")}</div>`:'<p class="none">No officer accounts yet.</p>'}<button class="more" id="aoff">${ic("plus",16)} Add Officer</button></div>
    <div class="box" style="margin-bottom:.75rem"><h3><span class="ic g">${ic("flag",16)}</span>Group Leaders${led.length?`<span class="tl"><span class="pill n">${led.length}</span></span>`:""}</h3>
      ${led.length?`<div class="bl">${led.map(row).join("")}</div>`:'<p class="none">No group leader accounts yet.</p>'}<button class="more" id="aadd">${ic("plus",16)} Add Group Leader</button>
      ${missing.length&&led.length?`<p class="vac">Groups with no active leader login: ${missing.map(g=>"Group "+g).join(", ")}.</p>`:""}</div>
    <div class="box"><h3><span class="ic y">${ic("crown",16)}</span>Super Admins${sup.length?`<span class="tl"><span class="pill y">${sup.length}</span></span>`:""}</h3>
      ${sup.length?`<div class="bl">${sup.map(row).join("")}</div>`:'<p class="none">None found.</p>'}
      <p class="vac">Super admins are added or removed only in the Firebase console, so a leader account can never be turned into one from the app.</p></div>`;
  }

  /* ---------- Add / edit a group leader ---------- */
  const permBlock=a=>{const p=pv(a||{}),sel=(k,l)=>`<label class="w">${l}<select name="p_${k}">${LV.map((t,i)=>`<option value="${i}"${p[k]===i?" selected":""}>${t}</option>`).join("")}</select></label>`;
    const ck=(k,l,h)=>`<label class="w ckl"><input type="checkbox" name="p_${k}"${p[k]?" checked":""}> <span><b>${l}</b>${h?`<small class="hint" style="display:block">${h}</small>`:""}</span></label>`;
    return `<div class="sh2" style="margin-top:.9rem">What this officer can use</div><div class="grid">
    ${sel("members","Members (all groups)")}${sel("acts","Activities")}${sel("fin","Finance")}
    ${ck("dash","Dashboard","Needs at least view access to Members.")}
    ${ck("hist","View History","The full record of who changed what, including finance entries.")}
    ${ck("delMembers","Delete members","Needs Members: view and edit.")}
    ${ck("bulk","Import, rollover and export members","Import and rollover need Members: view and edit.")}
    ${ck("finVoid","Void, restore and export finance entries","Needs Finance: view and edit to void or restore. Reports and CSV need at least view.")}
    </div>`};
  function openForm(id,kind){
    const a=id?all.find(x=>x.id===id):null;if(id&&!a)return;
    const off=id?isOfficer(a):kind==="officer",ttl=off?"Officer":"Group Leader";
    const o=a||{name:"",email:"",group:"",position:""};
    $("#dlg").innerHTML=`<form id="af2" novalidate><div class="dh"><h2>${id?"Edit "+ttl:"Add "+ttl}</h2></div>
    <div class="bd"><div class="grid">
    <label class="w">Full name<input name="name" required maxlength="80" autocomplete="off" value="${esc(o.name)}"></label>
    <label class="w">Email<input name="email" type="email" required maxlength="120" autocomplete="off" inputmode="email" value="${esc(o.email)}"${id?" readonly":""}>${id?'<small class="hint">The email cannot be changed. Disable this account and add a new one instead.</small>':""}</label>
    ${off?`<label class="w">Position (optional)<input name="position" maxlength="60" autocomplete="off" placeholder="For example, Secretary or Treasurer" value="${esc(o.position||"")}"></label>`
      :`<label class="w">Group they lead<select name="group" required><option value="">Select a group</option>${GROUPS.map(g=>`<option value="${g}"${o.group===g?" selected":""}>Group ${g}${GTIME[g]?" · "+GTIME[g]:""}</option>`).join("")}</select></label>`}
    </div>
    ${off?permBlock(a):""}
    ${id?"":`<p class="cps">The app creates the login and emails a link so the ${off?"officer":"leader"} can set their own password. Ask them to check their spam folder if it does not arrive.</p>`}
    <p class="err" id="afe" role="alert"></p></div>
    <div class="foot"><button type="button" id="cx">Cancel</button><button class="pri">${id?"Save Changes":"Create Login"}</button></div></form>`;
    const roleOf=off?"officer":"leader";
    const f=$("#af2"),el=f.elements;
    $("#cx").onclick=()=>id?openAdmin(id):$("#dlg").close();
    f.onsubmit=async e=>{e.preventDefault();const er=$("#afe");er.textContent="";
      const d={role:roleOf,name:el.name.value.trim(),email:el.email.value.trim().toLowerCase()};
      if(!d.name){er.textContent="Please enter the name.";el.name.focus();return}
      if(!EMAIL.test(d.email)){er.textContent="Please enter a valid email address.";el.email.focus();return}
      if(off){
        d.position=el.position.value.trim();
        d.perms={dash:el.p_dash.checked,members:+el.p_members.value,acts:+el.p_acts.value,fin:+el.p_fin.value,hist:el.p_hist.checked,delMembers:el.p_delMembers.checked,bulk:el.p_bulk.checked,finVoid:el.p_finVoid.checked};
        const P=d.perms;
        if(!(P.dash||P.hist||P.members||P.acts||P.fin)){er.textContent="Please give this officer access to at least one feature.";return}
        if(P.dash&&P.members<1){er.textContent="The Dashboard shows member figures, so Members needs at least view access.";el.p_members.focus();return}
        if(P.delMembers&&P.members<2){er.textContent="Deleting members needs Members set to view and edit.";el.p_members.focus();return}
        if(P.bulk&&P.members<1){er.textContent="Importing, rollover and export need Members access.";el.p_members.focus();return}
        if(P.finVoid&&P.fin<1){er.textContent="Finance void, restore and export need Finance access.";el.p_fin.focus();return}
      }else{d.group=el.group.value;if(!GROUPS.includes(d.group)){er.textContent="Please choose a group.";el.group.focus();return}}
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
      const rec={email:d.email,name:d.name,role:d.role,active:true,createdBy:auth.currentUser?.email||"unknown",createdAt:serverTimestamp()};
      if(d.role==="officer"){rec.perms=d.perms;if(d.position)rec.position=d.position}else rec.group=d.group;
      b.set(doc(db,"admins",uid),rec);
      logH(b,"Added","admin",uid,d.name,[{f:"Role",from:"",to:d.role==="officer"?"Officer":"Group Leader"},d.role==="officer"?{f:"Access",from:"",to:sumPerms(d)+flagText(d.perms)}:{f:"Group",from:"",to:d.group},{f:"Email",from:"",to:d.email}]);
      await withTimeout(b.commit(),20000);
      busyEnd();$("#dlg").close();
      toast("Login created. A password-setup email was sent to "+d.email+".");
    }catch(x){
      busyEnd();console.error("Create admin failed:",x.code,x.message);
      if(x.code==="auth/email-already-in-use")
        showErr({warn:1,title:"Email Already Has a Login",body:`<p><b>${esc(d.email)}</b> already has a login in this Firebase project.</p><p class="cfh">The app cannot look up its ID. In the Firebase console, open Authentication, copy that user's UID, then add a document with that UID to the “admins” collection with the role, access and active true.</p>`});
      else if(x.code==="auth/operation-not-allowed")
        showErr({title:"Sign-Up Is Turned Off",body:`<p>Email and password sign-in is not enabled for creating accounts.</p><p class="cfh">In Firebase, open Authentication, Sign-in method, and make sure Email/Password is on.</p>`});
      else if(x.code==="auth/invalid-email")showErr({title:"Invalid Email",body:"<p>Please check the email address and try again.</p>"});
      else if(uid)showErr({warn:1,title:"Login Created, List Not Updated",body:`<p>The login was created but the admin list could not be saved.</p><p class="cfh">Details: ${esc(x.code||x.message||"unknown")}. User ID: <b>${esc(uid)}</b>. Add this ID to the “admins” collection in the Firebase console, or contact the developer.</p>`});
      else showErr(errInfo(x,"create this login"));
    }finally{if(sec)deleteApp(sec).catch(()=>{})}
  }

  async function saveEdit(a,d){
    const ch=[],off=d.role==="officer";
    if(a.name!==d.name)ch.push({f:"Name",from:a.name||"",to:d.name});
    if(off){
      if((a.position||"")!==d.position)ch.push({f:"Position",from:a.position||"",to:d.position});
      const o=sumPerms(a)+flagText(pv(a)),n=sumPerms(d)+flagText(d.perms);
      if(o!==n)ch.push({f:"Access",from:o,to:n});
    }else if(a.group!==d.group)ch.push({f:"Group",from:a.group||"",to:d.group});
    if(!ch.length){$("#dlg").close();toast("No changes to save.");return}
    busy("Saving changes…");
    try{const b=writeBatch(db);
      b.update(doc(db,"admins",a.id),off?{name:d.name,position:d.position,perms:d.perms}:{name:d.name,group:d.group});
      logH(b,"Edited","admin",a.id,d.name,ch);
      await withTimeout(b.commit(),20000);busyEnd();$("#dlg").close();toast("Changes saved.")}
    catch(x){busyEnd();console.error("Edit admin failed:",x.code,x.message);showErr(errInfo(x,"save this admin"))}
  }

  const flagText=p=>{const o=[];if(p.delMembers)o.push("delete members");if(p.bulk)o.push("import/rollover/export members");if(p.finVoid)o.push("void/restore/export finance");return o.length?"; can "+o.join(", "):""};

  /* ---------- Details, disable / enable, resend email ---------- */
  function openAdmin(id){
    const a=all.find(x=>x.id===id);if(!a)return;
    const lead=isLeader(a),ofc=isOfficer(a),me=a.id===auth.currentUser?.uid,off=a.active===false;
    const f=(l,x,i)=>`<div class="f"><small>${i?`<span class="ri">${ic(i,14)}</span>`:""}${l}</small>${x?esc(x):'<span class="na">Not Provided</span>'}</div>`;
    const when=a.createdAt&&a.createdAt.toDate?a.createdAt.toDate().toLocaleDateString("en",{month:"long",day:"numeric",year:"numeric"}):"";
    $("#dlg").innerHTML=`<div class="fm"><div class="dh"><h2>${esc(label(a))}</h2><small class="hint">${lead?"Group Leader":ofc?"Officer":"Super Admin"}${off?" · DISABLED":""}</small></div>
    <div class="bd">${off?`<p class="nt2" role="status"><b>Disabled.</b> This account cannot open any records until it is enabled again.</p>`:""}
    ${f("Email",a.email,"chat")}${ofc?f("Position",a.position,"user"):""}${lead?f("Group",a.group?"Group "+a.group+(GTIME[a.group]?" · "+GTIME[a.group]:""):"","users"):ofc?"":f("Access","Everything in the app","crown")}${lead?f("Can do","View and update members of this group only","shield"):""}${ofc?permView(a):""}${f("Added by",a.createdBy,"user")}${f("Added on",when,"cal")}
    ${lead||ofc?"":'<p class="cps">Super admins can only be changed in the Firebase console.</p>'}</div>
    <div class="foot">${(lead||ofc)&&!me?`<button type="button" class="${off?"":"del"}" id="atg">${off?"Enable Account":"Disable"}</button>`:""}${(lead||ofc)&&a.email&&!off?`<button type="button" id="ars">${ic("chat",16)}Resend Email</button>`:""}<button type="button" id="cx">Close</button>${(lead||ofc)&&!me?`<button type="button" class="pri" id="aed">${ic("edit",18)}Edit</button>`:""}</div></div>`;
    $("#cx").onclick=()=>$("#dlg").close();
    if($("#aed"))$("#aed").onclick=()=>openForm(id,a.role);
    if($("#ars"))$("#ars").onclick=()=>resend(a);
    if($("#atg"))$("#atg").onclick=()=>toggle(a);
    if(!$("#dlg").open)$("#dlg").showModal();
  }

  /* A readable list of an officer's access for the details dialog */
  function permView(a){const p=pv(a),row=(l,v)=>`<div class="f"><small>${l}</small>${esc(v)}</div>`;
    const yn=b=>b?"Allowed":"Not allowed";
    return `<div class="sh2" style="margin-top:.9rem">Access</div>${row("Dashboard",yn(p.dash))}${row("Members (all groups)",LV[p.members])}${row("Activities",LV[p.acts])}${row("Finance",LV[p.fin])}${row("History",yn(p.hist))}${row("Delete members",yn(p.delMembers))}${row("Import, rollover and export members",yn(p.bulk))}${row("Void, restore and export finance entries",yn(p.finVoid))}<p class="cps">Officers can never open the Admins tab or add admins.</p>`}

  async function resend(a){
    busy("Sending email…");
    try{await withTimeout(sendPasswordResetEmail(auth,a.email),20000);busyEnd();toast("Password-setup email sent to "+a.email+".")}
    catch(x){busyEnd();showErr(errInfo(x,"send the email"))}
  }

  async function toggle(a){
    const off=a.active===false;
    const ok=X.ask?await X.ask({icon:"shield",danger:!off,title:off?"Enable This Account?":"Disable This Account?",ok:off?"Enable":"Disable",
      body:off?`<p><b>${esc(label(a))}</b> will be able to sign in and use ${isOfficer(a)?"the features granted to them":"the members of Group "+esc(a.group)} again.</p>`
        :`<p><b>${esc(label(a))}</b> will immediately lose access to every record. Their login is kept, and you can enable it again at any time.</p>`}):true;
    if(!ok||!await reauth())return;
    busy(off?"Enabling account…":"Disabling account…");
    try{const b=writeBatch(db);
      b.update(doc(db,"admins",a.id),{active:off});
      logH(b,off?"Enabled":"Disabled","admin",a.id,label(a),[{f:"Account",from:off?"Disabled":"Active",to:off?"Active":"Disabled"}]);
      await withTimeout(b.commit(),20000);busyEnd();$("#dlg").close();toast(off?"Account enabled.":"Account disabled.")}
    catch(x){busyEnd();console.error("Toggle admin failed:",x.code,x.message);showErr(errInfo(x,off?"enable this account":"disable this account"))}
  }

  return{start,reset,shell,draw};
}