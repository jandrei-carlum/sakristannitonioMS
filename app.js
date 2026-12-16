import{initializeApp}from"https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import{getAuth,signInWithEmailAndPassword,onAuthStateChanged,signOut,setPersistence,browserSessionPersistence,reauthenticateWithCredential,EmailAuthProvider,sendPasswordResetEmail,updatePassword}from"https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import{getFirestore,collection,onSnapshot,doc,deleteDoc,writeBatch,serverTimestamp,query,orderBy,limit,getDoc,where,arrayUnion,arrayRemove}from"https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import{initFinance}from"./finance.js";
import{initAdmins}from"./admins.js";

const cfg={apiKey:"AIzaSyDqtjhvtmAea9S9TKf94CIdd5BpbdpiZeA",authDomain:"moas-system.firebaseapp.com",projectId:"moas-system",appId:"1:302631045782:web:89769532d1cd1f4c0810b7"};

/* Do not run inside another website's frame (clickjacking protection). */
if(window.top!==window.self){document.body.textContent="";throw new Error("blocked")}
const REMOVED="Removed (Disciplinary)";
const STATUS=["Active","Inactive","Probationary","On Leave","Suspended","Graduated","Deceased","Transferred","Honorary / Alumni",REMOVED];
const SI={"Active":"🟢","Inactive":"🟡","Probationary":"🔵","On Leave":"🟣","Suspended":"⚫","Graduated":"🎓","Deceased":"🕊️","Transferred":"🔄","Honorary / Alumni":"📜",[REMOVED]:"🚫"};
const SD={"Active":"Currently serving in the ministry","Inactive":"Still a member, but currently not serving","Probationary":"Member under observation, and subject to removal or suspension","On Leave":"Temporarily unable to serve","Suspended":"Temporarily restricted from serving","Graduated":"Completed/finished their time in the ministry","Deceased":"Member who has passed away","Transferred":"Continued their ministry/service elsewhere","Honorary / Alumni":"Former member who remains part of the ministry's historical community",[REMOVED]:"Removed from the ministry for disciplinary reasons"};
const SCOL={"Active":"#4f8f69","Inactive":"#d4b277","Probationary":"#6a8fd8","On Leave":"#8f77c4","Suspended":"#4a4452","Graduated":"#4aa3a3","Deceased":"#a9a2b3","Transferred":"#d98f5f","Honorary / Alumni":"#c58ab5",[REMOVED]:"#9b4a52","No Status":"#e0dbe6"};
const scol=s=>SCOL[s]||"#c9c1d3";
const sl=s=>(SI[s]||"⚪")+" "+s;
const ROLES=["President","Coordinator","Vice President","Secretary","Treasurer","Property Custodian","Group 1 Lead","Group 2 Lead","Group 3 Lead","Group 4 Lead","Group 5 Lead"];
const GROUPS=["1","2","3","4","5"];
/* Sunday Mass time of each group. Edit here if the schedule changes. */
const GTIME={"1":"6:00 AM","2":"8:30 AM","3":"10:00 AM","4":"5:00 PM","5":"6:00 PM"};
const CONF=["Confirmed","Not Yet Confirmed"];
const SCHOOL=["Grade 4","Grade 5","Grade 6","Grade 7","Grade 8","Grade 9","Grade 10","Grade 11","Grade 12","Bachelor's - Year 1","Bachelor's - Year 2","Bachelor's - Year 3","Bachelor's - Year 4","Bachelor's - Year 5","Graduate (Bachelor's)","Masteral","Doctorate"];
/* ---------- School-year rollover ---------- */
const NEXT_LEVEL={};
SCHOOL.forEach((l,i)=>{if(i<SCHOOL.indexOf("Graduate (Bachelor's)"))NEXT_LEVEL[l]=SCHOOL[i+1]});
/* Final levels: the admin must decide (they may leave the ministry). */
const REVIEW=new Set(["Grade 12","Bachelor's - Year 4","Bachelor's - Year 5"]);
const ROLL_STATUS=["Active","Inactive","Probationary","On Leave","Suspended"];
const rollPlan=()=>members.filter(m=>ROLL_STATUS.includes(m.status)&&NEXT_LEVEL[m.schoolLevel])
  .sort((a,b)=>SCHOOL.indexOf(b.schoolLevel)-SCHOOL.indexOf(a.schoolLevel)||nm(a).localeCompare(nm(b)));
const AW=[{k:"dominic",n:"Saint Dominic Savio Award",c:"m1",d:"Exemplary performance, the epitome of an altar server"},{k:"berchmans",n:"Saint John Berchmans Award",c:"m2",d:"More than a decade of faithful dedication and service"}];
const F=[["lastName","Last Name"],["firstName","First Name"],["middleName","Middle Name"],["status","Status",STATUS],["role","Role",ROLES],["group","Group",GROUPS],["start","Start of Service","date"],["end","End of Service","date"],["birthday","Birthday","date"],["gender","Gender",["Female","Male"]],["confirmation","Sacrament of Confirmation",CONF],["contact","Contact Number"],["messenger","Messenger"],["address","Home Address","w"],["guardian","Parent/Guardian Name"],["guardianContact","Parent/Guardian Contact"],["schoolLevel","School Level",SCHOOL],["schoolName","School Name"],["dominic","Saint Dominic Savio Award (Date Given)","date"],["berchmans","Saint John Berchmans Award (Date Given)","date"]];
/* Contact numbers must be 11 digits starting with 09 (example: 09171234567). Empty is allowed. */
const PH=["contact","guardianContact"];
const SEC={lastName:"Name",status:"Service",birthday:"Personal",contact:"Contact",guardian:"Parent or Guardian",schoolLevel:"School",dominic:"Awards · Leave the date blank if not received"};

/* A group leader may update only these member fields (the Firestore rules enforce the same list). */
const LEADER_EDIT=new Set(["firstName","middleName","lastName","status","birthday","gender","confirmation","contact","messenger","address","guardian","guardianContact","schoolLevel","schoolName"]);

/* Ministry activities. Edit the type list or the reminder window here. */
const ASTAT=["Scheduled","Done","Not Done"];
const ATYPES=["Mass / Liturgy","Meeting","Formation / Seminar","Training","Recollection / Retreat","Outreach / Service","Fellowship / Social","Fundraising","Other"];
const MAX_SHEETS=3; /* attendance sheet photos allowed per activity */
const NOTIFY_DAYS=3; /* pop-up reminder for activities happening within this many days */
/* Daily verses: Douay-Rheims (public domain). One verse per day, rotating. */
const VERSES=[
["I rejoiced at the things that were said to me: We shall go into the house of the Lord.","Psalm 122 (121):1"],
["Serve ye the Lord with gladness. Come in before his presence with exceeding great joy.","Psalm 100 (99):2"],
["The Lord ruleth me: and I shall want nothing.","Psalm 23 (22):1"],
["The Lord is my light and my salvation, whom shall I fear? The Lord is the protector of my life: of whom shall I be afraid?","Psalm 27 (26):1"],
["O taste, and see that the Lord is sweet: blessed is the man that hopeth in him.","Psalm 34 (33):9"],
["Commit thy way to the Lord, and trust in him, and he will do it.","Psalm 37 (36):5"],
["Thy word is a lamp to my feet, and a light to my paths.","Psalm 119 (118):105"],
["Come let us adore and fall down: and weep before the Lord that made us.","Psalm 95 (94):6"],
["This is the day which the Lord hath made: let us be glad and rejoice therein.","Psalm 118 (117):24"],
["For better is one day in thy courts above thousands. I have chosen to be an abject in the house of my God, rather than to dwell in the tabernacles of sinners.","Psalm 84 (83):11"],
["But as for me and my house, we will serve the Lord.","Joshua 24:15"],
["Behold I command thee, take courage, and be strong. Fear not, and be not dismayed: because the Lord thy God is with thee in all things whatsoever thou shalt go to.","Joshua 1:9"],
["Speak, Lord, for thy servant heareth.","1 Samuel 3:10"],
["Lo, here am I, send me.","Isaiah 6:8"],
["Have confidence in the Lord with all thy heart, and lean not upon thy own prudence.","Proverbs 3:5"],
["So let your light shine before men, that they may see your good works, and glorify your Father who is in heaven.","Matthew 5:16"],
["Seek ye therefore first the kingdom of God, and his justice, and all these things shall be added unto you.","Matthew 6:33"],
["Come to me, all you that labour, and are burdened, and I will refresh you.","Matthew 11:28"],
["Even as the Son of man is not come to be ministered unto, but to minister, and to give his life a redemption for many.","Matthew 20:28"],
["Well done, good and faithful servant, because thou hast been faithful over a few things, I will place thee over many things: enter thou into the joy of thy lord.","Matthew 25:21"],
["Behold the handmaid of the Lord; be it done to me according to thy word.","Luke 1:38"],
["He that is faithful in that which is least, is faithful also in that which is greater.","Luke 16:10"],
["I am the light of the world: he that followeth me, walketh not in darkness, but shall have the light of life.","John 8:12"],
["This is my commandment, that you love one another, as I have loved you.","John 15:12"],
["Therefore, my beloved brethren, be ye steadfast and immoveable: always abounding in the work of the Lord, knowing that your labour is not in vain in the Lord.","1 Corinthians 15:58"],
["And in doing good, let us not fail. For in due time we shall reap, not failing.","Galatians 6:9"],
["I can do all things in him who strengtheneth me.","Philippians 4:13"],
["Whatsoever you do, do it from the heart, as to the Lord, and not to men.","Colossians 3:23"],
["Always rejoice. Pray without ceasing. In all things give thanks: for this is the will of God in Christ Jesus concerning you all.","1 Thessalonians 5:16-18"],
["For God hath not given us the spirit of fear: but of power, and of love, and of sobriety.","2 Timothy 1:7"]];

const key=s=>String(s??"").toLowerCase().replace(/[^a-z0-9]/g,"");
const ALIAS={vicepresident:"Vice President",vicepres:"Vice President",vp:"Vice President",custodian:"Property Custodian",alumni:"Honorary / Alumni",honorary:"Honorary / Alumni",notmemberanymore:REMOVED,nolongeramember:REMOVED,removed:REMOVED,disciplinary:REMOVED};
GROUPS.forEach(g=>ALIAS["groupleader"+g]=`Group ${g} Lead`);
const canon=(v,list)=>{const k=key(v);if(!k)return"";return list.find(x=>key(x)===k)||ALIAS[k]||String(v).trim()};
const tc=s=>{s=String(s??"").trim();return s&&(s===s.toLowerCase()||s===s.toUpperCase())?s.toLowerCase().replace(/(^|[\s\-(\/.])(\p{L})/gu,(m,a,b)=>a+b.toUpperCase()):s};
const pick=(x,ns)=>{for(const n of ns)if(x[n]!=null&&x[n]!=="")return x[n];return""};
const iso=d=>new Date(d.getTime()-d.getTimezoneOffset()*6e4).toISOString().slice(0,10);
function dt(v){
  if(!v)return"";
  if(v.toDate)return iso(v.toDate());
  if(v instanceof Date)return iso(v);
  const s=String(v).trim();
  let m=s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/);
  if(m)return`${m[1]}-${m[2].padStart(2,"0")}-${m[3].padStart(2,"0")}`;
  m=s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/);
  if(m){let a=+m[1],b=+m[2];if(a>12)[a,b]=[b,a];return`${m[3]}-${String(a).padStart(2,"0")}-${String(b).padStart(2,"0")}`}
  const t=new Date(s+" 12:00");return isNaN(t)?"":iso(t);
}
const norm=x=>({...x,role:canon(pick(x,["role","position"]),ROLES),status:canon(x.status,STATUS),group:String(x.group??"").trim(),
  confirmation:canon(x.confirmation,CONF),schoolLevel:canon(x.schoolLevel,SCHOOL),
  firstName:tc(x.firstName),middleName:tc(x.middleName),lastName:tc(x.lastName),guardian:tc(x.guardian),schoolName:tc(x.schoolName),address:tc(x.address),
  birthday:dt(pick(x,["birthday","birthDate","birthdate","dob","dateOfBirth","bday"])),start:dt(x.start),end:dt(x.end),dominic:dt(x.dominic),berchmans:dt(x.berchmans)});
const normA=x=>({...x,title:String(x.title??"").trim(),date:dt(x.date),time:String(x.time??"").trim(),status:ASTAT.includes(x.status)?x.status:"Scheduled",sheets:(Array.isArray(x.sheets)?x.sheets:[]).filter(s=>s&&typeof s.id==="string"&&okImg(s.thumb)).slice(0,MAX_SHEETS)});

const IC={
 dash:'<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
 users:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><circle cx="17.5" cy="9" r="2.5"/><path d="M17 14.2c2.6 0 4.5 1.8 4.5 4.8"/>',
 user:'<circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/>',
 search:'<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
 filter:'<path d="M4 6h16M7 12h10M10 18h4"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 down:'<path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14"/>',
 cake:'<path d="M4 20h16v-6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2zM12 12V8M12 3c1 1.2 1 2.2 0 3-1-.8-1-1.8 0-3z"/>',
 cross:'<path d="M10 3h4v6h6v4h-6v8h-4v-8H4V9h6z"/>',
 out:'<path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9"/>',
 trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
 alert:'<path d="M12 4 3 20h18zM12 10v4M12 17v.5"/>',
 check:'<path d="m5 12.5 4.5 4.5L19 7.5"/>',
 pause:'<path d="M9 5v14M15 5v14"/>',
 dots:'<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>',
 back:'<path d="m15 5-7 7 7 7"/>',
 edit:'<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>',
 school:'<path d="m3 9 9-5 9 5-9 5zM7 12v5c2.5 2 7.5 2 10 0v-5"/>',
 clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
 phone:'<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
 print:'<path d="M7 9V4h10v5M7 17H5a1 1 0 0 1-1-1v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5a1 1 0 0 1-1 1h-2M7 14h10v6H7z"/>',
 medal:'<circle cx="12" cy="9" r="5.5"/><path d="m8.5 13.5-2 7 5.5-3 5.5 3-2-7M12 6.6v4.8M9.8 8.8h4.4"/>',
 lock:'<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
 eye:'<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
 crown:'<path d="m3 8 4.5 4L12 5l4.5 7L21 8l-2 10H5z"/>',
 compass:'<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
 shield:'<path d="M12 3 4.5 6v5.5c0 4.5 3 7.7 7.5 9.5 4.5-1.8 7.5-5 7.5-9.5V6z"/>',
 note:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>',
 wallet:'<path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 7l2-3h10l2 3M16 14h2"/>',
 key:'<circle cx="8" cy="15" r="4"/><path d="m11 12 8-8m-3 3 3 3m-6-1 2 2"/>',
 flag:'<path d="M5 21V4M5 5h11l-2 4 2 4H5"/>',
 drop:'<path d="M12 3s6 6.2 6 10.5A6 6 0 0 1 6 13.5C6 9.2 12 3 12 3z"/>',
 pin:'<path d="M12 21s6.5-5.7 6.5-11A6.5 6.5 0 0 0 5.5 10C5.5 15.3 12 21 12 21z"/><circle cx="12" cy="10" r="2.2"/>',
 chat:'<path d="M4 5h16v11H9l-5 4z"/>',
 cal:'<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
 chev:'<path d="m6 9 6 6 6-6"/>',
 expand:'<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
 doc:'<path d="M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6"/>',
 bell:'<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 20.5a2 2 0 0 0 4 0"/>',
 x:'<path d="M6 6l12 12M18 6 6 18"/>',
 up:'<path d="M12 20V9m0 0-4 4m4-4 4 4M5 4h14"/>',
 cam:'<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
 img:'<rect x="4" y="5" width="16" height="14" rx="2"/><path d="m4 16 5-5 4 4 3-3 4 4"/><circle cx="9" cy="9.5" r="1"/>',
 next:'<path d="m9 5 7 7-7 7"/>',
 expo:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5 M12 18v-6m0 0-2.5 2.5M12 12l2.5 2.5"/>',
 impo:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5 M12 12v6m0 0-2.5-2.5M12 18l2.5-2.5"/>'
};
const ic=(n,s=20)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;
const RIC={"President":"crown","Coordinator":"compass","Vice President":"shield","Secretary":"note","Treasurer":"wallet","Property Custodian":"key"};
const ri=r=>RIC[r]||(/^Group \d Lead$/.test(r)?"flag":"user");
const rbadge=(r,s=14)=>r?`<span class="ri">${ic(ri(r),s)}</span>`:"";

const easter=y=>{const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),n=h+l-7*m+114;return new Date(y,Math.floor(n/31)-1,n%31+1)};
function season(){
  const d=new Date(),y=d.getFullYear(),t=new Date(y,d.getMonth(),d.getDate()),o=Math.round((t-easter(y))/864e5);
  const A=new Date(y,11,25);A.setDate(4-(A.getDay()||7));
  const P=n=>({n,c:"#8f77c4"}),W=n=>({n,c:"#fbf6ea"}),R=n=>({n,c:"#d0655b"});
  if(t>=new Date(y,11,25))return W("Christmas");
  if(t>=A)return P("Advent");
  if(t<=new Date(y,0,12))return W("Christmas");
  if(o>=-46&&o<0)return o==-7?R("Palm Sunday"):o==-3?W("Holy Thursday"):o==-2?R("Good Friday"):o>-7?P("Holy Week"):P("Lent");
  if(o>=0&&o<49)return W("Easter");
  return o==49?R("Pentecost"):{n:"Ordinary Time",c:"#5fa57c"};
}
const S=season();
document.documentElement.style.setProperty("--season",S.c);

const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const D=d=>new Date(d+"T00:00:00");
const today=iso(new Date());
const fmtL=d=>d?D(d).toLocaleDateString("en",{month:"long",day:"numeric",year:"numeric"}):"";
const fmtS=d=>d?D(d).toLocaleDateString("en",{month:"short",day:"numeric",year:"numeric"}):"";
const fmtT=t=>{if(!t)return"";const[h,m]=String(t).split(":").map(Number);return isNaN(h)?String(t):`${h%12||12}:${String(m||0).padStart(2,"0")} ${h<12?"AM":"PM"}`};
const age=b=>{if(!b)return"";const d=D(b),n=new Date();let a=n.getFullYear()-d.getFullYear();if(n<new Date(n.getFullYear(),d.getMonth(),d.getDate()))a--;return a};
const span=(s,e)=>{if(!s)return"";const a=D(s),b=e?D(e):new Date();let m=(b.getFullYear()-a.getFullYear())*12+b.getMonth()-a.getMonth();if(m<0)return"";const y=Math.floor(m/12);m%=12;return[y&&y+(y>1?" yrs":" yr"),m&&m+(m>1?" mos":" mo")].filter(Boolean).join(" ")||"New"};
const yearsServed=m=>{if(!m.start)return 0;const a=D(m.start),b=m.end?D(m.end):new Date();return(b-a)/(365.25*864e5)};
const nm=m=>`${m.lastName||""}, ${m.firstName||""}${m.middleName?" "+m.middleName[0]+".":""}`;
const full=m=>[m.firstName,m.middleName,m.lastName].filter(Boolean).join(" ");
const ini=m=>esc(((m.firstName||"")[0]||"")+((m.lastName||"")[0]||"")).toUpperCase();
const day=m=>(m.birthday||"").slice(5);
const CHK=[["Contact Number",m=>!m.contact],["Birthday",m=>!m.birthday],["Group",m=>!m.group],["Confirmation Record",m=>!m.confirmation],["Guardian Contact (Under 18)",m=>(!m.birthday||age(m.birthday)<18)&&!m.guardianContact],["Profile Photo",m=>!okImg(m.photoThumb)],["Group Lead Not in Own Group",m=>{const x=/^Group (\d) Lead$/.exec(m.role||"");return !!x&&m.group!==x[1]}]];
const completeness=()=>{const act=members.filter(m=>m.status==="Active"),res=CHK.map(([l,f])=>[l,act.filter(f)]),gaps=res.reduce((s,r)=>s+r[1].length,0);return{act,res,pct:act.length?Math.round(100-gaps/(act.length*CHK.length)*100):0}};
const stat=(v,l,i,c)=>`<div class="stat"><span class="ic ${c}">${ic(i,22)}</span><div><b>${v}</b><span>${l}</span></div></div>`;
const LOGO='<img class="logo" src="logos/Origin.png" alt="" onerror="this.remove()">';
const ribbon=`<span class="rb" title="${S.n}" role="img" aria-label="Liturgical season: ${S.n}"><i>${ic("cross",14)}</i></span>`;
const brand=`${LOGO}<div class="brand"><h1>Ministry of Altar Servers</h1><p><span>St. Anthony Ma. Zaccaria Parish</span><i> | </i><span>Silangan San Mateo Rizal</span></p></div>${ribbon}`;
let unsub,members=[],view="dash",pid=null,othOpen=false,bdFull="",bdCount=0,shown=0;
let acts=[],actErr=false,notified=false;
let hist=[];
/* Who is signed in: "super" (everything) or "leader" (only the members of one group). Read from admins/{uid} at sign-in. */
let me={role:"super",group:"",name:"",perms:{}};
let navMore=[];   /* tabs moved behind the "More" button on phones */
const isLeader=()=>me.role==="leader";
/* Access level for a feature: 0 none, 1 view, 2 view and edit. Super admins always have 2. Officers have what the super admin granted. */
const lv=k=>me.role==="super"?2:me.role==="officer"?(+me.perms[k]||0):0;
/* Yes/no permissions for officers: "hist", "dash", "delMembers", "bulk", "finVoid". Super admins always have them. */
const fl=k=>me.role==="super"||(me.role==="officer"&&me.perms[k]===true);
/* Which screens this account may open. The Firestore rules enforce the same limits. */
const allowed=v=>v==="dash"?(fl("dash")&&lv("members")>=1):v==="members"||v==="profile"?(isLeader()||lv("members")>=1):v==="acts"?lv("acts")>=1:v==="fin"?lv("fin")>=1:v==="hist"?fl("hist"):v==="adm"?me.role==="super":false;
const firstView=()=>["dash","members","acts","fin","hist","adm"].find(allowed)||"members";
let mLoaded=false,animNext=false,animUntil=0;
function runAnim(root){
  const els=root.querySelectorAll(".nu[data-to]"),t0=performance.now(),DUR=1300;
  const step=now=>{
    const p=Math.min(1,(now-t0)/DUR),e=1-Math.pow(1-p,3);
    els.forEach(el=>{if(el.isConnected)el.textContent=Math.round(+el.dataset.to*e)+el.dataset.s});
    if(p<1)requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  requestAnimationFrame(()=>requestAnimationFrame(()=>root.querySelectorAll("[data-w]").forEach(el=>el.style.width=el.dataset.w+"%")));
}
const photoCache=new Map();
/* Pagination: items per page for Members (m), Activities (a), History (h), and a member's own history (p). */
const PS={m:10,a:8,h:8,p:5,f:10};
const pg={m:1,a:1,h:1,p:1,f:1};
function pager(k,total){
  const pages=Math.max(1,Math.ceil(total/PS[k]));
  if(pg[k]>pages)pg[k]=pages;
  if(pg[k]<1)pg[k]=1;
  if(pages<2)return"";
  const p=pg[k],from=(p-1)*PS[k]+1,to=Math.min(p*PS[k],total);
  return `<div class="pgr"><button type="button" class="pgb" data-p="${p-1}"${p<2?" disabled":""} aria-label="Previous page">${ic("back",16)}Prev</button><span class="pgi">Page ${p} of ${pages}<small>${from}–${to} of ${total}</small></span><button type="button" class="pgb" data-p="${p+1}"${p>=pages?" disabled":""} aria-label="Next page">Next${ic("next",16)}</button></div>`;
}
const slice=(k,a)=>a.slice((pg[k]-1)*PS[k],pg[k]*PS[k]);
const pgClick=(k,fn)=>e=>{const b=e.target.closest("[data-p]");if(b&&!b.disabled){pg[k]=+b.dataset.p;fn();scrollTo(0,0)}};
const LB=Object.fromEntries(F.map(f=>[f[0],f[1]]));
const diff=(o,n,keys)=>keys.filter(k=>String(o[k]??"")!==String(n[k]??"")).map(k=>({f:LB[k]||k,from:String(o[k]??""),to:String(n[k]??"")}));
const logH=(b,action,kind,refId,name,changes=[])=>b.set(doc(collection(db,"history")),{at:serverTimestamp(),by:auth.currentUser?.email||"unknown",action,kind,refId:refId||"",name:name||"",changes});
const fmtAt=h=>{const t=h.at&&h.at.toDate?h.at.toDate():null;return t?t.toLocaleString("en",{month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"}):"Just now"};
const hrow=h=>`<div class="f"><b>${esc((h.action+" "+h.kind).trim())}${h.name?": "+esc(h.name):""}</b><small>${esc(fmtAt(h))} · ${esc(h.by)}</small>${(h.changes||[]).map(c=>`<small>${esc(c.f)}: ${c.from?esc(c.from):"<i>empty</i>"} → ${c.to?esc(c.to):"<i>empty</i>"}</small>`).join("")}</div>`;
const st={q:"",g:"",s:"",r:"",sort:"name"};
const sa={q:"",f:"all"};

/* activity helpers */
const dd=d=>Math.round((D(d)-D(iso(new Date())))/864e5);
const late=a=>a.status==="Scheduled"&&!!a.date&&dd(a.date)<0;
const aKey=a=>(a.date||"9999-99-99")+" "+(a.time||"");
const ASC=(x,y)=>aKey(x).localeCompare(aKey(y));
const whenA=n=>n===0?"Today":n===1?"Tomorrow":n===-1?"1 day ago":n<0?Math.abs(n)+" days ago":"In "+n+" days";
const apill=a=>late(a)?'<span class="pill r">Needs Update</span>':a.status==="Done"?'<span class="pill g">Done</span>':a.status==="Not Done"?'<span class="pill r">Not Done</span>':'<span class="pill n">Scheduled</span>';
const dblk=d=>{if(!d)return'<span class="db"></span>';const x=D(d);return`<span class="db"><b>${x.getDate()}</b><small>${x.toLocaleDateString("en",{month:"short"})}</small></span>`};
const asub=a=>esc([fmtT(a.time),a.venue].filter(Boolean).join(" · ")||a.type||"");

/* loading screen, confirmation message, and timeout */
const busy=m=>{$("#ldm").textContent=m;if(!$("#ld").open)$("#ld").showModal()};
const busyEnd=()=>{if($("#ld").open)$("#ld").close()};
$("#ld").addEventListener("cancel",e=>e.preventDefault());
function toast(m){const t=$("#ts");t.textContent=m;t.classList.add("show");clearTimeout(toast.h);toast.h=setTimeout(()=>t.classList.remove("show"),m.length>45?6000:2600)}
const withTimeout=(p,ms)=>Promise.race([p,new Promise((_,r)=>setTimeout(()=>r(new Error("timeout")),ms))]);
const slowMsg="This is taking longer than expected. Check your connection. The change will save automatically once you are back online.";

/* confirmation window (replaces the plain browser pop-up) */
function ask(o){return new Promise(res=>{
  const d=$("#cf");
  d.innerHTML=`<div class="cfb"><span class="cfi ${o.danger?"r":"p"}">${ic(o.icon||"alert",26)}</span><h2>${o.title}</h2><div class="cft">${o.body}</div><div class="cfa"><button type="button" id="cn">Cancel</button><button type="button" class="${o.danger?"dg":"pri"}" id="cy">${o.ok}</button></div></div>`;
  const fin=v=>{d.close();res(v)};
  $("#cn").onclick=()=>fin(false);$("#cy").onclick=()=>fin(true);
  d.oncancel=()=>res(false);
  d.showModal();$("#cn").focus();
})}

/* Error window: replaces the plain browser alert(). Resolves when the person taps OK or closes it. */
function showErr(o){return new Promise(res=>{
  const d=$("#cf");
  d.innerHTML=`<div class="cfb"><span class="cfi ${o.warn?"y":"r"}">${ic("alert",26)}</span><h2>${o.title}</h2><div class="cft">${o.body}</div><div class="cfa"><button type="button" class="pri" id="eok">OK</button></div></div>`;
  let done=false;const fin=()=>{if(done)return;done=true;if(d.open)d.close();res()};
  $("#eok").onclick=fin;
  d.oncancel=()=>{done=true;res()};
  d.showModal();$("#eok").focus();
})}
/* Friendly text for save errors. "what" completes the sentence "...not allowed to ___". */
function errInfo(x,what){
  const c=(x&&x.code)||"",m=(x&&x.message)||"";
  if(m==="timeout")return{warn:1,title:"Taking Longer Than Expected",body:`<p>Your connection looks slow or offline.</p><p class="cfh">Your change will save automatically once you are back online. Please don't repeat it.</p>`};
  if(c==="permission-denied")return{title:"Permission Denied",body:`<p>This account is not allowed to ${what}.</p><p class="cfh">If this keeps happening, check the Firestore rules for the collection involved.</p>`};
  if(c==="unavailable"||c==="network-request-failed")return{title:"No Connection",body:`<p>Could not reach the server. Check your internet connection and try again.</p>`};
  if(c==="resource-exhausted"||c==="invalid-argument"||/too large|exceeds/i.test(m))return{title:"Too Large",body:`<p>The data was too large to save. Try a smaller photo.</p>`};
  return{title:"Could Not Complete",body:`<p>Something went wrong while trying to ${what}. Please try again.</p><p class="cfh">Details: ${esc(c||m||"unknown error")}</p>`};
}
/* Friendly text when a picture cannot be opened. */
function imgReadErr(k){
  const T={
    heic:["Photo Format Not Supported",`<p>This looks like a HEIC photo, which this browser cannot open.</p><p class="cfh">On iPhone, go to Settings › Camera › Formats and choose “Most Compatible”, or pick a JPG or PNG photo instead.</p>`],
    big:["Photo Is Too Large",`<p>That file is larger than 30 MB. Please choose a smaller photo.</p>`],
    type:["Not a Picture",`<p>Please choose a picture file such as JPG or PNG.</p>`],
    decode:["Could Not Read Photo",`<p>This picture could not be opened. It may be damaged, or still downloading from Google Drive.</p><p class="cfh">Try another photo, or save it to your phone first and choose it again.</p>`]};
  const t=T[k]||T.decode;return{title:t[0],body:t[1]};
}

const app=initializeApp(cfg),auth=getAuth(app),db=getFirestore(app);
/* ---------- Pop-ups: every window gets a close icon (top right) and closes when you tap outside it ---------- */
const XB=`<button type="button" class="x" aria-label="Close">${ic("x",18)}</button>`;
function dismiss(d){const ev=new Event("cancel",{cancelable:true});d.dispatchEvent(ev);if(!ev.defaultPrevented&&d.open)d.close()}
["dlg","cf","nt"].forEach(id=>{
  const d=document.getElementById(id);let down=null;
  /* Windows are re-filled often, so the close icon is added again whenever the content changes. */
  new MutationObserver(()=>{if(!d.querySelector(":scope>.x"))d.insertAdjacentHTML("beforeend",XB)}).observe(d,{childList:true});
  d.addEventListener("pointerdown",e=>{down=e.target});
  d.addEventListener("click",e=>{
    const b=e.target.closest(".x");
    let out=false;
    if(e.target===d&&down===d){const r=d.getBoundingClientRect();out=e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom}
    if((b&&d.contains(b))||out)dismiss(d);
  });
});
/* The sign-out warning and the loading screen stay as they are: they need an answer or a moment. */

/* ---------- Security: session-only login, idle timeout, re-authentication ---------- */
const IDLE_MS=10*60e3,WARN_MS=60e3,MAX_MS=8*60*60e3,REAUTH_MS=5*60e3,MAXTRY=5,LOCK_MS=5*60e3;
const ss={get:k=>{try{return sessionStorage.getItem(k)}catch{return null}},set:(k,v)=>{try{sessionStorage.setItem(k,String(v))}catch{}},del:k=>{try{sessionStorage.removeItem(k)}catch{}}};
/* The login lives in this tab only. Closing the tab or browser signs the user out. */
const ready=setPersistence(auth,browserSessionPersistence).catch(()=>{});
let tick=null,lastAct=Date.now(),T0=0,reAt=0,warnOn=false,locking=false,fresh=false;
const ACT=["pointerdown","keydown","touchstart","wheel","scroll"];
function touch(){if(warnOn)return;const n=Date.now();if(n-lastAct>1500){lastAct=n;ss.set("moas_la",n)}}
function closeAll(){document.querySelectorAll("dialog").forEach(d=>{if(d.open)d.close()})}
function watch(){
  stopWatch();
  T0=+ss.get("moas_t0")||Date.now();ss.set("moas_t0",T0);
  lastAct=+ss.get("moas_la")||Date.now();
  ACT.forEach(e=>addEventListener(e,touch,{passive:true,capture:true}));
  document.addEventListener("visibilitychange",check);
  tick=setInterval(check,1000);check();
}
function stopWatch(){clearInterval(tick);tick=null;ACT.forEach(e=>removeEventListener(e,touch,true));document.removeEventListener("visibilitychange",check);hideWarn()}
function check(){
  const n=Date.now(),idle=n-lastAct;
  if(n-T0>=MAX_MS)return lock("For your security, your session expired. Please sign in again.");
  if(idle>=IDLE_MS+WARN_MS)return lock("You were signed out after 10 minutes of inactivity.");
  idle>=IDLE_MS?showWarn(Math.ceil((IDLE_MS+WARN_MS-idle)/1000)):hideWarn();
}
function showWarn(s){
  const d=$("#wd");
  if(!warnOn){warnOn=true;
    d.innerHTML=`<div class="cfb"><span class="cfi y">${ic("clock",26)}</span><h2>Still There?</h2><div class="cft"><p>For your security, you will be signed out in <b id="wc"></b> seconds.</p></div><div class="cfa"><button type="button" id="wo">Sign Out</button><button type="button" class="pri" id="wk">Stay Signed In</button></div></div>`;
    $("#wo").onclick=()=>lock("You have been signed out.");
    $("#wk").onclick=()=>{lastAct=Date.now();ss.set("moas_la",lastAct);hideWarn()};
    d.oncancel=e=>e.preventDefault();
    d.showModal();
  }
  $("#wc").textContent=s;
}
function hideWarn(){warnOn=false;const d=$("#wd");if(d&&d.open)d.close()}
async function lock(msg){
  if(locking)return;locking=true;
  stopWatch();closeAll();ss.set("moas_msg",msg);
  try{await signOut(auth)}catch{}
  locking=false;
}
/* Ask for the password again before sensitive actions (valid for 5 minutes). */
function reauth(){
  if(!auth.currentUser)return Promise.resolve(false);
  if(Date.now()-reAt<REAUTH_MS)return Promise.resolve(true);
  return new Promise(res=>{
    const d=$("#cf");
    d.innerHTML=`<form class="cfb" id="raf"><span class="cfi p">${ic("lock",26)}</span><h2>Confirm It's You</h2><div class="cft"><p>Enter your password to continue with this sensitive action.</p></div>
    <label style="display:block;margin-top:.8rem">${pwBox('id="rap" required autocomplete="current-password" placeholder="Password"')}</label><p class="err" id="rae" role="alert" style="margin:.5rem 0 0!important"></p>
    <div class="cfa"><button type="button" id="rac">Cancel</button><button class="pri" id="rak">Confirm</button></div></form>`;
    pwWire(d);
    let done=false;const fin=v=>{if(done)return;done=true;d.close();res(v)};
    d.oncancel=()=>{done=true;res(false)};
    $("#rac").onclick=()=>fin(false);
    $("#raf").onsubmit=async e=>{e.preventDefault();const b=$("#rak");b.disabled=true;$("#rae").textContent="";
      try{await withTimeout(reauthenticateWithCredential(auth.currentUser,EmailAuthProvider.credential(auth.currentUser.email,$("#rap").value)),20000);reAt=Date.now();fin(true)}
      catch(x){$("#rae").textContent=x.message==="timeout"?"No connection. Please try again.":x.code==="auth/too-many-requests"?"Too many attempts. Please wait a few minutes.":"Wrong password. Please try again.";b.disabled=false;$("#rap").select()}};
    d.showModal();$("#rap").focus();
  });
}

onAuthStateChanged(auth,u=>{
  if(unsub){unsub();unsub=null}
  /* A login left over from the old "stay signed in" storage is not trusted. Require a fresh sign-in. */
  if(u&&!fresh&&!ss.get("moas_t0")){signOut(auth);return}
  if(u){showApp();watch()}
  else{stopWatch();["moas_t0","moas_la"].forEach(ss.del);reAt=0;fresh=false;showLogin()}
});
addEventListener("popstate",()=>{if(view==="profile")go("members")});

const ERR={"auth/invalid-credential":"Wrong email or password. Check both and try again.","auth/invalid-email":"Please enter a valid email address.","auth/user-disabled":"This account has been disabled.","auth/too-many-requests":"Too many attempts. Please wait a few minutes and try again.","auth/network-request-failed":"No internet connection. Check your connection and try again.","auth/unauthorized-domain":"This website address is not authorized in Firebase. Add it under Authentication > Settings > Authorized domains.","auth/operation-not-allowed":"Email/password sign-in is turned off in Firebase. Turn it on under Authentication > Sign-in method."};
ERR["auth/wrong-password"]=ERR["auth/user-not-found"]=ERR["auth/invalid-credential"];

function showLogin(){
  /* Wipe everything held in memory so nothing is left behind after sign-out. */
  members=[];acts=[];hist=[];mLoaded=false;photoCache.clear();sheetCache.clear();FIN.reset();ADM.reset();me={role:"super",group:"",name:"",perms:{}};actErr=false;notified=false;pid=null;view="dash";bdFull="";
  $("#pr").innerHTML="";closeAll();
  const msg=ss.get("moas_msg")||"";ss.del("moas_msg");
  $("#app").innerHTML=`<div class="top"><div class="in">${brand}</div></div>
  <div class="lw"><form class="login" id="lf"><span class="ic p">${ic("lock")}</span><h2>Admin Sign In</h2><p>Sign in to view and update member records.</p>
  <label>Email<input id="em" type="email" required autocomplete="username" inputmode="email"></label>
  <label>Password<span class="pw"><input id="pw" type="password" required autocomplete="current-password"><button type="button" id="tg" aria-label="Show or hide password">${ic("eye",18)}</button></span></label>
  ${msg?`<p class="nt2" role="status">${esc(msg)}</p>`:""}
  <p class="err" id="err" role="alert"></p><button class="pri" id="sb">Sign In</button>
  <button type="button" class="gh" id="fp" style="margin:.5rem auto 0;display:flex">Forgot password?</button>
  <small class="hint">Using a shared computer? Always sign out when you are done.</small></form></div>`;
  $("#tg").onclick=()=>{const p=$("#pw");p.type=p.type==="password"?"text":"password"};
  $("#fp").onclick=async()=>{const em=$("#em").value.trim(),er=$("#err");er.style.color="";
    if(!em){er.textContent="Enter your email above first, then select Forgot password.";$("#em").focus();return}
    try{await withTimeout(sendPasswordResetEmail(auth,em),20000)}
    catch(x){if(x.code==="auth/network-request-failed"||x.message==="timeout"){er.textContent=ERR["auth/network-request-failed"];return}}
    er.style.color="var(--grn)";er.textContent="If an account exists for that email, a password reset link has been sent."};
  $("#lf").onsubmit=async e=>{e.preventDefault();const b=$("#sb"),er=$("#err");er.style.color="";er.textContent="";
    const wait=(+ss.get("moas_u")||0)-Date.now();
    if(wait>0){er.textContent=`Too many failed attempts. Please try again in ${Math.ceil(wait/6e4)} minute${wait>6e4?"s":""}.`;return}
    b.disabled=true;b.textContent="Signing In…";
    try{await ready;fresh=true;ss.set("moas_t0",Date.now());ss.del("moas_la");
      await signInWithEmailAndPassword(auth,$("#em").value.trim(),$("#pw").value);ss.del("moas_f")}
    catch(x){fresh=false;ss.del("moas_t0");
      const n=(+ss.get("moas_f")||0)+1;
      if(["auth/invalid-credential","auth/wrong-password","auth/user-not-found"].includes(x.code)){
        if(n>=MAXTRY){ss.set("moas_u",Date.now()+LOCK_MS);ss.del("moas_f");er.textContent="Too many failed attempts. Please try again in 5 minutes."}
        else{ss.set("moas_f",n);er.textContent=ERR[x.code]}}
      else er.textContent=ERR[x.code]||`Could not sign in (${x.code||"unknown error"}). Please try again.`;
      b.disabled=false;b.textContent="Sign In"}};
}

function noAccess(fail,p){
  const msg=fail?"We could not check your access. Check your internet connection, then sign out and try again.":!p?"This account is not on the admin list. Please ask the super admin to add you.":p.active===false?"This account has been disabled. Please contact the super admin.":"No group has been assigned to this account. Please contact the super admin.";
  $("#app").innerHTML=`<div class="top"><div class="in">${brand}<button id="so" aria-label="Sign Out">${ic("out",18)}<span>Sign Out</span></button></div></div><main><div class="box" style="text-align:center;padding:1.6rem 1rem;max-width:480px;margin:1.5rem auto"><span class="ic r" style="margin:0 auto .6rem;width:44px;height:44px">${ic("lock",22)}</span><h3 style="justify-content:center">No Access</h3><p class="cps">${esc(msg)}</p>${fail?`<p class="cfh">Details: ${esc(fail)}</p>`:""}</div></main>`;
  $("#so").onclick=()=>signOut(auth);
}

async function showApp(){
  const uid=auth.currentUser&&auth.currentUser.uid;
  $("#app").innerHTML=`<div class="top"><div class="in">${brand}</div></div><main><div class="box"><div class="skl" style="width:55%"></div><div class="skl"></div><div class="skl" style="width:80%"></div></div></main>`;
  /* Find out what this account may do before showing anything. */
  let p=null,fail="";
  try{const s=await withTimeout(getDoc(doc(db,"admins",uid)),15000);p=s.exists()?s.data():null}
  catch(x){fail=x.code||x.message||"error"}
  if(!auth.currentUser||auth.currentUser.uid!==uid)return;
  const leader=!!p&&p.role==="leader",officer=!!p&&p.role==="officer";
  if(p&&p.role&&!["super","leader","officer"].includes(p.role))return noAccess(fail,p);
  if(fail||!p||p.active===false||(leader&&!GROUPS.includes(String(p.group||""))))return noAccess(fail,p);
  me={role:leader?"leader":officer?"officer":"super",group:leader?String(p.group):"",name:String(p.name||""),perms:officer&&p.perms&&typeof p.perms==="object"?p.perms:{}};
  if(officer&&!["dash","members","acts","fin","hist"].some(allowed))return noAccess(fail,p);
  const NAV=[["dash","dash","Dashboard"],["members","users",leader?"My Group":"Members"],["acts","cal","Activities"],["fin","wallet","Finance"],["hist","clock","History"],["adm","shield","Admins"]];
  /* On a phone the bottom bar holds at most 5 buttons. With more tabs, the first four stay and the rest move behind "More". */
  const TABS=NAV.filter(n=>allowed(n[0])),many=TABS.length>5;
  navMore=many?TABS.slice(4):[];
  const nav=TABS.map((n,i)=>`<button data-v="${n[0]}"${many&&i>3?' class="ov"':""}>${ic(n[1])}${n[2]}</button>`).join("")
    +(many?`<button class="mr" id="nmr" aria-haspopup="dialog" aria-label="More tabs">${ic("dots",20)}More</button>`:"");
  $("#app").innerHTML=`<div class="top"><div class="in">${brand}<button id="cp" aria-label="Change Password" title="Change Password">${ic("key",18)}<span>Password</span></button><button id="so" aria-label="Sign Out">${ic("out",18)}<span>Sign Out</span></button></div></div>
  <nav>${nav}</nav>
  <main id="v"></main>`;
  $("#so").onclick=()=>signOut(auth);
  $("#cp").onclick=openPw;
  $("nav").onclick=e=>{const b=e.target.closest("button");if(!b)return;if(b.id==="nmr")openMore();else go(b.dataset.v)};
  $("#v").onclick=e=>{if(view!=="dash")return;
    if(e.target.closest("#rpt")){openReport();return}
    if(e.target.closest("#oth")){othOpen=!othOpen;dash();return}
    if(e.target.closest("#bdv")||e.target.closest("#bdb")){openBirthdays();return}
    if(e.target.closest("#gA")){go("acts");return}
    if(e.target.closest("#roll")){openRollover();return}
    const ab=e.target.closest("[data-aid]");if(ab){openAct(ab.dataset.aid);return}
    const g=e.target.closest("[data-grp]");if(g){go("members");st.g=g.dataset.grp;draw();return}
    const b=e.target.closest("[data-id]");if(b)go("profile",b.dataset.id)};
  const noMembers=()=>{if(view==="members"||view==="profile"||view==="dash")$("#v").innerHTML='<p class="none">This account does not have access to the member records.</p>'};
  const onMembers=s=>{members=s.docs.map(d=>norm({id:d.id,...d.data()}));mLoaded=true;fill()};
  if(leader){
    /* A group leader only ever loads their own group. The Firestore rules refuse anything else. */
    const u1=onSnapshot(query(collection(db,"members"),where("group","==",me.group)),onMembers,noMembers);
    unsub=()=>u1();
    go("members");
    return;
  }
  /* Each account only subscribes to what it may read. Everything else stays untouched. */
  const stops=[];
  if(lv("members")>=1)stops.push(onSnapshot(collection(db,"members"),onMembers,noMembers));
  if(lv("acts")>=1)stops.push(onSnapshot(collection(db,"activities"),s=>{actErr=false;acts=s.docs.map(d=>normA({id:d.id,...d.data()}));fill();notify()},
    ()=>{actErr=true;acts=[];fill()}));
  /* History only redraws when you are looking at it, so the dashboard does not rebuild on every logged action. */
  if(fl("hist"))stops.push(onSnapshot(query(collection(db,"history"),orderBy("at","desc"),limit(300)),s=>{hist=s.docs.map(d=>({id:d.id,...d.data()}));if(view==="hist"||view==="profile")fill()},()=>{}));
  if(lv("fin")>=1)stops.push(FIN.start());
  if(me.role==="super")stops.push(ADM.start());
  unsub=()=>stops.forEach(f=>f());
  go(firstView());
}

/* ---------- Member photos (stored in Firestore: a small copy in the member record, a larger copy in "photos") ---------- */
const okImg=s=>typeof s==="string"&&/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(s);
const pimg=m=>okImg(m.photoThumb)?`<img class="pf" src="${m.photoThumb}" alt="">`:"";
async function fullPhoto(m){
  const c=photoCache.get(m.id);if(c&&c.t===m.photoThumb)return c.u;
  try{const s=await withTimeout(getDoc(doc(db,"photos",m.id)),10000);const u=s.exists()?(s.data().full||""):"";photoCache.set(m.id,{t:m.photoThumb,u});return u}
  catch(e){
    console.warn("Full photo could not be loaded:",e&&e.code,e&&e.message);
    if(e&&e.code==="permission-denied"&&!fullPhoto.warned){fullPhoto.warned=true;toast("Showing the small photo. The full-size photo could not be loaded (permission).")}
    return""}
}
/* The file input is attached to the page while the picker is open. Without that, some phones never report the chosen file. */
function pickPhoto(camera){return new Promise(r=>{
  const i=document.createElement("input");
  i.type="file";i.accept="image/*";
  i.style.cssText="position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none";
  if(camera)i.setAttribute("capture","environment");
  let done=false;
  const fin=f=>{if(done)return;done=true;removeEventListener("focus",onFocus);setTimeout(()=>i.remove(),0);r(f||null)};
  /* Older browsers have no "cancel" event. When the window regains focus with no file chosen, treat it as cancelled. */
  const onFocus=()=>setTimeout(()=>{if(!done&&!(i.files&&i.files.length))fin(null)},2000);
  i.addEventListener("change",()=>fin(i.files[0]));
  i.addEventListener("cancel",()=>fin(null));
  addEventListener("focus",onFocus);
  document.body.appendChild(i);
  i.click();
})}
/* Opens the picture with the normal decoder first, then a second decoder. Rejects with the reason: big, type, heic, or decode. */
function loadImg(f){return new Promise((ok,no)=>{
  if(!f)return no(new Error("decode"));
  const name=f.name||"",type=f.type||"";
  if(f.size>30*1024*1024)return no(new Error("big"));
  const heic=/heic|heif/i.test(type)||/\.(heic|heif)$/i.test(name);
  const isImg=type?/^image\//.test(type):/\.(jpe?g|png|webp|gif|heic|heif)$/i.test(name);
  if(!isImg)return no(new Error("type"));
  const u=URL.createObjectURL(f),i=new Image();
  i.onload=()=>{URL.revokeObjectURL(u);ok(i)};
  i.onerror=async()=>{URL.revokeObjectURL(u);
    try{const b=await createImageBitmap(f);b.naturalWidth=b.width;b.naturalHeight=b.height;ok(b)}
    catch{no(new Error(heic?"heic":"decode"))}};
  i.src=u})}
/* Drag and zoom inside a circle, then make a 96 px and a 320 px square copy. Redrawing also removes hidden camera data such as location. */
function cropPhoto(file){return new Promise(async res=>{
  let img;try{img=await loadImg(file)}catch(e){await showErr(imgReadErr(e&&e.message));return res(null)}
  /* The crop square shrinks on very narrow phones so it is never clipped. */
  const S=Math.max(200,Math.min(280,Math.floor(Math.min(innerWidth*0.92,420)-48))),d=$("#cr");
  d.innerHTML=`<div class="cfb"><h2>Adjust Photo</h2><div class="cft"><p>Drag to move the picture. Use the slider or pinch to zoom.</p></div>
  <div class="crw" style="width:${S}px;height:${S}px"><canvas id="crc" width="${S*2}" height="${S*2}" style="width:${S}px;height:${S}px"></canvas><span class="crm"></span></div>
  <input id="crz" type="range" min="100" max="400" value="100" aria-label="Zoom">
  <div class="cfa"><button type="button" id="crx">Cancel</button><button type="button" class="pri" id="cru">Use Photo</button></div></div>`;
  const cv=$("#crc"),cx=cv.getContext("2d"),base=Math.max(S/img.naturalWidth,S/img.naturalHeight);
  let z=1,ox=0,oy=0,lastD=0;const pts=new Map();
  const dims=()=>[img.naturalWidth*base*z,img.naturalHeight*base*z];
  const clamp=()=>{const[w,h]=dims(),mx=Math.max(0,(w-S)/2),my=Math.max(0,(h-S)/2);ox=Math.min(mx,Math.max(-mx,ox));oy=Math.min(my,Math.max(-my,oy))};
  const draw=()=>{clamp();const[w,h]=dims();cx.setTransform(2,0,0,2,0,0);cx.fillStyle="#fff";cx.fillRect(0,0,S,S);cx.drawImage(img,S/2+ox-w/2,S/2+oy-h/2,w,h)};
  const setZ=v=>{z=Math.min(4,Math.max(1,v));$("#crz").value=Math.round(z*100)};
  cv.onpointerdown=e=>{cv.setPointerCapture(e.pointerId);pts.set(e.pointerId,[e.clientX,e.clientY]);lastD=0};
  cv.onpointermove=e=>{const p=pts.get(e.pointerId);if(!p)return;
    if(pts.size===1){ox+=e.clientX-p[0];oy+=e.clientY-p[1]}
    pts.set(e.pointerId,[e.clientX,e.clientY]);
    if(pts.size===2){const[a,b]=[...pts.values()],dd=Math.hypot(a[0]-b[0],a[1]-b[1]);if(lastD)setZ(z*dd/lastD);lastD=dd}
    draw()};
  cv.onpointerup=cv.onpointercancel=e=>{pts.delete(e.pointerId);lastD=0};
  cv.onwheel=e=>{e.preventDefault();setZ(z*(e.deltaY<0?1.06:.94));draw()};
  $("#crz").oninput=e=>{setZ(e.target.value/100);draw()};
  const out=(size,q)=>{const c=document.createElement("canvas");c.width=c.height=size;const x=c.getContext("2d"),k=size/S,[w,h]=dims();
    x.fillStyle="#fff";x.fillRect(0,0,size,size);x.imageSmoothingQuality="high";x.drawImage(img,(S/2+ox-w/2)*k,(S/2+oy-h/2)*k,w*k,h*k);return c.toDataURL("image/jpeg",q)};
  d.oncancel=()=>res(null);
  $("#crx").onclick=()=>{d.close();res(null)};
  $("#cru").onclick=()=>{const r={thumb:out(96,.78),full:out(320,.82)};d.close();res(r)};
  d.showModal();draw();
})}
/* Photo menu. Resolves to {thumb, full}, "remove", or null (cancelled). */
function getPhoto(has){return new Promise(res=>{
  const d=$("#cf");
  d.innerHTML=`<div class="cfb pmenu"><span class="cfi p">${ic("cam",26)}</span><h2>Member Photo</h2><div class="cft"><p>Use a clear, front-facing photo. You can pick one from your gallery, Google Drive, or Files.</p></div>
  <button type="button" class="pri" id="pmt">${ic("cam",18)}Take Photo</button><button type="button" id="pmc">${ic("img",18)}Choose Photo</button>${has?`<button type="button" class="del2" id="pmr">${ic("trash",18)}Remove Photo</button>`:""}<button type="button" class="gh" id="pmx" style="margin:.5rem auto 0;display:flex">Cancel</button></div>`;
  let done=false;const fin=v=>{if(done)return;done=true;res(v)};
  const go=async cam=>{d.close();const f=await pickPhoto(cam);if(!f)return fin(null);fin(await cropPhoto(f))};
  $("#pmt").onclick=()=>go(true);$("#pmc").onclick=()=>go(false);
  if(has)$("#pmr").onclick=()=>{d.close();fin("remove")};
  $("#pmx").onclick=()=>{d.close();fin(null)};
  d.oncancel=()=>fin(null);
  d.showModal();
})}
async function changePhoto(id){
  const m=members.find(x=>x.id===id);if(!m)return;
  const r=await getPhoto(!!m.photoThumb);if(!r)return;
  const rm=r==="remove";
  busy(rm?"Removing photo…":"Saving photo…");
  try{const b=writeBatch(db);
    if(rm){b.update(doc(db,"members",id),{photoThumb:""});b.delete(doc(db,"photos",id))}
    else{b.update(doc(db,"members",id),{photoThumb:r.thumb});b.set(doc(db,"photos",id),{full:r.full,at:serverTimestamp()})}
    logH(b,rm?"Photo removed":m.photoThumb?"Photo changed":"Photo added","",id,full(m),[]);
    await withTimeout(b.commit(),20000);photoCache.delete(id);busyEnd();toast(rm?"Photo removed.":"Photo saved.")}
  catch(x){busyEnd();console.error("Photo save failed:",x.code,x.message);showErr(errInfo(x,rm?"remove the photo":"save the photo"))}
}

/* ---------- Change own password ---------- */
/* Password box with a show / hide eye button. */
const pwBox=a=>`<span class="pw"><input type="password" ${a}><button type="button" aria-label="Show or hide password">${ic("eye",18)}</button></span>`;
const pwWire=root=>root.querySelectorAll(".pw button").forEach(b=>b.onclick=()=>{const i=b.previousElementSibling;i.type=i.type==="password"?"text":"password"});
function openPw(){
  const u0=auth.currentUser;if(!u0)return;
  $("#dlg").innerHTML=`<form id="pf"><div class="dh"><h2>Change Password</h2><small class="hint">${esc(u0.email)}</small></div>
  <div class="bd"><div class="grid">
  <label class="w">Current Password${pwBox('name="cur" required autocomplete="current-password"')}</label>
  <label class="w">New Password${pwBox('name="n1" required minlength="10" autocomplete="new-password"')}<small class="hint">At least 10 characters. A short sentence you can remember works well.</small></label>
  <label class="w">Confirm New Password${pwBox('name="n2" required autocomplete="new-password"')}</label>
  </div><p class="err" id="pe" role="alert"></p></div>
  <div class="foot"><button type="button" id="cx">Cancel</button><button class="pri" id="ps">Change Password</button></div></form>`;
  const f=$("#pf").elements;
  pwWire($("#pf"));
  $("#cx").onclick=()=>$("#dlg").close();
  $("#pf").onsubmit=async e=>{e.preventDefault();const er=$("#pe"),b=$("#ps");er.textContent="";
    if(f.n1.value.length<10){er.textContent="The new password must be at least 10 characters.";f.n1.focus();return}
    if(f.n1.value!==f.n2.value){er.textContent="The two new passwords do not match.";f.n2.focus();return}
    if(f.n1.value===f.cur.value){er.textContent="The new password must be different from the current one.";f.n1.focus();return}
    b.disabled=true;b.textContent="Saving…";
    try{const u=auth.currentUser;
      await withTimeout(reauthenticateWithCredential(u,EmailAuthProvider.credential(u.email,f.cur.value)),20000);
      await withTimeout(updatePassword(u,f.n1.value),20000);
      reAt=Date.now();
      try{const hb=writeBatch(db);logH(hb,"Password changed","",u.uid,u.email,[]);await withTimeout(hb.commit(),10000)}catch{}
      $("#dlg").close();toast("Password changed.")}
    catch(x){
      er.textContent=x.message==="timeout"||x.code==="auth/network-request-failed"?"No connection. Please try again."
        :["auth/wrong-password","auth/invalid-credential"].includes(x.code)?"The current password is wrong."
        :x.code==="auth/too-many-requests"?"Too many attempts. Please wait a few minutes."
        :x.code==="auth/weak-password"?"That password is too weak. Try a longer one."
        :"Could not change the password. Please try again.";
      b.disabled=false;b.textContent="Change Password";f.cur.select()}};
  $("#dlg").showModal();f.cur.focus();
}

const MORE_HINT={hist:"See who changed what",adm:"Add group leaders and officers",fin:"Funds ledger and reports",acts:"Events and attendance",members:"Member records",dash:"Ministry overview"};
/* The "More" sheet: slides up from the bottom on a phone (the dialog is already a bottom sheet there). */
function openMore(){
  const cur=view==="profile"?"members":view;
  $("#dlg").innerHTML=`<div class="fm"><div class="dh"><h2>More</h2></div><div class="bd"><div class="bl">${navMore.map(n=>`<button class="li${cur===n[0]?" cur":""}" data-mv="${n[0]}"><span class="av rd">${ic(n[1],20)}</span><span class="lt"><b>${n[2]}</b><small>${MORE_HINT[n[0]]||""}</small></span>${cur===n[0]?'<span class="pill y">Open</span>':ic("next",16)}</button>`).join("")}</div></div><div class="foot"><button type="button" class="pri" id="cx">Close</button></div></div>`;
  $("#cx").onclick=()=>$("#dlg").close();
  $("#dlg .bl").onclick=e=>{const b=e.target.closest("[data-mv]");if(!b)return;$("#dlg").close();go(b.dataset.mv)};
  if(!$("#dlg").open)$("#dlg").showModal();
}
function go(v,id){
  if(!allowed(v)){v=firstView();id=null}
  animUntil=0;if(v==="dash")animNext=true;
  view=v;pid=id||null;Object.assign(st,{q:"",g:"",s:"",r:"",sort:"name"});Object.assign(sa,{q:"",f:"all"});Object.assign(pg,{m:1,a:1,h:1,p:1,f:1});
  document.querySelectorAll("nav button").forEach(b=>b.classList.toggle("on",b.dataset.v===(v==="profile"?"members":v)));
  const mr=$("#nmr");if(mr)mr.classList.toggle("on",navMore.some(n=>n[0]===v));
  if(v==="members")shell();
  if(v==="acts")shellA();
  if(v==="hist")shellH();
  if(v==="fin")FIN.shell();
  if(v==="adm")ADM.shell();
  if(v==="profile")history.pushState(null,"");
  fill();scrollTo(0,0);
  const vv=$("#v");vv.classList.remove("vin");void vv.offsetWidth;vv.classList.add("vin");
  clearTimeout(go.t);go.t=setTimeout(()=>vv.classList.remove("vin"),400);
}
const fill=()=>{
  if(view==="dash"&&Date.now()<animUntil){clearTimeout(fill.t);fill.t=setTimeout(()=>{if(view==="dash")dash()},animUntil-Date.now()+50);return}
  view==="dash"?dash():view==="profile"?prof():view==="acts"?drawActs():view==="hist"?drawHist():view==="fin"?FIN.draw():view==="adm"?ADM.draw():draw();
};
function dash(){
  if(!mLoaded){
    $("#v").innerHTML=`<div class="ph2"><div class="ptl"><span class="eb">Ministry Overview</span><h2>Dashboard</h2></div></div><div class="stats">${'<div class="stat"><div class="skl" style="width:100%;height:44px;margin:0"></div></div>'.repeat(4)}</div><div class="cols">${'<div class="box"><div class="skl" style="width:55%"></div><div class="skl"></div><div class="skl" style="width:80%"></div></div>'.repeat(3)}</div>`;
    return;
  }
  const play=animNext&&!matchMedia("(prefers-reduced-motion:reduce)").matches;
  animNext=false;
  if(play){animUntil=Date.now()+1600;requestAnimationFrame(()=>requestAnimationFrame(()=>runAnim($("#v"))))}
  let rc=0;
  const cu=(n,s="")=>`<span class="nu" data-to="${n}" data-s="${s}">${play?"0"+s:n+s}</span>`;
  const n=s=>members.filter(m=>m.status===s).length,A=n("Active"),I=n("Inactive");
  const now=new Date(),yr=now.getFullYear(),tdy=new Date(yr,now.getMonth(),now.getDate());
  const box=(t,i,c,body,x="",tail="")=>`<div class="box ${x}${play?" rise":""}"${play?` style="--rd:${(rc++*.1).toFixed(2)}s"`:""}><h3><span class="ic ${c}">${ic(i,16)}</span>${t}${tail?`<span class="tl">${tail}</span>`:""}</h3>${body}</div>`;

  const hr=now.getHours(),greet=hr<12?"Good morning":hr<18?"Good afternoon":"Good evening";
  const doy=Math.floor((tdy-new Date(yr,0,0))/864e5),vs=VERSES[doy%VERSES.length];
  const wel=`<section class="wel" aria-label="Welcome"><div class="wm"><span class="wh">Shalom!</span><p>${greet}. Welcome back to the ministry dashboard, and thank you for your service.</p></div><figure class="vs"><figcaption>Verse of the Day</figcaption><blockquote>“${esc(vs[0])}”</blockquote>${esc(vs[1])} · Douay-Rheims</figure></section>`;

  const sc={};members.forEach(m=>{const s=m.status||"";sc[s]=(sc[s]||0)+1});
  const others=STATUS.filter(s=>s!=="Active"&&s!=="Inactive");
  const extra=Object.keys(sc).filter(k=>k&&!STATUS.includes(k));
  const oc=(s,e,c)=>`<div class="oc${c?"":" z"}"><span>${e}</span><span>${esc(s)}</span><b>${c}</b></div>`;
  const othp=othOpen?`<div class="oth" id="othp"><p class="cps" style="margin:0 0 .5rem">Members who are not Active or Inactive, shown by status.</p><div class="og">${others.map(s=>oc(s,SI[s]||"⚪",sc[s]||0)).join("")}${extra.map(s=>oc(s,"⚪",sc[s])).join("")}${sc[""]?oc("No Status","⚪",sc[""]):""}</div></div>`:"";
  const othT=`<button class="stat" id="oth" aria-expanded="${othOpen}" aria-controls="othp" title="Show or hide every other status"><span class="ic r">${ic("dots",22)}</span><div><b>${cu(members.length-A-I)}</b><span>Other Status</span></div><span class="cv">${ic("chev",18)}</span></button>`;

   const gc=GROUPS.map(g=>members.filter(m=>m.group===g).length),mx=Math.max(1,...gc),ng=members.length-gc.reduce((a,b)=>a+b,0);
  const ord=s=>{const i=STATUS.indexOf(s);return i<0?99:i};
  const gsb=g=>{const c={};members.filter(m=>m.group===g).forEach(m=>{const s=m.status||"No Status";c[s]=(c[s]||0)+1});return Object.entries(c).sort((a,b)=>ord(a[0])-ord(b[0]))};
  const present=new Set();
  const leadOf=g=>members.find(m=>m.role===`Group ${g} Lead`);
  const rowsG=GROUPS.map((g,i)=>{const e=gsb(g);e.forEach(([s])=>present.add(s));
    const tot=gc[i],cnt=s=>(e.find(x=>x[0]===s)||[0,0])[1],a=cnt("Active"),ia=cnt("Inactive"),o=tot-a-ia;
    const parts=[a&&`${a} active`,ia&&`${ia} inactive`,o&&`${o} other`].filter(Boolean).join(" · ")||"No members yet";
    const ld=leadOf(g),w=tot?Math.max(tot/mx*100,8):0;
    const tip=`Group ${g}: ${e.map(([s,k])=>`${k} ${s}`).join(", ")||"no members yet"}. Tap to view.`;
    return `<button class="gr2" data-grp="${g}" title="${esc(tip)}">
      <span class="g2h"><span class="gb">${g}</span><span class="g2t"><b>Group ${g}</b><small>${ic("clock",12)}${GTIME[g]||"No Mass time"}</small></span><span class="g2n"><b>${cu(tot)}</b><small>${tot===1?"member":"members"}</small></span></span>
      <span class="sg" data-w="${w}" style="width:${play?0:w}%;transition-delay:${i*.12}s">${e.map(([s,k])=>`<i style="flex:${k};background:${scol(s)}"></i>`).join("")}</span>
      <span class="g2f"><span>${parts}</span><span class="g2l${ld?"":" no"}">${ic("flag",12)}${ld?esc(ld.firstName+" "+ld.lastName):"No lead"}</span></span></button>`}).join("");
  const lgd=[...present].sort((a,b)=>ord(a)-ord(b)).map(s=>`<span><i class="dt" style="background:${scol(s)}"></i>${esc(s)}</span>`).join("");
  const grp=`<p class="cps">${cu(members.length-ng)} of ${members.length} members are in a group${ng?` · <b style="color:var(--red)">${ng} not assigned</b>`:""}. Bar length compares group sizes; colors show status.</p>${lgd?`<div class="lg">${lgd}</div>`:""}${rowsG}`;
  
  const SHOW=5;
  const hasB=members.filter(m=>m.status!=="Deceased"&&m.status!==REMOVED&&m.birthday);
  const up=hasB.map(m=>{const[,mm,dd2]=m.birthday.split("-");let d=new Date(yr,+mm-1,+dd2);if(d<tdy)d=new Date(yr+1,+mm-1,+dd2);return{m,d,n:Math.round((d-tdy)/864e5)}}).sort((a,b)=>a.n-b.n||nm(a.m).localeCompare(nm(b.m)));
  const soon=up.filter(u=>u.n<=14);
  const when=k=>k===0?"Today":k===1?"Tomorrow":"In "+k+" days";
  const brow=u=>`<button class="li${u.n===0?" bdt":""}" data-id="${u.m.id}"><span class="db"><b>${u.d.getDate()}</b><small>${u.d.toLocaleDateString("en",{month:"short"})}</small></span><span class="lt"><b>${esc(nm(u.m))}</b><small>Turns ${u.d.getFullYear()-+u.m.birthday.slice(0,4)}${u.m.group?" · Group "+esc(u.m.group):""}</small></span><span class="pill ${u.n===0?"y pop":"n"}">${when(u.n)}</span></button>`;
  const rows=soon.map(brow);bdFull=rows.join("");bdCount=soon.length;
  const bdh=soon.length
    ?`<div class="bl">${rows.slice(0,SHOW).join("")}</div>`+(soon.length>SHOW?`<button class="more" id="bdv">${ic("expand",16)} View All ${soon.length}</button>`:"")
    :`<p class="none">${hasB.length?"No birthdays in the next 2 weeks.":"No birthdays recorded yet. Add them in each member's profile."}</p>`+(hasB.length?`<div class="sh2">Next Birthday</div><div class="bl">${brow(up[0])}</div>`:"");
  const bdc=soon.length?`<span class="pill y" title="Birthdays in the next 2 weeks">${cu(soon.length)}</span>`:"";

  /* birthday-today banner */
  const bt=up.filter(u=>u.n===0),CC=["#d4b277","#c4636b","#6a5a9c","#4f8f69","#6a8fd8","#d98f5f"];
  const conf=Array.from({length:18},(_,i)=>`<i class="cf1" style="left:${(i*37+11)%100}%;background:${CC[i%6]};animation-duration:${2.2+(i%5)*.5}s;animation-delay:${(i%7)*.35}s"></i>`).join("");
  const bnr=bt.length?`<button class="bban${play?" rise":""}" id="bdb" aria-label="Birthday today">${conf}<span class="bi">🎂</span><span class="bt"><b>${bt.length===1?`Happy Birthday, ${esc(bt[0].m.firstName)}!`:`${bt.length} birthdays today! 🎉`}</b><small>${esc(bt.map(u=>`${u.m.firstName} ${u.m.lastName} (${u.d.getFullYear()-+u.m.birthday.slice(0,4)})`).join(" · "))} · Tap for details</small></span></button>`:"";

  const holder=r=>members.find(m=>m.role===r);
  const rb=(m,r)=>`<button class="li" data-id="${m.id}"><span class="av rd">${pimg(m)||ic(ri(r),20)}</span><span class="lt"><b>${esc(nm(m))}</b><small class="rl">${esc(r)}</small></span></button>`;
  const rr=r=>{const m=holder(r);return m?rb(m,r):""};
  const other=members.filter(m=>m.role&&!ROLES.includes(m.role));
  const vac=ROLES.filter(r=>!holder(r)),filled=ROLES.length-vac.length+other.length;
  const offh=filled?`<div class="sh2">Officers</div>${ROLES.slice(0,6).map(rr).join("")||'<p class="none">None assigned.</p>'}<div class="sh2">Group Leads</div>${ROLES.slice(6).map(rr).join("")||'<p class="none">None assigned.</p>'}${other.length?`<div class="sh2">Other Roles</div>${other.map(m=>rb(m,m.role)).join("")}`:""}`:'<p class="none">No roles assigned yet.</p>';

  const{act,res,pct}=completeness();
  const rec=`<div class="cp"><div class="gt"><i data-w="${pct}" style="width:${play?0:pct}%"></i></div><b>${cu(pct,"%")}</b></div><p class="cps">${act.length?"Active member records are "+pct+"% complete.":"No active members yet."}</p>`
    +res.map(([l,a])=>a.length?`<details class="ck"><summary>${ic("alert",16)}<span>${l}</span><b class="pill r">${a.length}</b></summary><div class="mn">${a.map(m=>`<button data-id="${m.id}">${esc(nm(m))}</button>`).join("")}</div></details>`
      :`<div class="ck ok">${ic("check",16)}<span>${l}</span><b class="pill g">Complete</b></div>`).join("");

  /* Award Watch: who is eligible for the Saint John Berchmans Award (10+ years of service) */
  const awRow=m=>`<button class="li" data-id="${m.id}"><span class="av rd">${pimg(m)||ic("medal",20)}</span><span class="lt"><b>${esc(nm(m))}</b><small>${esc(span(m.start)||"")} in service${m.group?" · Group "+esc(m.group):""}</small></span></button>`;
  const elig=members.filter(m=>m.status==="Active"&&!m.berchmans&&yearsServed(m)>=10).sort((a,b)=>yearsServed(b)-yearsServed(a));
  const near=members.filter(m=>m.status==="Active"&&!m.berchmans&&yearsServed(m)>=9&&yearsServed(m)<10);
  const awh=(elig.length?`<div class="sh2" style="margin-top:0">Eligible now (10+ years)</div>${elig.map(awRow).join("")}`:"")
    +(near.length?`<div class="sh2">Within a year</div>${near.map(awRow).join("")}`:"")
    ||'<p class="none">No one is near the 10-year mark yet.</p>';
  const awTail=elig.length?`<span class="pill y">${elig.length}</span>`:"";
  /* School Year: members at their final level who need a decision */
  const rvAll=members.filter(m=>m.status==="Active"&&REVIEW.has(m.schoolLevel)).sort((a,b)=>SCHOOL.indexOf(b.schoolLevel)-SCHOOL.indexOf(a.schoolLevel)||nm(a).localeCompare(nm(b)));
  const rvRow=m=>`<button class="li" data-id="${m.id}"><span class="av rd">${pimg(m)||ic("school",20)}</span><span class="lt"><b>${esc(nm(m))}</b><small>${esc(m.schoolLevel)}${m.group?" · Group "+esc(m.group):""}</small></span></button>`;
  const sch=(rvAll.length?`<p class="cps" style="margin:0 0 .3rem">${rvAll.length} active member${rvAll.length>1?"s are":" is"} at a final school level and may be leaving soon.</p><div class="bl">${rvAll.slice(0,5).map(rvRow).join("")}</div>${rvAll.length>5?`<p class="cps">…and ${rvAll.length-5} more.</p>`:""}`:`<p class="none">No one is at a final school level.</p>`)
    +(lv("members")>=2&&fl("bulk")?`<button class="more" id="roll">${ic("school",16)} Open School Year Rollover</button>`:"");
  const schTail=rvAll.length?`<span class="pill y">${rvAll.length}</span>`:"";
  const openA=acts.filter(a=>a.status==="Scheduled"&&a.date).sort(ASC),lateA=openA.filter(late),nextA=openA.filter(a=>!late(a));
  const arow=a=>{const k=dd(a.date);return `<button class="li" data-aid="${a.id}">${dblk(a.date)}<span class="lt"><b>${esc(a.title)}</b><small>${asub(a)}</small></span><span class="pill ${k<0?"r":k<=NOTIFY_DAYS?"y":"n"}">${k<0?"Needs Update":whenA(k)}</span></button>`};
  const aShow=[...lateA,...nextA].slice(0,5);
  const ah=actErr?'<p class="none">Could not load activities. In Firebase, allow signed-in users to read and write the “activities” collection in the Firestore rules.</p>'
    :(aShow.length?`${lateA.length?`<p class="cps" style="margin:0 0 .3rem;color:var(--red)">${lateA.length} past activit${lateA.length>1?"ies need":"y needs"} a Done or Not Done update.</p>`:""}<div class="bl">${aShow.map(arow).join("")}</div>`:`<p class="none">No upcoming activities. Schedule one from the Activities tab.</p>`)
      +`<button class="more" id="gA">${ic("expand",16)} Open Activities</button>`;
  const atail=lateA.length?`<span class="pill r" title="Past activities that need an update">${lateA.length}</span>`:nextA.length?`<span class="pill n" title="Upcoming activities">${nextA.length}</span>`:"";

  $("#v").innerHTML=`<div class="ph2 dsh"><div class="ptl"><span class="eb">Ministry Overview</span><h2>Dashboard</h2><p>Membership, activities, birthdays, and records at a glance.</p></div><div class="pmeta">${now.toLocaleDateString("en",{weekday:"long",month:"long",day:"numeric"})}<span class="chip"><i></i>${S.n}</span>${lv("acts")>=1?`<button class="gh" id="rpt" title="Create a ministry report for the parish priest" aria-label="Create ministry report">${ic("doc",15)}Report</button>`:""}</div></div>
  ${wel}${bnr}
  <div class="stats">${stat(cu(members.length),"Total Members","users","p")}${stat(cu(A),"Active","check","g")}${stat(cu(I),"Inactive","pause","y")}${othT}</div>
  ${othp}
  <div class="cols">
  ${lv("acts")>=1?box("Upcoming Activities","cal","g",ah,"",atail):""}
  ${box("Members per Group","users","p",grp)}
  ${box("Birthdays in the Next 2 Weeks","cake","y",bdh,soon.length?"bdbox bdy":"",bdc)}
  ${box("Award Watch","medal","y",awh,"",awTail)}
    ${box("School Year","school","p",sch,"",schTail)}
  ${box("Officers and Leaders","cross","r",offh+(vac.length&&filled?`<p class="vac">Vacant: ${vac.join(", ")}</p>`:""),"rbx")}
  ${box("Records to Complete","alert","r",rec)}
  </div>`;
}
function openBirthdays(){
  const end=new Date();end.setDate(end.getDate()+14);
  $("#dlg").innerHTML=`<div class="fm"><div class="dh"><h2>Upcoming Birthdays</h2><small class="hint">${bdCount} birthday${bdCount>1?"s":""} through ${end.toLocaleDateString("en",{month:"long",day:"numeric"})}. Tap a name to open the profile.</small></div>
  <div class="bd bl" id="bdl">${bdFull}</div><div class="foot"><button type="button" class="pri" id="cx">Close</button></div></div>`;
  $("#cx").onclick=()=>$("#dlg").close();
  $("#bdl").onclick=e=>{const b=e.target.closest("[data-id]");if(b){$("#dlg").close();go("profile",b.dataset.id)}};
  $("#dlg").showModal();
}

function shell(){
  const L=isLeader();
  $("#v").innerHTML=`<div class="ph2"><div class="ptl"><span class="eb">${L?"Group "+esc(me.group)+(GTIME[me.group]?" · "+GTIME[me.group]:""):"Member Directory"}</span><h2>${L?"My Group":"Members"}</h2><p>${L?"View and update the members of your group.":lv("members")>=2?"Search, filter, and manage every member record.":"Search and view every member record."}</p><span class="chip" id="cnt" style="margin-top:.45rem"></span> <button class="gh imp" id="imp" title="Import members from a CSV file (rarely needed)">${ic("impo",14)}Import from file</button> <button class="gh imp" id="rlm" title="Advance everyone's school level for the new school year">${ic("school",14)}School year rollover</button></div>
  <div class="acts"><button id="ex" class="ib" aria-label="Export">${ic("expo",18)}<span>Export</span></button><button id="add" class="pri addb" aria-label="Add Member">${ic("plus",18)}<span>Add Member</span></button></div></div>
  <div class="tools"><div class="srch">${ic("search",18)}<input id="q" type="search" placeholder="Search by name"></div><button id="ft">${ic("filter",18)}Filters<em id="fb" hidden></em></button></div>
  <div class="fc" id="fc"></div><div id="list"></div><div id="pgm"></div>`;
  /* Leaders and officers only get the buttons they were granted. */
  const ME=lv("members")>=2,BK=fl("bulk");
  if(!ME)$("#add").remove();
  if(!(ME&&BK)){$("#imp").remove();$("#rlm").remove()}
  if(!BK)$("#ex").remove();
  $("#q").oninput=e=>{st.q=e.target.value;pg.m=1;draw()};
  $("#ft").onclick=openFilters;
  $("#fc").onclick=e=>{const b=e.target.closest("[data-x]");if(b){st[b.dataset.x]=b.dataset.x==="sort"?"name":"";pg.m=1;draw()}};
  if($("#ex"))$("#ex").onclick=openExport;
  if($("#imp"))$("#imp").onclick=()=>openImport();
  if($("#rlm"))$("#rlm").onclick=openRollover;
  if($("#add"))$("#add").onclick=()=>openForm(null);
  $("#pgm").onclick=pgClick("m",draw);
  $("#list").onclick=e=>{const c=e.target.closest(".card");if(c)go("profile",c.dataset.id)};
}

function draw(){
  const q=st.q.trim().toLowerCase();
  const a=members.filter(m=>(!q||`${m.firstName} ${m.middleName} ${m.lastName}`.toLowerCase().includes(q))&&
    (!st.g||m.group===st.g)&&(!st.s||m.status===st.s)&&(!st.r||m.role===st.r));
  a.sort((x,y)=>st.sort==="bday"?(day(x)||"99").localeCompare(day(y)||"99"):nm(x).localeCompare(nm(y)));
  shown=a.length;
  const mw=n=>n===1?"member":"members";
  $("#cnt").textContent=a.length===members.length?`${a.length} ${mw(a.length)}`:`${a.length} of ${members.length} ${mw(members.length)}`;
  const lab={s:esc(sl(st.s)),g:"Group "+esc(st.g),r:rbadge(st.r)+esc(st.r),sort:"Sorted by Birthday"};
  const act=["s","g","r"].filter(k=>st[k]);if(st.sort!=="name")act.push("sort");
  $("#fb").hidden=!act.length;$("#fb").textContent=act.length;
  $("#fc").innerHTML=act.map(k=>`<button class="ch on" data-x="${k}">${lab[k]}</button>`).join("");
  if($("#fok"))$("#fok").textContent=`Show ${a.length} Member${a.length===1?"":"s"}`;
  $("#pgm").innerHTML=pager("m",a.length);
  $("#list").innerHTML=a.length?slice("m",a).map(m=>`<button class="card" data-id="${m.id}">
    <span class="av">${ini(m)}${pimg(m)}${m.group?`<i>${esc(m.group)}</i>`:""}</span>
    <span><b>${esc(nm(m))}</b><small>${rbadge(m.role)}${esc(m.role||"No Role")}${m.contact?" · "+esc(m.contact):""}</small>
    ${m.status?`<span class="st">${esc(sl(m.status))}</span>`:""}</span></button>`).join(""):
    `<p class="none">${members.length?"No members match your search or filters.":"No members yet. Select Add Member to get started."}</p>`;
}

function openFilters(){
  const grp=(t,k,arr,lb=x=>esc(x))=>`<div class="sh">${t}</div><div class="chs">${arr.map(v=>`<button type="button" class="ch" data-k="${k}" data-v="${esc(v)}" title="${esc(SD[v]||"")}">${lb(v)}</button>`).join("")}</div>`;
  $("#dlg").innerHTML=`<div class="fm"><div class="dh"><h2>Filters</h2></div><div class="bd">
  ${grp("Status","s",STATUS,x=>esc(sl(x)))}${isLeader()?"":grp("Group","g",GROUPS,x=>"Group "+x)}${grp("Role","r",ROLES,x=>rbadge(x)+esc(x))}${grp("Sort By","sort",["name","bday"],x=>x==="name"?"Last Name":"Birthday")}</div>
  <div class="foot"><button type="button" class="lft" id="fclr">Clear All</button><button type="button" class="pri" id="fok"></button></div></div>`;
  const sync=()=>{document.querySelectorAll("#dlg .ch").forEach(c=>c.classList.toggle("on",st[c.dataset.k]===c.dataset.v));pg.m=1;draw()};
  $("#dlg .bd").onclick=e=>{const c=e.target.closest(".ch");if(!c)return;
    const k=c.dataset.k,v=c.dataset.v;st[k]=k==="sort"?v:(st[k]===v?"":v);sync()};
  $("#fclr").onclick=()=>{Object.assign(st,{g:"",s:"",r:"",sort:"name"});sync()};
  $("#fok").onclick=()=>$("#dlg").close();
  sync();$("#dlg").showModal();
}

function prof(){
  const m=members.find(x=>x.id===pid);
  if(!m){if(members.length)go("members");return}
  const v=(x,tel)=>x?(tel?`<a href="tel:${esc(x)}">${esc(x)}</a>`:esc(x)):'<span class="na">Not Provided</span>';
  const f=(l,x,tel,i)=>`<div class="f"><small>${i?`<span class="ri">${ic(i,14)}</span>`:""}${l}</small>${v(x,tel)}</div>`;
  const sec=(t,i,c,body)=>`<div class="box"><h3><span class="ic ${c}">${ic(i,16)}</span>${t}</h3>${body}</div>`;
  const cell=(x,l,i,c)=>`<div class="cell"><span class="ic ${c}">${ic(i,18)}</span><b>${x}</b><span>${l}</span></div>`;
  const awards=AW.map(a=>m[a.k]?`<div class="medal ${a.c}"><span class="mdl">${ic("medal",26)}</span><div><b>${a.n}</b><small>${a.d}</small><span class="dt2">Given ${fmtL(m[a.k])}</span></div></div>`
    :`<div class="medal off"><span class="mdl">${ic("medal",26)}</span><div><b>${a.n}</b><small>${a.d}</small><small>Not Yet Received</small></div></div>`).join("");
  $("#v").innerHTML=`<button class="back" id="bk">${ic("back",18)}Members</button>
  <div class="hero"><span class="av big" id="chp" role="button" tabindex="0" title="Change photo" aria-label="Change photo">${ini(m)}${pimg(m)}<i>${ic("cam",11)}</i></span>
  <div class="hn"><h2>${esc(full(m))}</h2><p>${rbadge(m.role,16)}${esc(m.role||"No Role Assigned")}${m.group?" · Group "+esc(m.group):""}</p>${m.status?`<span class="st" title="${esc(SD[m.status]||"")}">${esc(sl(m.status))}</span>`:""}${m.confirmation?`<span class="tag ${m.confirmation==="Confirmed"?"ok":"no"}">${m.confirmation==="Confirmed"?ic("check",14):""}${esc(m.confirmation)}</span>`:""}</div>
  <div class="acts">${isLeader()?"":`<button id="pp">${ic("print",18)}Print Profile</button>`}${isLeader()||lv("members")>=2?`<button class="pri" id="ed">${ic("edit",18)}Edit</button>`:""}</div></div>
  <div class="strip">${cell(m.birthday?age(m.birthday):"—","Age","cake","y")}${cell(span(m.start,m.end)||"—","In Service","clock","g")}${cell(m.group||"—","Group","users","p")}</div>
  <div class="box" style="margin-bottom:.75rem"><h3><span class="ic y">${ic("medal",16)}</span>Awards and Recognition</h3><div class="aw">${awards}</div></div>
  <div class="cols">
  ${sec("Personal","user","p",f("Gender",m.gender)+f("Birthday",fmtL(m.birthday),0,"cake")+f("Sacrament of Confirmation",m.confirmation,0,"drop"))}
  ${sec("Contact","phone","g",f("Contact Number",m.contact,1,"phone")+f("Messenger",m.messenger,0,"chat")+f("Home Address",m.address,0,"pin"))}
  ${sec("Parent or Guardian","users","r",f("Name",m.guardian)+f("Contact Number",m.guardianContact,1,"phone"))}
  ${sec("School","school","y",f("Level",m.schoolLevel)+f("School Name",m.schoolName))}
  ${sec("Service","cross","p",f("Status",m.status?sl(m.status):"")+f("Role",m.role,0,m.role?ri(m.role):"")+f("Started",fmtL(m.start),0,"cal")+f("Ended",m.end?fmtL(m.end):m.start?"Ongoing":"",0,"cal"))}
  </div>`;
  $("#bk").onclick=()=>history.back();
  if($("#ed"))$("#ed").onclick=()=>openForm(m.id);
  if($("#pp"))$("#pp").onclick=()=>printProfile(m);
  if(isLeader()||lv("members")>=2){$("#chp").onclick=()=>changePhoto(m.id);$("#chp").onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();changePhoto(m.id)}}}
  else{const c=$("#chp");c.removeAttribute("role");c.removeAttribute("tabindex");c.removeAttribute("title");c.setAttribute("aria-label","Member photo");c.style.cursor="default";const i=c.querySelector("i");if(i)i.remove()}
  if(okImg(m.photoThumb))fullPhoto(m).then(u=>{const el=document.querySelector("#v .av.big img.pf");if(okImg(u)&&el&&pid===m.id)el.src=u});
  if(!fl("hist"))return;
  $("#v").insertAdjacentHTML("beforeend",`<div class="box" style="margin-top:.75rem"><h3><span class="ic p">${ic("clock",16)}</span>History</h3><div id="phl"></div><div id="php"></div></div>`);
  const ph=()=>{const l=hist.filter(h=>h.refId===m.id);$("#php").innerHTML=pager("p",l.length);$("#phl").innerHTML=slice("p",l).map(hrow).join("")||'<p class="none">No changes recorded yet.</p>'};
  ph();$("#php").onclick=e=>{const b=e.target.closest("[data-p]");if(b&&!b.disabled){pg.p=+b.dataset.p;ph()}};
}

function openForm(id){
  const m=members.find(x=>x.id===id)||{};
  /* A group leader sees and saves only the fields they are allowed to change. */
  const FF=isLeader()?F.filter(f=>LEADER_EDIT.has(f[0])):F;
  const field=([k,l,t])=>{
    let inp;
    if(Array.isArray(t)){const tl=isLeader()&&k==="status"?t.filter(x=>x!==REMOVED):t,o=m[k]&&!tl.includes(m[k])?[...tl,m[k]]:tl,lb=k==="status"?sl:x=>x;
      inp=`<select name="${k}"><option value="">Not Set</option>${o.map(x=>`<option value="${esc(x)}"${m[k]===x?" selected":""}>${esc(lb(x))}</option>`).join("")}</select>`
        +(k==="status"?`<small class="hint" id="sth">${esc(SD[m.status]||"")}</small>`:"")}
    else if(PH.includes(k))inp=`<input name="${k}" type="tel" inputmode="numeric" maxlength="11" pattern="09[0-9]{9}" placeholder="09XXXXXXXXX" title="11 digits starting with 09, like 09171234567" value="${esc(m[k])}">`;
    else inp=`<input name="${k}" type="${t==="date"?"date":"text"}" value="${esc(m[k])}"${k==="lastName"||k==="firstName"?" required":""}>`;
    return (SEC[k]?`<div class="sh">${SEC[k]}</div>`:"")+`<label class="${t==="w"?"w":""}">${l}${inp}</label>`};
  $("#dlg").innerHTML=`<form id="mf"><div class="dh"><h2>${id?"Edit Member":"New Member"}</h2></div>
  <div class="bd">${isLeader()?'<p class="cps" style="margin-top:0">Group, role, service dates and awards can only be changed by the super admin.</p>':""}<div class="phr"><span class="av" id="fpv"></span><div><b>Photo</b><small class="hint" id="fph"></small><button type="button" id="fpb">${ic("cam",16)}<span id="fpt">Add Photo</span></button></div></div><div class="grid">${FF.map(field).join("")}</div></div>
  <div class="foot">${id&&lv("members")>=2&&fl("delMembers")?`<button type="button" class="del" id="dl">${ic("trash",18)}Delete</button>`:""}
  <button type="button" id="cx">Cancel</button><button class="pri">Save Member</button></div></form>`;
  $("#mf").elements.status.onchange=e=>{$("#sth").textContent=SD[e.target.value]||""};
  if(!isLeader()){const f=$("#mf").elements,hn=document.createElement("small");hn.className="hint";f.role.parentNode.appendChild(hn);
   f.role.onchange=()=>{const x=/^Group (\d) Lead$/.exec(f.role.value);hn.textContent="";if(x){f.group.value=x[1];hn.textContent=`Group set to ${x[1]}: a ${f.role.value} must belong to that group.`}};
   f.group.onchange=()=>{const x=/^Group (\d) Lead$/.exec(f.role.value);hn.textContent="";if(x&&f.group.value!==x[1]){f.role.value="";hn.textContent=`Role removed: only a member of Group ${x[1]} can be its lead.`}}}
  PH.forEach(k=>{const i=$("#mf").elements[k];
    const chk=()=>{i.value=i.value.replace(/\D/g,"").slice(0,11);i.setCustomValidity(i.value&&!/^09\d{9}$/.test(i.value)?"Enter 11 digits starting with 09, like 09171234567.":"")};
    i.addEventListener("input",chk);chk()});
  let pend={};
  const showP=()=>{const t=pend.thumb||(!pend.removed&&m.photoThumb)||"";
    $("#fpv").innerHTML=okImg(t)?`<img class="pf" src="${t}" alt="">`:(ini(m)||ic("user",30));
    $("#fpt").textContent=t?"Change Photo":"Add Photo";
    $("#fph").textContent=pend.thumb?"New photo chosen. Tap Save Member to keep it.":pend.removed?"Photo will be removed when you tap Save Member.":"";};
  showP();
  $("#fpb").onclick=async()=>{const r=await getPhoto(!!(pend.thumb||(m.photoThumb&&!pend.removed)));if(!r)return;
    pend=r==="remove"?(m.photoThumb?{removed:true}:{}):{thumb:r.thumb,full:r.full};showP()};
  $("#cx").onclick=()=>$("#dlg").close();
  if(id&&$("#dl"))$("#dl").onclick=async()=>{
    const sub=[m.role,m.group&&"Group "+m.group,m.status&&sl(m.status)].filter(Boolean).join(" · ")||"Member record";
    const ok=await ask({icon:"trash",danger:1,title:`Delete ${esc(full(m))}?`,ok:"Delete Member",
      body:`<div class="cfn"><span class="av">${ini(m)}${pimg(m)}</span><span><b>${esc(full(m))}</b><br><small>${esc(sub)}</small></span></div>
      <p>This permanently removes the member and all of their records, including awards. This cannot be undone.</p>
      <p class="cfh">If this member has left the ministry, consider changing their status instead, such as Transferred or Graduated.</p>`});
    if(!ok||!await reauth())return;
    busy("Deleting member…");
    /* The history log keeps only status, role, and group of a deleted member (no addresses or contacts). */
    try{const b=writeBatch(db);b.delete(doc(db,"members",id));b.delete(doc(db,"photos",id));logH(b,"Deleted","member",id,full(m),diff(m,{},["status","role","group"]));await withTimeout(b.commit(),20000);busyEnd();$("#dlg").close();toast("Member deleted.");if(view==="profile")go("members")}
    catch(x){busyEnd();console.error("Member delete failed:",x.code,x.message);showErr(errInfo(x,"delete this member"))}};
  $("#mf").onsubmit=async e=>{e.preventDefault();
    const d={};FF.forEach(([k])=>d[k]=e.target.elements[k].value.trim());
    d.photoThumb=pend.thumb?pend.thumb:pend.removed?"":(m.photoThumb||"");
    const lm=/^Group (\d) Lead$/.exec(d.role);let note="";
    if(lm&&id&&m.role===d.role&&m.group!==d.group){d.role="";note=`The ${m.role} role was removed because the member moved to ${d.group?"Group "+d.group:"no group"}.`}
    else if(lm&&d.group!==lm[1]){d.group=lm[1];note=`Group was set to ${lm[1]} because a ${d.role} must belong to Group ${lm[1]}.`}
    const prev=d.role?members.filter(o=>o.id!==id&&o.role===d.role):[];
    if(prev.length){const names=prev.map(full).join(" and "),many=prev.length>1;
      const ok=await ask({icon:"shield",title:"Reassign This Role?",ok:"Reassign Role",
        body:`<p><b>${esc(names)}</b> currently ${many?"hold":"holds"} the role of <b>${esc(d.role)}</b>.</p><p>If you continue, ${many?"they":"this member"} will become ${many?"regular members":"a regular member"} with no role.</p>`});
      if(!ok)return}
    busy(id?"Saving changes…":"Adding member…");
    try{const b=writeBatch(db);
      prev.forEach(o=>{b.update(doc(db,"members",o.id),{role:""});logH(b,"Role removed","member",o.id,full(o),[{f:"Role",from:o.role,to:""}])});
      const ref=id?doc(db,"members",id):doc(collection(db,"members")),ch=id?diff(m,d,FF.map(f=>f[0])):[];
      /* merge keeps any extra fields on the record that this form does not list */
      b.set(ref,d,{merge:true});
      if(!id||ch.length)logH(b,id?"Edited":"Added","member",ref.id,[d.firstName,d.lastName].join(" "),ch);
      if(pend.thumb){b.set(doc(db,"photos",ref.id),{full:pend.full,at:serverTimestamp()});logH(b,m.photoThumb?"Photo changed":"Photo added","",ref.id,[d.firstName,d.lastName].join(" "),[]);photoCache.delete(ref.id)}
      else if(pend.removed){b.delete(doc(db,"photos",ref.id));logH(b,"Photo removed","",ref.id,[d.firstName,d.lastName].join(" "),[]);photoCache.delete(ref.id)}
      await withTimeout(b.commit(),20000);busyEnd();$("#dlg").close();toast(note||(id?"Changes saved.":"Member added."))}
    catch(x){busyEnd();console.error("Member save failed:",x.code,x.message);showErr(errInfo(x,"save this member"))}};
  $("#dlg").showModal();
}

/* ---------- History ---------- */
function shellH(){
  $("#v").innerHTML=`<div class="ph2"><div class="ptl"><span class="eb">Audit Trail</span><h2>History</h2><p>Every change, with the email of the admin who made it.</p></div></div>
  <div class="tools"><div class="srch">${ic("search",18)}<input id="hq" type="search" placeholder="Search name, email, or action"></div></div><div class="box" id="hl"></div><div id="hpg"></div>`;
  $("#hq").oninput=()=>{pg.h=1;drawHist()};
  $("#hpg").onclick=pgClick("h",drawHist);
}
function drawHist(){
  if(!$("#hl"))return;
  const q=($("#hq").value||"").toLowerCase();
  const l=hist.filter(h=>!q||`${h.name} ${h.by} ${h.action} ${h.kind}`.toLowerCase().includes(q));
  $("#hpg").innerHTML=pager("h",l.length);
  $("#hl").innerHTML=l.length?slice("h",l).map(hrow).join(""):'<p class="none">No history yet.</p>';
}

/* ---------- Activities ---------- */
function shellA(){
  $("#v").innerHTML=`<div class="ph2"><div class="ptl"><span class="eb">Ministry Activities</span><h2>Activities</h2><p>Schedule activities and record whether they were done.</p><span class="chip" id="acnt" style="margin-top:.45rem"></span></div>
  <div class="acts"><button id="exA" class="ib" aria-label="Export">${ic("expo",18)}<span>Export</span></button><button id="addA" class="pri addb" aria-label="Add Activity">${ic("plus",18)}<span>Add Activity</span></button></div></div>
  <div class="tools"><div class="srch">${ic("search",18)}<input id="aq" type="search" placeholder="Search activities"></div></div>
  <div class="chs" id="afc" style="margin-bottom:.7rem"></div><div id="alist"></div><div id="pga"></div>`;
  $("#aq").oninput=e=>{sa.q=e.target.value;pg.a=1;drawActs()};
  $("#afc").onclick=e=>{const b=e.target.closest("[data-f]");if(b){sa.f=b.dataset.f;pg.a=1;drawActs()}};
  if(lv("acts")>=2)$("#addA").onclick=()=>openActForm(null);else $("#addA").remove();
  $("#pga").onclick=pgClick("a",drawActs);
  $("#exA").onclick=openActExport;
  $("#alist").onclick=e=>{const c=e.target.closest("[data-aid]");if(c)openAct(c.dataset.aid)};
}

function drawActs(){
  if(!$("#alist"))return;
  if(actErr){$("#afc").innerHTML="";$("#acnt").textContent="";
    $("#alist").innerHTML='<p class="none">Could not load activities. In Firebase, allow signed-in users to read and write the “activities” collection in the Firestore rules.</p>';return}
  const q=sa.q.trim().toLowerCase();
  const cnt={all:acts.length,up:acts.filter(a=>a.status==="Scheduled"&&!late(a)).length,late:acts.filter(late).length,Done:acts.filter(a=>a.status==="Done").length,"Not Done":acts.filter(a=>a.status==="Not Done").length};
  const FL=[["all","All"],["up","Upcoming"],["late","Needs Update"],["Done","Done"],["Not Done","Not Done"]];
  $("#afc").innerHTML=FL.map(([k,l])=>`<button class="ch${sa.f===k?" on":""}" data-f="${k}">${l} (${cnt[k]})</button>`).join("");
  const a=acts.filter(m=>(!q||`${m.title} ${m.venue||""} ${m.type||""}`.toLowerCase().includes(q))&&
    (sa.f==="all"||(sa.f==="up"?m.status==="Scheduled"&&!late(m):sa.f==="late"?late(m):m.status===sa.f)));
  const list=[...a.filter(m=>m.status==="Scheduled").sort(ASC),...a.filter(m=>m.status!=="Scheduled").sort((x,y)=>ASC(y,x))];
  $("#acnt").textContent=list.length===acts.length?`${list.length} activit${list.length===1?"y":"ies"}`:`${list.length} of ${acts.length} activities`;
  $("#pga").innerHTML=pager("a",list.length);
    $("#alist").innerHTML=list.length?slice("a",list).map(m=>`<button class="card" data-aid="${m.id}">${dblk(m.date)}<span class="am"><b>${esc(m.title)}</b><small>${asub(m)}</small>${apill(m)}${m.status==="Not Done"&&m.reason?`<small>Reason: ${esc(m.reason)}</small>`:""}${(m.sheets||[]).length?`<small class="shn">${ic("img",12)} ${m.sheets.length} attendance photo${m.sheets.length>1?"s":""}</small>`:""}</span></button>`).join(""):
     `<p class="none">${acts.length?"No activities match your search or filter.":"No activities yet. Select Add Activity to schedule one."}</p>`;
}

/* ---------- Attendance sheet photos (up to 3 per activity) ---------- */
/* A small copy is kept on the activity record (for the thumbnails). The larger copy lives in "activityPhotos" and loads when you open it. */
const sheetCache=new Map();
function pickSheets(camera,max){return new Promise(r=>{
  const i=document.createElement("input");
  i.type="file";i.accept="image/*";
  if(!camera&&max>1)i.multiple=true;
  i.style.cssText="position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none";
  if(camera)i.setAttribute("capture","environment");
  let done=false;
  const fin=f=>{if(done)return;done=true;removeEventListener("focus",onFocus);setTimeout(()=>i.remove(),0);r(f)};
  /* Older browsers have no "cancel" event. When the window regains focus with no file chosen, treat it as cancelled. */
  const onFocus=()=>setTimeout(()=>{if(!done&&!(i.files&&i.files.length))fin([])},2000);
  i.addEventListener("change",()=>fin([...i.files]));
  i.addEventListener("cancel",()=>fin([]));
  addEventListener("focus",onFocus);
  document.body.appendChild(i);
  i.click();
})}
/* Redraws the picture smaller as a JPEG, lowering quality (then size) until it fits under "cap" characters. Redrawing also removes hidden camera data such as location. */
function shrink(img,edge,q,cap){
  const w=img.naturalWidth,h=img.naturalHeight;let k=Math.min(1,edge/Math.max(w,h));
  for(let t=0;t<6;t++){
    const c=document.createElement("canvas");c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));
    const x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.imageSmoothingQuality="high";x.drawImage(img,0,0,c.width,c.height);
    let qq=q,u=c.toDataURL("image/jpeg",qq);
    while(u.length>cap&&qq>.45){qq-=.1;u=c.toDataURL("image/jpeg",qq)}
    if(u.length<=cap)return u;
    k*=.8;
  }
  return"";
}
async function sheetFull(sid){
  if(sheetCache.has(sid))return sheetCache.get(sid);
  try{const s=await withTimeout(getDoc(doc(db,"activityPhotos",sid)),15000);const u=s.exists()?(s.data().full||""):"";
    if(okImg(u)){sheetCache.set(sid,u);return u}return""}
  catch(e){console.warn("Attendance photo could not be loaded:",e&&e.code,e&&e.message);return""}
}
async function addSheets(id,camera){
  const a=acts.find(x=>x.id===id);if(!a)return;
  const room=MAX_SHEETS-(a.sheets||[]).length;
  if(room<1){toast(`The maximum is ${MAX_SHEETS} attendance photos.`);return}
  let files=await pickSheets(camera,room);
  if(!files.length)return;
  if(files.length>room){toast(`Only ${room===1?"the first photo was":"the first "+room+" photos were"} added. The maximum is ${MAX_SHEETS}.`);files=files.slice(0,room)}
  busy("Preparing photo…");
  const add=[];
  for(const f of files){
    try{const img=await loadImg(f),full=shrink(img,1600,.8,7e5),thumb=shrink(img,200,.65,25e3);
      if(!full||!thumb)throw new Error("decode");
      add.push({id:doc(collection(db,"activityPhotos")).id,full,thumb})}
    catch(e){busyEnd();await showErr(imgReadErr(e&&e.message));busy("Preparing photo…")}
  }
  if(!add.length){busyEnd();return}
  busy(`Saving ${add.length===1?"photo":add.length+" photos"}…`);
  try{const b=writeBatch(db),at=Date.now();
    b.update(doc(db,"activities",id),{sheets:arrayUnion(...add.map(s=>({id:s.id,thumb:s.thumb,at})))});
    add.forEach(s=>b.set(doc(db,"activityPhotos",s.id),{aid:id,full:s.full,at:serverTimestamp()}));
    logH(b,add.length===1?"Attendance photo added":add.length+" attendance photos added","",id,a.title,[]);
    await withTimeout(b.commit(),30000);
    add.forEach(s=>sheetCache.set(s.id,s.full));
    busyEnd();toast(add.length===1?"Photo saved.":add.length+" photos saved.");openAct(id)}
  catch(x){busyEnd();console.error("Attendance photo save failed:",x.code,x.message);showErr(errInfo(x,"save the attendance photo"))}
}
async function delSheet(id,sid){
  const a=acts.find(x=>x.id===id),s=a&&(a.sheets||[]).find(x=>x.id===sid);if(!s)return;
  const ok=await ask({icon:"trash",danger:1,title:"Remove This Photo?",ok:"Remove Photo",
    body:`<p>This permanently removes the attendance photo from <b>${esc(a.title)}</b>. This cannot be undone.</p>`});
  if(!ok)return;
  busy("Removing photo…");
  try{const b=writeBatch(db);
    b.update(doc(db,"activities",id),{sheets:arrayRemove(s)});
    b.delete(doc(db,"activityPhotos",sid));
    logH(b,"Attendance photo removed","",id,a.title,[]);
    await withTimeout(b.commit(),20000);
    sheetCache.delete(sid);busyEnd();toast("Photo removed.");openAct(id)}
  catch(x){busyEnd();console.error("Attendance photo remove failed:",x.code,x.message);showErr(errInfo(x,"remove the attendance photo"))}
}
/* Full-size viewer: opens the large copy, tap the photo to zoom, with Previous / Next and a Download link. */
function viewSheet(id,start){
  const a=acts.find(x=>x.id===id);if(!a||!(a.sheets||[]).length)return;
  const list=a.sheets;let n=Math.min(Math.max(start,0),list.length-1);
  const d=document.createElement("dialog");d.className="vwr";d.setAttribute("aria-label","Attendance photo");
  document.body.appendChild(d);
  d.addEventListener("close",()=>d.remove());
  d.addEventListener("click",e=>{if(e.target===d)d.close()});
  const show=async()=>{
    const s=list[n];
    d.innerHTML=`<div class="vwh"><b>${esc(a.title)}</b><small>Attendance photo ${n+1} of ${list.length}${a.date?" · "+esc(fmtS(a.date)):""}</small></div>
    <div class="vwb" id="vwb"><img id="vwi" src="${s.thumb}" alt="Attendance sheet photo ${n+1}"></div>
    <div class="vwf"><small id="vwm">Loading full-size photo…</small>
    <a class="btn" id="vwd" hidden download="attendance-${esc(key(a.title).slice(0,30)||"activity")}-${esc(a.date||"")}-${n+1}.jpg">${ic("down",16)}Download</a>
    ${list.length>1?`<button type="button" id="vwp" aria-label="Previous photo">${ic("back",16)}</button><button type="button" id="vwn" aria-label="Next photo">${ic("next",16)}</button>`:""}
    <button type="button" class="pri" id="vwc">Close</button></div>
    <button type="button" class="x" id="vwx" aria-label="Close">${ic("x",18)}</button>`;
    $("#vwc").onclick=$("#vwx").onclick=()=>d.close();
    if($("#vwp")){$("#vwp").onclick=()=>{n=(n-1+list.length)%list.length;show()};$("#vwn").onclick=()=>{n=(n+1)%list.length;show()}}
    $("#vwi").onclick=()=>{const z=$("#vwb").classList.toggle("zm");$("#vwm").textContent=z?"Scroll to move around. Tap the photo again to zoom out.":"Tap the photo to zoom in."};
    const u=await sheetFull(s.id);
    if(!d.isConnected||list[n]!==s)return;
    if(u){$("#vwi").src=u;$("#vwd").href=u;$("#vwd").hidden=false;$("#vwm").textContent="Tap the photo to zoom in."}
    else $("#vwm").textContent="Could not load the full-size photo. Showing the small copy.";
  };
  d.showModal();show();
}

function openAct(id){
  const a=acts.find(x=>x.id===id);if(!a)return;
  const f=(l,x,i)=>`<div class="f"><small>${i?`<span class="ri">${ic(i,14)}</span>`:""}${l}</small>${x?esc(x):'<span class="na">Not Provided</span>'}</div>`;
  const k=a.date?dd(a.date):0;
  const res=a.status==="Done"?f("Remarks / Outcome",a.remarks,"note")+(a.attendees?f("Attendees",a.attendees,"users"):""):a.status==="Not Done"?f("Reason Not Done",a.reason,"alert"):"";
  const fin=a.status!=="Scheduled";
  const AE=lv("acts")>=2,sh=a.sheets||[],room=AE?MAX_SHEETS-sh.length:0;
  const shHtml=`<div class="sh2" style="margin-top:.9rem">Attendance Sheet Photos (${sh.length}/${MAX_SHEETS})</div>
  ${sh.length?`<div class="shg" id="shgrid">${sh.map((s,i)=>`<div class="sht"><button type="button" class="shv" data-sv="${i}" aria-label="View attendance photo ${i+1}"><img src="${s.thumb}" alt="Attendance sheet photo ${i+1}"></button>${AE?`<button type="button" class="shx" data-sx="${esc(s.id)}" aria-label="Remove attendance photo ${i+1}">${ic("x",14)}</button>`:""}</div>`).join("")}</div>`:`<p class="none">No attendance sheet photo uploaded yet.</p>`}
  ${room>0?`<div class="shb"><button type="button" id="shcam">${ic("cam",16)}Take Photo</button><button type="button" id="shpick">${ic("img",16)}Choose Photo${room>1?"s":""}</button></div><p class="cps">You can add ${room} more photo${room>1?"s":""}. Photos are resized automatically.</p>`:AE?`<p class="cps">The maximum of ${MAX_SHEETS} photos is reached. Remove one to add another.</p>`:""}`;
  $("#dlg").innerHTML=`<div class="fm"><div class="dh"><h2>${esc(a.title)}</h2><small class="hint">${esc(a.type||"Activity")}</small></div>
  <div class="bd"><div style="margin-bottom:.4rem">${apill(a)}${a.status==="Scheduled"&&a.date?`<span class="st" style="margin-left:.5rem">${late(a)?"Past due: "+whenA(k):whenA(k)}</span>`:""}</div>
  ${f("Date",fmtL(a.date),"cal")}${f("Time",fmtT(a.time),"clock")}${f("Venue",a.venue,"pin")}${f("Description / Notes",a.description,"note")}${res}${shHtml}</div>
  <div class="foot">${AE?`<button type="button" class="lft" id="ae">${ic("edit",18)}Edit</button>`:""}<button type="button" id="ac">Close</button>${!AE?"":fin?`<button type="button" id="ar">Reopen</button>`:`<button type="button" id="an">Mark Not Done</button><button type="button" class="pri" id="ad">Mark Done</button>`}</div></div>`;
  $("#ac").onclick=()=>$("#dlg").close();
  if($("#ae"))$("#ae").onclick=()=>openActForm(id);
  if($("#shcam")){$("#shcam").onclick=()=>addSheets(id,true);$("#shpick").onclick=()=>addSheets(id,false)}
  if($("#shgrid"))$("#shgrid").onclick=e=>{
    const x=e.target.closest("[data-sx]");if(x&&AE){delSheet(id,x.dataset.sx);return}
    const v=e.target.closest("[data-sv]");if(v)viewSheet(id,+v.dataset.sv)};
  if(!AE){}
  else if(fin)$("#ar").onclick=async()=>{
    const ok=await ask({icon:"alert",title:"Reopen This Activity?",ok:"Reopen",body:`<p><b>${esc(a.title)}</b> will go back to Scheduled and its ${a.status==="Done"?"remarks":"reason"} will be cleared.</p>`});
    if(ok)saveAct(id,{status:"Scheduled",reason:"",remarks:"",attendees:""},"Activity reopened.")};
  else{$("#ad").onclick=()=>openMark(id,"Done");$("#an").onclick=()=>openMark(id,"Not Done")}
  if(!$("#dlg").open)$("#dlg").showModal();
}

function openMark(id,to){
  const a=acts.find(x=>x.id===id);if(!a)return;
  const done=to==="Done";
  $("#dlg").innerHTML=`<form id="mk"><div class="dh"><h2>${done?"Mark as Done":"Mark as Not Done"}</h2><small class="hint">${esc(a.title)}${a.date?" · "+esc(fmtS(a.date)):""}</small></div>
  <div class="bd"><div class="grid">${done
    ?`<label class="w">Remarks / Outcome (optional)<textarea name="remarks">${esc(a.remarks)}</textarea></label><label>Number of Attendees (optional)<input name="attendees" type="number" min="0" inputmode="numeric" value="${esc(a.attendees)}"></label>`
    :`<label class="w">Reason Why It Was Not Done<textarea name="reason" required placeholder="For example, cancelled due to bad weather">${esc(a.reason)}</textarea></label>`}</div></div>
  <div class="foot"><button type="button" id="cx">Back</button><button class="${done?"pri":"dg"}">${done?"Save as Done":"Save as Not Done"}</button></div></form>`;
  $("#cx").onclick=()=>openAct(id);
  $("#mk").onsubmit=e=>{e.preventDefault();const el=e.target.elements;
    if(!done&&!el.reason.value.trim()){toast("Please enter the reason.");el.reason.focus();return}
    saveAct(id,{status:to,reason:done?"":el.reason.value.trim(),remarks:done?el.remarks.value.trim():"",attendees:done?el.attendees.value.trim():""},done?"Marked as done.":"Marked as not done.")};
  if(!$("#dlg").open)$("#dlg").showModal();
}

async function saveAct(id,d,msg){
  busy("Saving…");
  try{const b=writeBatch(db);b.update(doc(db,"activities",id),d);const o=acts.find(x=>x.id===id)||{};logH(b,"Updated","activity",id,o.title,diff(o,d,Object.keys(d)));await withTimeout(b.commit(),20000);busyEnd();$("#dlg").close();toast(msg)}
  catch(x){busyEnd();console.error("Activity save failed:",x.code,x.message);showErr(errInfo(x,"save this activity"))}
}

function openActForm(id){
  const a=acts.find(x=>x.id===id)||{status:"Scheduled"};
  $("#dlg").innerHTML=`<form id="af"><div class="dh"><h2>${id?"Edit Activity":"New Activity"}</h2></div>
  <div class="bd"><div class="grid">
  <label class="w">Activity Title<input name="title" required value="${esc(a.title)}" placeholder="For example, Altar Servers' Recollection"></label>
  <label>Type<select name="type"><option value="">Not Set</option>${ATYPES.map(x=>`<option value="${esc(x)}"${a.type===x?" selected":""}>${esc(x)}</option>`).join("")}</select></label>
  <label>Status<select name="status">${ASTAT.map(x=>`<option value="${x}"${a.status===x?" selected":""}>${x}</option>`).join("")}</select></label>
  <label>Date<input name="date" type="date" required value="${esc(a.date)}"></label>
  <label>Time<input name="time" type="time" value="${esc(a.time)}"></label>
  <label class="w">Venue<input name="venue" value="${esc(a.venue)}"></label>
  <label class="w">Description / Notes<textarea name="description">${esc(a.description)}</textarea></label>
  <label class="w" id="lrs">Reason Why It Was Not Done<textarea name="reason">${esc(a.reason)}</textarea></label>
  <label class="w" id="lrm">Remarks / Outcome<textarea name="remarks">${esc(a.remarks)}</textarea></label>
  <label id="lat">Number of Attendees<input name="attendees" type="number" min="0" inputmode="numeric" value="${esc(a.attendees)}"></label>
  </div></div>
  <div class="foot">${id?`<button type="button" class="del" id="dl">${ic("trash",18)}Delete</button>`:""}<button type="button" id="cx">Cancel</button><button class="pri">Save Activity</button></div></form>`;
  const f=$("#af"),el=f.elements;
  const sync=()=>{const s=el.status.value;$("#lrs").hidden=s!=="Not Done";$("#lrm").hidden=s!=="Done";$("#lat").hidden=s!=="Done"};
  el.status.onchange=sync;sync();
  $("#cx").onclick=()=>id?openAct(id):$("#dlg").close();
  if(id)$("#dl").onclick=async()=>{
    const ok=await ask({icon:"trash",danger:1,title:`Delete This Activity?`,ok:"Delete Activity",
      body:`<div class="cfn"><span class="av">${ic("cal",20)}</span><span><b>${esc(a.title)}</b><br><small>${esc([fmtS(a.date),a.status].filter(Boolean).join(" · "))}</small></span></div><p>This permanently removes the activity and its record. This cannot be undone.</p>`});
    if(!ok||!await reauth())return;
    busy("Deleting activity…");
    try{const b=writeBatch(db);b.delete(doc(db,"activities",id));(a.sheets||[]).forEach(s=>b.delete(doc(db,"activityPhotos",s.id)));logH(b,"Deleted","activity",id,a.title,diff(a,{},["title","type","status","date","time","venue","description"]));await withTimeout(b.commit(),20000);busyEnd();$("#dlg").close();toast("Activity deleted.")}
    catch(x){busyEnd();console.error("Activity delete failed:",x.code,x.message);showErr(errInfo(x,"delete this activity"))}};
  f.onsubmit=async e=>{e.preventDefault();
    const s=el.status.value;
    const d={title:el.title.value.trim(),type:el.type.value,status:s,date:el.date.value,time:el.time.value,venue:el.venue.value.trim(),description:el.description.value.trim(),
      reason:s==="Not Done"?el.reason.value.trim():"",remarks:s==="Done"?el.remarks.value.trim():"",attendees:s==="Done"?el.attendees.value.trim():""};
    if(!d.title)return;
    if(s==="Not Done"&&!d.reason){toast("Please enter the reason it was not done.");el.reason.focus();return}
    busy(id?"Saving changes…":"Adding activity…");
    try{const b=writeBatch(db);
      const ref=id?doc(db,"activities",id):doc(collection(db,"activities")),ch=id?diff(a,d,Object.keys(d)):[];
      b.set(ref,d,{merge:true});
      if(!id||ch.length)logH(b,id?"Edited":"Added","activity",ref.id,d.title,ch);
      await withTimeout(b.commit(),20000);busyEnd();$("#dlg").close();toast(id?"Changes saved.":"Activity added.")}
    catch(x){busyEnd();console.error("Activity save failed:",x.code,x.message);showErr(errInfo(x,"save this activity"))}};
  if(!$("#dlg").open)$("#dlg").showModal();
}

/* Pop-up reminder: shown once after sign-in when an activity is near or still needs a Done / Not Done update. */
function notify(){
  if(notified||actErr)return;notified=true;
  const o=acts.filter(a=>a.status==="Scheduled"&&a.date);
  const soon=o.filter(a=>{const k=dd(a.date);return k>=0&&k<=NOTIFY_DAYS}).sort(ASC),old=o.filter(late).sort(ASC);
  if(!soon.length&&!old.length)return;
  const row=a=>{const k=dd(a.date);return `<button class="li" data-aid="${a.id}">${dblk(a.date)}<span class="lt"><b>${esc(a.title)}</b><small>${asub(a)}</small></span><span class="pill ${k<0?"r":k===0?"y":"n"}">${k<0?"Needs Update":whenA(k)}</span></button>`};
  const d=$("#nt");
  d.innerHTML=`<div class="cfb"><span class="cfi y">${ic("bell",26)}</span><h2>Activity Reminder</h2>
  <div class="cft"><p>${soon.length?`Happening within the next ${NOTIFY_DAYS} days.`:"These past activities still need a Done or Not Done update."}</p></div>
  <div class="nl bl">${soon.map(row).join("")}${soon.length&&old.length?'<div class="sh2">Needs update</div>':""}${soon.length&&old.length||!soon.length?old.map(row).join(""):""}</div>
  <div class="cfa"><button type="button" id="nx">Dismiss</button><button type="button" class="pri" id="ng">View Activities</button></div></div>`;
  $("#nx").onclick=()=>d.close();
  $("#ng").onclick=()=>{d.close();go("acts")};
  d.querySelector(".nl").onclick=e=>{const b=e.target.closest("[data-aid]");if(b){d.close();openAct(b.dataset.aid)}};
  if(!d.open)d.showModal();
}

/* Activities export: Activity Review PDF (for pre-planning) and CSV */
function openActExport(){
  const cy=String(new Date().getFullYear());
  const yrs=[...new Set([cy,...acts.map(a=>(a.date||"").slice(0,4)).filter(Boolean)])].sort().reverse();
  $("#dlg").innerHTML=`<form id="xa"><div class="dh"><h2>Export Activities</h2><small class="hint">The Activity Review PDF is made for pre-planning meetings. The CSV opens in Excel or Google Sheets.</small></div>
  <div class="bd"><div class="grid">
  <label class="w">What do you want to export?<select name="type"><option value="pdf">Activity Review (PDF)</option><option value="csv">All Activity Details (CSV)</option></select></label>
  <label>Year<select name="yr">${yrs.map(y=>`<option value="${y}"${y===cy?" selected":""}>${y}</option>`).join("")}<option value="all">All Years</option></select></label>
  <label>Status<select name="s"><option value="">All Statuses</option>${ASTAT.map(x=>`<option value="${x}">${x}</option>`).join("")}</select></label>
  <label class="w a">Prepared by<input name="by" placeholder="Your name and position (optional)"></label></div></div>
  <div class="foot"><button type="button" id="cx">Cancel</button><button class="pri">${ic("expo",18)}Export</button></div></form>`;
  const f=$("#xa"),e=f.elements;
  e.type.onchange=()=>f.querySelectorAll(".a").forEach(x=>x.hidden=e.type.value!=="pdf");
  $("#cx").onclick=()=>$("#dlg").close();
  f.onsubmit=ev=>{ev.preventDefault();
    const l=acts.filter(a=>(e.yr.value==="all"||(a.date||"").slice(0,4)===e.yr.value)&&(!e.s.value||a.status===e.s.value)).sort(ASC);
    if(!l.length){toast("No activities match these filters.");return}
    $("#dlg").close();
    e.type.value==="csv"?exportActCsv(l,e.yr.value):printActReview(l,e.yr.value,e.by.value.trim())};
  $("#dlg").showModal();
}

function exportActCsv(l,yr){
  const q=v=>{v=String(v??"");if(/^[=+\-@\t\r]/.test(v))v="'"+v;return `"${v.replace(/"/g,'""')}"`};
  const H=["Date","Time","Activity","Type","Venue","Description / Notes","Status","Reason Not Done","Remarks / Outcome","Attendees"];
  const rows=[H.map(q).join(",")].concat(l.map(a=>[a.date,fmtT(a.time),a.title,a.type,a.venue,a.description,late(a)?"Scheduled (Needs Update)":a.status,a.reason,a.remarks,a.attendees].map(q).join(",")));
  const k=document.createElement("a");
  k.href=URL.createObjectURL(new Blob(["﻿"+rows.join("\r\n")],{type:"text/csv"}));
  k.download="activities-"+(yr==="all"?"all-years":yr)+".csv";k.click();
}

function printActReview(l,yr,by){
  const lab=yr==="all"?"All Years":yr;
  const n=s=>l.filter(a=>a.status===s).length,nD=n("Done"),nN=n("Not Done"),nS=n("Scheduled"),nL=l.filter(late).length;
  const rate=nD+nN?Math.round(nD/(nD+nN)*100):0;
  const att=l.filter(a=>a.status==="Done"&&+a.attendees>0),attT=att.reduce((s,a)=>s+ +a.attendees,0);
  const tbl=(head,rows,nums=[])=>`<table class="pdt rt"><thead><tr>${head.map((h,i)=>`<th${nums.includes(i)?' class="num"':""}>${h}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>`;
  const tr=(cells,nums=[],cls="")=>`<tr${cls?` class="${cls}"`:""}>${cells.map((v,i)=>`<td${nums.includes(i)?' class="num"':""}>${v}</td>`).join("")}</tr>`;
  const cnt=(g,s)=>g.filter(a=>a.status===s).length;
  const grp=(keys,pick)=>keys.map(k=>{const g=l.filter(a=>pick(a)===k);return{k,g}});
  const N4=[1,2,3,4];
  const total=tr(["Total",l.length,nD,nN,nS],N4,"tot");
  const types=[...new Set(l.map(a=>a.type||"Not Set"))].sort();
  const tRows=grp(types,a=>a.type||"Not Set").map(({k,g})=>tr([esc(k),g.length,cnt(g,"Done"),cnt(g,"Not Done"),cnt(g,"Scheduled")],N4)).join("")+total;
  const months=[...new Set(l.filter(a=>a.date).map(a=>a.date.slice(0,7)))].sort();
  const mRows=grp(months,a=>(a.date||"").slice(0,7)).map(({k,g})=>tr([new Date(k+"-01T00:00:00").toLocaleDateString("en",{month:"long",year:"numeric"}),g.length,cnt(g,"Done"),cnt(g,"Not Done"),cnt(g,"Scheduled")],N4)).join("")+total;
  const res=a=>a.status==="Done"?a.remarks:a.status==="Not Done"?(a.reason?"Reason: "+a.reason:""):"";
  const lRows=l.map(a=>tr([fmtS(a.date)+(a.time?`<br><small>${esc(fmtT(a.time))}</small>`:""),esc(a.title)+(a.type?`<br><small>${esc(a.type)}</small>`:""),esc(a.venue),late(a)?"Awaiting update":esc(a.status),esc(res(a)),a.status==="Done"&&a.attendees?esc(a.attendees):""],[5])).join("");
  const nds=l.filter(a=>a.status==="Not Done"),lts=l.filter(late);
  const html=`<div class="rp">${phead("Ministry Activities Review")}
  <p class="pm">Period: <b>${esc(lab)}</b> · Generated ${fmtL(today)}</p>
  <p>For pre-planning review. <b>${l.length}</b> activit${l.length===1?"y":"ies"} on record: <b>${nD}</b> done, <b>${nN}</b> not done, and <b>${nS}</b> still scheduled${nL?` (${nL} past the date and awaiting an update)`:""}.${nD+nN?` Of the activities already finished, <b>${rate}%</b> were carried out.`:""}${attT?` Total recorded attendance for done activities: <b>${attT}</b> across ${att.length} activit${att.length===1?"y":"ies"} (average ${Math.round(attT/att.length)}).`:""}</p>
  <div class="kp"><div><b>${l.length}</b><span>Total</span></div><div><b>${nD}</b><span>Done</span></div><div><b>${nN}</b><span>Not Done</span></div><div><b>${nS}</b><span>Scheduled</span></div></div>
  <h3>By Type</h3>${tbl(["Type","Total","Done","Not Done","Scheduled"],tRows,N4)}
  <h3>By Month</h3>${tbl(["Month","Total","Done","Not Done","Scheduled"],mRows,N4)}
  <h3>Full Activity List</h3>${tbl(["Date","Activity","Venue","Status","Remarks / Reason","Attendees"],lRows,[5])}
  <h3>Items for Planning Review</h3>
  ${nds.length?`<p>Activities that were not carried out:</p><ul>${nds.map(a=>`<li><b>${esc(a.title)}</b> (${esc(fmtS(a.date))}): ${esc(a.reason||"No reason recorded")}</li>`).join("")}</ul>`:"<p>No activities were marked as not done.</p>"}
  ${lts.length?`<p>Past activities with no Done or Not Done record yet:</p><ul>${lts.map(a=>`<li><b>${esc(a.title)}</b> (${esc(fmtS(a.date))})</li>`).join("")}</ul>`:""}
  <h3>Notes for Pre-Planning</h3><div style="border:1px solid #888;height:38mm;border-radius:4px"></div>
  <div class="sgn"><div>Prepared by:<br><b>${esc(by)||"&nbsp;"}</b></div><div>Reviewed by:<br><b>&nbsp;</b></div></div>
  <p class="rnote">Confidential. This review contains no contact details of members or families.</p></div>`;
  printDoc(html,0);
}

/* ---------- Import members from a CSV file (rarely needed) ---------- */
const DATEF=["start","end","birthday","dominic","berchmans"];
const HMAP=(()=>{
  const m={};
  F.forEach(([k,l])=>{m[key(l)]=k;m[key(k)]=k});
  const add=(k,...a)=>a.forEach(x=>m[x]=k);
  add("lastName","surname","familyname","apelyido");add("firstName","givenname");add("middleName","middleinitial","mi");
  add("role","position");add("start","startdate","datestarted");add("end","enddate");
  add("birthday","birthdate","dob","dateofbirth","bday");add("gender","sex");
  add("confirmation","confirmationstatus","confirmed");
  add("contact","mobile","mobilenumber","phone","phonenumber","cellphone","cellphonenumber");add("address","homeaddress");
  add("guardian","parent","parentname","guardianname","parentguardian");
  add("guardianContact","parentcontact","guardiannumber","parentnumber","parentguardiancontactnumber");
  add("schoolLevel","gradelevel","level");add("schoolName","school");
  add("dominic","dominicsavio");add("berchmans","johnberchmans");
  return m;
})();

function parseCsv(t){
  t=t.replace(/^﻿/,"");
  const first=t.split(/\r?\n/,1)[0]||"",cnt=c=>first.split(c).length-1;
  const sep=cnt("\t")>cnt(",")&&cnt("\t")>=cnt(";")?"\t":cnt(";")>cnt(",")?";":",";
  const rows=[];let row=[],f="",q=false;
  for(let i=0;i<t.length;i++){const c=t[i];
    if(q){if(c==='"'){if(t[i+1]==='"'){f+='"';i++}else q=false}else f+=c}
    else if(c==='"')q=true;
    else if(c===sep){row.push(f);f=""}
    else if(c==="\n"||c==="\r"){if(c==="\r"&&t[i+1]==="\n")i++;row.push(f);f="";rows.push(row);row=[]}
    else f+=c;
  }
  if(f!==""||row.length){row.push(f);rows.push(row)}
  return rows;
}
function pdate(v){
  let x="";
  if(v instanceof Date)x=isNaN(v)?"":iso(new Date(v.getTime()+12*36e5));
  else if(typeof v==="number")x=v>1&&v<80000?new Date(Math.round((v-25569)*864e5)).toISOString().slice(0,10):"";
  else x=dt(String(v).trim());
  const y=+x.slice(0,4),t=new Date(x+"T00:00:00");
  return y>=1900&&y<=2100&&!isNaN(t)&&iso(t)===x?x:"";
}
/* Accepts 09XXXXXXXXX, +63 9XX XXX XXXX, or 9XXXXXXXXX (Excel often drops the leading 0). Returns 09XXXXXXXXX or "". */
function fixPh(v){
  let x=String(v).replace(/[\s\-().]/g,"");
  if(/^\+?63\d{10}$/.test(x))x="0"+x.replace(/^\+?63/,"");
  if(/^9\d{9}$/.test(x))x="0"+x;
  return /^09\d{9}$/.test(x)?x:"";
}
async function readTable(file){
  if(file.size>5*1024*1024)throw new Error("This file is larger than 5 MB.");
  if(/\.(csv|txt)$/i.test(file.name))return parseCsv(await file.text());
  throw new Error("Please choose a .csv file. In Excel, use Save As and pick CSV.");
}

function buildImport(table){
  const rows=table.map((r,i)=>({r,n:i+1})).filter(x=>x.r.some(c=>String(c??"").trim()!==""));
  if(!rows.length)throw new Error("This file is empty.");
  const head=rows[0].r.map(h=>HMAP[key(h)]||null);
  if(!head.includes("lastName")||!head.includes("firstName"))throw new Error("Could not find the “Last Name” and “First Name” columns in the first row. Check your headings, or download the template.");
  if(rows.length>2001)throw new Error("This file has more than 2,000 rows. Please split it into smaller files.");
  const label=k=>F.find(f=>f[0]===k)[1];
  const exist=new Set(members.map(m=>key(m.lastName)+"|"+key(m.firstName)+"|"+m.birthday));
  const holders=new Map(members.filter(m=>m.role).map(m=>[m.role,full(m)]));
  const seen=new Set(),out={ready:[],skipped:[],bad:[],notes:[]};
  rows.slice(1).forEach(({r,n})=>{
    const raw={};head.forEach((k,i)=>{if(k&&raw[k]===undefined)raw[k]=r[i]});
    const s=k=>{const v=raw[k];return v==null||v instanceof Date?"":String(v).trim()};
    const errs=[],d={};F.forEach(([k])=>d[k]="");
    ["lastName","firstName","middleName","guardian","schoolName","address"].forEach(k=>d[k]=tc(s(k)));
    d.messenger=s("messenger");
    d.schoolLevel=canon(s("schoolLevel"),SCHOOL);
    DATEF.forEach(k=>{const v=raw[k];if(v==null||v==="")return;const x=pdate(v);x?d[k]=x:errs.push(`${label(k)} is not a valid date (use YYYY-MM-DD).`)});
    PH.forEach(k=>{const v=s(k);if(!v)return;const x=fixPh(v);x?d[k]=x:errs.push(`${label(k)} must be 09XXXXXXXXX (11 digits).`)});
    [["status",STATUS],["role",ROLES]].forEach(([k,list])=>{const v=s(k);if(!v)return;const c=canon(v,list);list.includes(c)?d[k]=c:errs.push(`${label(k)} “${v}” is not one of the options.`)});
    const cv=key(s("confirmation"));
    if(cv){d.confirmation=["confirmed","yes","y"].includes(cv)?"Confirmed":["notyetconfirmed","notconfirmed","no","n"].includes(cv)?"Not Yet Confirmed":"";if(!d.confirmation)errs.push("Confirmation must be Confirmed or Not Yet Confirmed.")}
    const gv=key(s("gender"));
    if(gv){d.gender=["f","female"].includes(gv)?"Female":["m","male"].includes(gv)?"Male":"";if(!d.gender)errs.push("Gender must be Female or Male.")}
    const g=s("group").replace(/^group\s*/i,"");
    if(g){GROUPS.includes(g)?d.group=g:errs.push("Group must be 1 to 5.")}
    const nm2=[d.lastName,d.firstName].filter(Boolean).join(", ")||"(no name)";
    if(!d.lastName||!d.firstName){errs.unshift("Last Name and First Name are required.");out.bad.push({n,name:nm2,msgs:errs});return}
    const dk=key(d.lastName)+"|"+key(d.firstName)+"|"+d.birthday;
    if(exist.has(dk)){out.skipped.push({n,name:nm2,why:"Already in the system"});return}
    if(seen.has(dk)){out.skipped.push({n,name:nm2,why:"Repeated in this file"});return}
    if(errs.length){out.bad.push({n,name:nm2,msgs:errs});return}
    seen.add(dk);
    if(d.role){
      if(holders.has(d.role)){out.notes.push({n,name:nm2,msg:`Role “${d.role}” is already held by ${holders.get(d.role)}, so it was left blank.`});d.role=""}
      else{holders.set(d.role,"another row in this file");const lmi=/^Group (\d) Lead$/.exec(d.role);if(lmi&&d.group!==lmi[1]){out.notes.push({n,name:nm2,msg:`Group set to ${lmi[1]} to match the role “${d.role}”.`});d.group=lmi[1]}}
    }
    out.ready.push({n,name:nm2,data:d});
  });
  return out;
}

function openImport(msg){
  $("#dlg").innerHTML=`<div class="fm"><div class="dh"><h2>Import Members</h2><small class="hint">For moving records from another file. Accepts CSV files. In Excel, use Save As, then CSV.</small></div>
  <div class="bd"><p class="cps" style="margin-top:0">The first row must be column headings. Only <b>Last Name</b> and <b>First Name</b> are required. You will see a preview first, and nothing is saved until you confirm.</p>
  <ul class="cps" style="padding-left:1.1rem;margin:.3rem 0">
  <li>Contact numbers: <b>09XXXXXXXXX</b></li>
  <li>Dates: <b>YYYY-MM-DD</b>, for example 2010-03-15</li>
  <li>Status, role, group, gender, and confirmation must match the options in the app</li>
  <li>A member already in the system (same name and birthday) is skipped</li></ul>
  <p class="err" id="ime" role="alert">${esc(msg||"")}</p></div>
  <div class="foot"><button type="button" class="lft" id="imt">Download Template</button><button type="button" class="pri" id="imc">${ic("impo",18)}Choose File</button></div></div>`;
  $("#imt").onclick=()=>{
    const q=v=>`"${String(v).replace(/"/g,'""')}"`;
    const l=document.createElement("a");
    l.href=URL.createObjectURL(new Blob(["﻿"+F.map(f=>q(f[1])).join(",")+"\r\n"],{type:"text/csv"}));
    l.download="members-import-template.csv";l.click();
  };
  $("#imc").onclick=()=>{
    const inp=document.createElement("input");inp.type="file";inp.accept=".csv,.txt,text/csv";
    inp.onchange=async()=>{const f=inp.files[0];if(!f)return;
      busy("Reading file…");
      try{const res=buildImport(await readTable(f));busyEnd();previewImport(res,f.name)}
      catch(x){busyEnd();openImport(x.message||"Could not read this file.")}};
    inp.click();
  };
  if(!$("#dlg").open)$("#dlg").showModal();
}

function previewImport(res,fname){
  const{ready,skipped,bad,notes}=res,n=ready.length;
  const more=(a,max)=>a.length>max?`<p class="cps" style="margin:.2rem 0">…and ${a.length-max} more.</p>`:"";
  const sec=(title,pill,cls,icon,a,fn,open)=>a.length?`<details class="ck"${open?" open":""}><summary><span style="flex:none;display:flex;color:${cls==="g"?"var(--grn)":"var(--red)"}">${ic(icon,16)}</span><span>${title}</span><b class="pill ${pill}">${a.length}</b></summary><div style="padding:0 0 .6rem 1.7rem">${a.slice(0,100).map(fn).join("")}${more(a,100)}</div></details>`:"";
  const line=(x,t)=>`<p class="cps" style="margin:.15rem 0">Row ${x.n} · <b>${esc(x.name)}</b>${t?" — "+esc(t):""}</p>`;
  const needS=ready.some(r=>!r.data.status);
  $("#dlg").innerHTML=`<div class="fm"><div class="dh"><h2>Import Preview</h2><small class="hint">${esc(fname)}</small></div>
  <div class="bd"><div class="ip"><div><b style="color:var(--grn)">${n}</b><span>Ready to import</span></div><div><b style="color:#9a7a2f">${skipped.length}</b><span>Skipped</span></div><div><b style="color:var(--red)">${bad.length}</b><span>Have problems</span></div></div>
  ${bad.length?`<p class="cps" style="margin-top:0">Rows with problems will <b>not</b> be imported. Fix them in your file and import again, or add them by hand.</p>`:""}
  ${needS&&n?`<label class="cps" style="display:block;margin-bottom:.6rem">Status for rows that have none<select id="ims"><option value="">Leave blank</option>${STATUS.map(s=>`<option value="${esc(s)}"${s==="Active"?" selected":""}>${esc(sl(s))}</option>`).join("")}</select></label>`:""}
  ${sec("Problems (not imported)","r","r","alert",bad,x=>line(x,x.msgs.join(" ")),true)}
  ${sec("Skipped","y","r","pause",skipped,x=>line(x,x.why),false)}
  ${sec("Notes","y","r","alert",notes,x=>line(x,x.msg),false)}
  ${sec("Will be imported","g","g","check",ready,x=>line(x,""),!bad.length&&!skipped.length)}
  ${!n&&!bad.length&&!skipped.length?'<p class="none">Nothing to import.</p>':""}</div>
  <div class="foot"><button type="button" class="lft" id="imb">Choose Another File</button><button type="button" class="pri" id="imo"${n?"":" disabled"}>Import ${n} Member${n===1?"":"s"}</button></div></div>`;
  $("#imb").onclick=()=>openImport();
  $("#imo").onclick=async()=>{
    if(!n)return;
    if(!await reauth())return;
    const defS=$("#ims")?$("#ims").value:"";
    busy(`Importing ${n} member${n===1?"":"s"}…`);
    try{
      for(let i=0;i<n;i+=200){const b=writeBatch(db);
        ready.slice(i,i+200).forEach(r=>{const ref=doc(collection(db,"members"));b.set(ref,{...r.data,status:r.data.status||defS});logH(b,"Imported","member",ref.id,r.name,[])});
        await withTimeout(b.commit(),30000)}
      busyEnd();$("#dlg").close();toast(`${n} member${n===1?"":"s"} imported.`);
    }catch(x){busyEnd();console.error("Import failed:",x.code,x.message);
      showErr(x.message==="timeout"?errInfo(x,"import"):{title:"Import Did Not Finish",body:`<p>Some members may already have been added.</p><p class="cfh">Import the same file again and those will be skipped.</p>`,warn:1})}
  };
}

function openRollover(){
  const list=rollPlan();
  const n=new Date(),mo=n.getMonth(),cur=mo>=5?n.getFullYear():n.getFullYear()-1;
  const yrs=[cur,cur+1].map(s=>`${s}-${s+1}`),defY=mo>=5&&mo<=8?yrs[0]:yrs[1];
  const noLv=members.filter(m=>ROLL_STATUS.includes(m.status)&&!m.schoolLevel).length;
  if(!list.length){
    $("#dlg").innerHTML=`<div class="fm"><div class="dh"><h2>School Year Rollover</h2></div><div class="bd"><p class="none">No members have a school level that can be advanced. Set the School Level in each member's profile first.</p></div><div class="foot"><button type="button" class="pri" id="cx">Close</button></div></div>`;
    $("#cx").onclick=()=>$("#dlg").close();$("#dlg").showModal();return;
  }
  const row=m=>{const nx=NEXT_LEVEL[m.schoolLevel],rv=REVIEW.has(m.schoolLevel);
    return `<div class="rr${rv?" rv":""}"><span class="lt"><b>${esc(nm(m))}</b><small>${esc(m.schoolLevel)} → ${esc(nx)}${m.group?" · Group "+esc(m.group):""}</small></span>
    <select data-id="${m.id}" aria-label="Action for ${esc(full(m))}">
    <option value="adv"${rv?"":" selected"}>Advance to ${esc(nx)}</option>
    <option value="keep"${rv?" selected":""}>Keep ${esc(m.schoolLevel)}</option>
    ${rv?`<option value="grad">Mark as Graduated</option><option value="alum">Mark as Honorary / Alumni</option>`:""}</select></div>`};
  const rv=list.filter(m=>REVIEW.has(m.schoolLevel)),rg=list.filter(m=>!REVIEW.has(m.schoolLevel));
  $("#dlg").innerHTML=`<form id="rl"><div class="dh"><h2>School Year Rollover</h2><small class="hint">Review each member, then apply. Nothing is saved until you confirm.</small></div>
  <div class="bd">
  <label class="cps" style="display:block;margin-top:0">School year<select id="rly">${yrs.map(y=>`<option${y===defY?" selected":""}>${y}</option>`).join("")}</select></label>
  <p class="nt2" id="rlw" hidden></p>
  <div class="ip"><div><b id="rsa" style="color:var(--grn)">0</b><span>Will advance</span></div><div><b id="rsk">0</b><span>Kept the same</span></div><div><b id="rss" style="color:#9a7a2f">0</b><span>Status change</span></div></div>
  <label class="cps" style="display:flex;gap:.5rem;align-items:center;margin:0 0 .4rem"><input type="checkbox" id="rlb" checked style="width:auto;min-height:0">Download a backup CSV of all members first</label>
  ${noLv?`<p class="cps" style="margin:.2rem 0">${noLv} member${noLv>1?"s have":" has"} no school level and ${noLv>1?"are":"is"} skipped.</p>`:""}
  ${rv.length?`<div class="sh2">Needs your decision (${rv.length})</div><p class="cps" style="margin:.1rem 0 .3rem">These members are at their last school level. They may be leaving the ministry, so they are kept by default.</p>${rv.map(row).join("")}`:""}
  ${rg.length?`<div class="sh2">Regular promotion (${rg.length})</div>${rg.map(row).join("")}`:""}
  </div><div class="foot"><button type="button" id="cx">Cancel</button><button class="pri" id="rlo">Apply Changes</button></div></form>`;
  const f=$("#rl"),sel=()=>[...f.querySelectorAll("select[data-id]")];
  const dup=()=>hist.some(h=>h.action==="School year advanced"&&String(h.name).startsWith("SY "+$("#rly").value));
  const sum=()=>{let a=0,k=0,s=0;sel().forEach(x=>{x.value==="adv"?a++:x.value==="keep"?k++:s++});
    $("#rsa").textContent=a;$("#rsk").textContent=k;$("#rss").textContent=s;$("#rlo").disabled=!(a+s)};
  const warn=()=>{const w=$("#rlw"),d=dup();w.hidden=!d;if(d)w.textContent="A rollover was already recorded for this school year. Applying again will advance members a second time."};
  f.addEventListener("change",e=>{if(e.target.matches("select[data-id]"))sum();if(e.target.id==="rly")warn()});
  $("#cx").onclick=()=>$("#dlg").close();
  f.onsubmit=async e=>{e.preventDefault();
    const label="SY "+$("#rly").value;
    const changes=sel().map(x=>({m:list.find(o=>o.id===x.dataset.id),a:x.value})).filter(x=>x.m&&x.a!=="keep")
      .map(({m,a})=>({m,d:a==="adv"?{schoolLevel:NEXT_LEVEL[m.schoolLevel]}:{status:a==="grad"?"Graduated":"Honorary / Alumni"}}));
    if(!changes.length)return;
    const nA=changes.filter(c=>c.d.schoolLevel).length,nS=changes.length-nA;
    const ok=await ask({icon:"school",title:"Apply School Year Changes?",ok:"Apply",
      body:`<p><b>${nA}</b> member${nA===1?"":"s"} will move up one level${nS?`, and <b>${nS}</b> will get a new status`:""}.</p>${dup()?`<p><b>This school year already has a rollover on record.</b></p>`:""}<p class="cfh">Every change is saved in History. This cannot be undone with one tap.</p>`});
    if(!ok||!await reauth())return;
    if($("#rlb").checked)exportCsv(members);
    busy(`Updating ${changes.length} member${changes.length===1?"":"s"}…`);
    try{
      for(let i=0;i<changes.length;i+=200){const b=writeBatch(db);
        if(i===0)logH(b,"School year advanced","","",`${label} (${changes.length} members)`,[]);
        changes.slice(i,i+200).forEach(({m,d})=>{
          b.update(doc(db,"members",m.id),d);
          logH(b,"Edited","member",m.id,full(m),diff(m,{...m,...d},Object.keys(d)))});
        await withTimeout(b.commit(),30000)}
      busyEnd();$("#dlg").close();toast(`${changes.length} member${changes.length===1?"":"s"} updated.`);
    }catch(x){busyEnd();console.error("Rollover failed:",x.code,x.message);
      showErr(x.message==="timeout"?errInfo(x,"update school levels"):{title:"Rollover Did Not Finish",warn:1,
        body:`<p>Some members may already have been updated.</p><p class="cfh">Open the rollover again and check each level before applying, so no one advances twice.</p>`})}
  };
  $("#dlg").showModal();sum();warn();
}

function openExport(){
  const opts=(a,all,lb=x=>x)=>`<option value="">${all}</option>`+a.map(x=>`<option value="${esc(x)}">${esc(lb(x))}</option>`).join("");
  $("#dlg").innerHTML=`<form id="xf"><div class="dh"><h2>Export</h2></div><div class="bd"><div class="grid">
  <label class="w">What do you want to export?<select name="type"><option value="att">Attendance Sheet (PDF)</option><option value="pdf">All Member Details (PDF)</option><option value="csv">All Member Details (CSV)</option></select></label>
  <label class="w a">Event Name<input name="title" placeholder="For example, Sunday Mass"></label>
  <label class="a">Date<input name="date" type="date" value="${today}"></label>
  <label>Group<select name="g">${opts(GROUPS,"All Groups",x=>"Group "+x)}</select></label>
  <label>Status<select name="s">${opts(STATUS,"All Statuses",sl)}</select></label></div></div>
  <div class="foot"><button type="button" id="cx">Cancel</button><button class="pri">${ic("expo",18)}Export</button></div></form>`;
  const f=$("#xf"),e=f.elements;
  const sync=()=>{const att=e.type.value==="att";f.querySelectorAll(".a").forEach(x=>x.hidden=!att);e.s.value=att?"Active":""};
  e.type.onchange=sync;sync();
  $("#cx").onclick=()=>$("#dlg").close();
  f.onsubmit=async ev=>{ev.preventDefault();
    const a=members.filter(m=>(!e.g.value||m.group===e.g.value)&&(!e.s.value||m.status===e.s.value)).sort((x,y)=>nm(x).localeCompare(nm(y)));
    if(!a.length){toast("No members match these filters.");return}
    /* Full member details include addresses and contacts, so ask for the password first. */
    if(e.type.value!=="att"&&!await reauth())return;
    $("#dlg").close();
    e.type.value==="csv"?exportCsv(a):e.type.value==="pdf"?printDetails(a):printAtt(a,e.title.value.trim(),e.date.value)};
  $("#dlg").showModal();
}

function openReport(){
  const yrs=[...new Set([String(new Date().getFullYear()),...acts.map(a=>(a.date||"").slice(0,4)).filter(Boolean)])].sort().reverse();
  $("#dlg").innerHTML=`<form id="rf"><div class="dh"><h2>Ministry Report</h2><small class="hint">A summary of the whole ministry for the parish priest, including its activities. It names only officers and award recipients, and has no contact details.</small></div>
  <div class="bd"><div class="grid"><label class="w">Prepared for<input name="to" value="Parish Priest"></label><label class="w">Prepared by<input name="by" placeholder="Your name and position (optional)"></label>
  <label class="w">Activities Covered<select name="yr">${yrs.map(y=>`<option value="${y}">${y}</option>`).join("")}<option value="all">All Years</option></select></label></div></div>
  <div class="foot"><button type="button" id="cx">Cancel</button><button class="pri">${ic("print",18)}Create PDF</button></div></form>`;
  $("#cx").onclick=()=>$("#dlg").close();
  $("#rf").onsubmit=e=>{e.preventDefault();const f=e.target.elements;$("#dlg").close();printReport(f.to.value.trim(),f.by.value.trim(),f.yr.value)};
  $("#dlg").showModal();
}

async function printDoc(html,land){
  $("#pr").innerHTML=html;
  $("#pg").textContent=`@page{size:${land?"landscape":"portrait"};margin:${land?"8mm":"12mm"}}`;
  await Promise.all([...document.images].filter(i=>$("#pr").contains(i)).map(i=>i.complete?1:new Promise(r=>{i.onload=i.onerror=r})));
  const done=()=>{$("#pr").innerHTML="";removeEventListener("afterprint",done)};
  addEventListener("afterprint",done);
  setTimeout(()=>print(),100);
}
const phead=t=>`<div class="ph"><img src="logos/Origin.png" alt="" onerror="this.remove()"><div><h1>Ministry of Altar Servers</h1><p>St. Anthony Ma. Zaccaria Parish | Silangan San Mateo Rizal</p></div></div><h2>${t}</h2>`;

function printAtt(a,t,d){
  printDoc(`${phead("Attendance Sheet")}<p class="pm"><b>Event:</b> ${esc(t)||"______________________"} &nbsp;&nbsp; <b>Date:</b> ${d?fmtL(d):"______________"}</p>
  <table class="pdt att"><thead><tr><th>No.</th><th>Full Name</th><th>Time In</th><th>Time Out</th><th>Signature</th></tr></thead>
  <tbody>${a.map((m,i)=>`<tr><td>${i+1}</td><td>${esc(full(m))}</td><td></td><td></td><td></td></tr>`).join("")}</tbody></table>`,1);
}

function printDetails(a){
  const cols=[["Name",m=>nm(m)],["Status","status"],["Role","role"],["Group","group","n"],["Gender","gender","n"],["Birthday","birthday","d"],["Confirmation","confirmation"],["Contact","contact","n"],["Messenger","messenger"],["Home Address","address"],["Parent/Guardian","guardian"],["Guardian Contact","guardianContact","n"],["School Level","schoolLevel"],["School Name","schoolName"],["Start of Service","start","d"],["End of Service","end","d"],["Dominic Savio Award","dominic","d"],["John Berchmans Award","berchmans","d"]];
  const cell=(m,[,k,t])=>{const v=typeof k==="function"?k(m):t==="d"?fmtS(m[k]):m[k];return `<td${t?' class="nw"':""}>${esc(v)}</td>`};
  printDoc(`${phead("Member Details")}<p class="pm">${a.length} members · Generated ${fmtL(today)}</p>
  <table class="pdt sm"><thead><tr><th>No.</th>${cols.map(c=>`<th>${c[0]}</th>`).join("")}</tr></thead>
  <tbody>${a.map((m,i)=>`<tr><td class="nw">${i+1}</td>${cols.map(c=>cell(m,c)).join("")}</tr>`).join("")}</tbody></table>`,1);
}

async function printProfile(m){
  /* A profile includes the address and contacts, so ask for the password first. */
  if(!await reauth())return;
  const ph0=m.photoThumb?((await fullPhoto(m))||m.photoThumb):"",ph=okImg(ph0)?ph0:"";
  const rows=[["Personal",[["Gender",m.gender],["Birthday",fmtL(m.birthday)],["Age",m.birthday?age(m.birthday):""],["Sacrament of Confirmation",m.confirmation]]],
   ["Contact",[["Contact Number",m.contact],["Messenger",m.messenger],["Home Address",m.address]]],
   ["Parent or Guardian",[["Name",m.guardian],["Contact Number",m.guardianContact]]],
   ["School",[["Level",m.schoolLevel],["School Name",m.schoolName]]],
   ["Service",[["Role",m.role],["Group",m.group],["Status",m.status],["Started",fmtL(m.start)],["Ended",m.end?fmtL(m.end):m.start?"Ongoing":""],["Time in Service",span(m.start,m.end)]]],
   ["Awards",AW.map(a=>[a.n,(m[a.k]?"Given "+fmtL(m[a.k]):"Not yet received")+" - "+a.d])]];
  printDoc(`${phead("Member Profile")}<div class="pph">${ph?`<img class="ppf" src="${ph}" alt="">`:""}<div><h3 class="pn">${esc(full(m))}</h3>
  <p class="pm">${esc([m.role,m.group&&"Group "+m.group,m.status].filter(Boolean).join(" · "))}</p></div></div>
  <table class="pdt kv">${rows.map(([t,r])=>`<tr><th colspan="2">${t}</th></tr>`+r.map(([k,x])=>`<tr><td class="k">${k}</td><td>${esc(x)||"—"}</td></tr>`).join("")).join("")}</table>
  <p class="pm" style="margin-top:10px;color:#777">Printed ${fmtL(today)}</p>`,0);
}

function printReport(to,by,yr){
  const tot=members.length,cnt=s=>members.filter(m=>m.status===s).length,A=cnt("Active"),I=cnt("Inactive"),O=tot-A-I;
  const P=n=>tot?Math.round(n/tot*100):0;
  const extra=[...new Set(members.map(m=>m.status).filter(s=>s&&!STATUS.includes(s)))];
  const stRows=[...STATUS,...extra].map(s=>[s,cnt(s)]).concat([["No Status",members.filter(m=>!m.status).length]]).filter(r=>r[1]);
  const gRows=GROUPS.map(g=>{const l=members.filter(m=>m.group===g),a=l.filter(m=>m.status==="Active").length,i=l.filter(m=>m.status==="Inactive").length;return[`Group ${g}`,GTIME[g]||"",l.length,a,i,l.length-a-i]});
  const ung=members.filter(m=>!GROUPS.includes(m.group));
  if(ung.length){const a=ung.filter(m=>m.status==="Active").length,i=ung.filter(m=>m.status==="Inactive").length;gRows.push(["No Group","",ung.length,a,i,ung.length-a-i])}
  const sum=i=>gRows.reduce((s,r)=>s+r[i],0);
  const holder=r=>members.find(m=>m.role===r);
  const oRows=ROLES.map(r=>[r,holder(r)?full(holder(r)):"Vacant"]).concat(members.filter(m=>m.role&&!ROLES.includes(m.role)).map(m=>[m.role,full(m)]));
  const{act,pct}=completeness();
  const cf=act.filter(m=>m.confirmation==="Confirmed").length,nc=act.filter(m=>m.confirmation==="Not Yet Confirmed").length,nr=act.length-cf-nc;
  const aw=[];members.forEach(m=>AW.forEach(a=>{if(m[a.k])aw.push([full(m),a.n,m[a.k]])}));aw.sort((x,y)=>y[2].localeCompare(x[2]));
  const flag=[["Suspended","currently suspended"],["On Leave","currently on leave"],["Probationary","on probation (under observation)"]].map(([s,t])=>[cnt(s),t]).filter(r=>r[0]);
  const th=h=>`<th${/^\d|Total|Active|Inactive|Other|Members|Share/.test(h)?' class="num"':""}>${h}</th>`;
  const tb=(head,body,foot="")=>`<table class="pdt rt"><thead><tr>${head.map(th).join("")}</tr></thead><tbody>${body}${foot}</tbody></table>`;
  const tr=cells=>`<tr>${cells.map(([v,c])=>`<td${c?` class="${c}"`:""}>${v}</td>`).join("")}</tr>`;

  /* ministry activities */
  const AY=yr==="all"||!yr?acts:acts.filter(a=>(a.date||"").slice(0,4)===yr);
  const aD=AY.filter(a=>a.status==="Done").length,aN=AY.filter(a=>a.status==="Not Done").length,aS=AY.filter(a=>a.status==="Scheduled").length,aL=AY.filter(late).length;
  const aRate=aD+aN?Math.round(aD/(aD+aN)*100):0;
  const aRes=a=>a.status==="Done"?[a.remarks,a.attendees&&"Attendees: "+a.attendees].filter(Boolean).join(" · "):a.status==="Not Done"?(a.reason?"Reason: "+a.reason:""):"";
  const aRows=[...AY].sort(ASC).map(a=>tr([[fmtS(a.date)],[esc(a.title)+(a.type?`<br><small>${esc(a.type)}</small>`:"")],[esc(a.venue)],[late(a)?"Awaiting update":esc(a.status)],[esc(aRes(a))]])).join("");
  const aHtml=AY.length
    ?`<p><b>${AY.length}</b> activit${AY.length===1?"y is":"ies are"} on record: <b>${aD}</b> done, <b>${aN}</b> not done, and <b>${aS}</b> still scheduled${aL?` (${aL} past the date and awaiting an update)`:""}.${aD+aN?` Of the activities already finished, <b>${aRate}%</b> were carried out.`:""}</p>`
      +tb(["Date","Activity","Venue","Status","Remarks / Reason"],aRows)
    :"<p>No activities have been recorded for this period.</p>";

  const html=`<div class="rp">${phead("Ministry Status Report")}
  <p class="pm">As of <b>${fmtL(today)}</b> · Prepared for: <b>${esc(to||"Parish Priest")}</b></p>
  <p>As of ${fmtL(today)}, the Ministry of Altar Servers has <b>${tot}</b> member${tot===1?"":"s"}. <b>${A}</b> ${A===1?"is":"are"} currently active (${P(A)}%) and <b>${I}</b> ${I===1?"is":"are"} inactive${O?`, while <b>${O}</b> ${O===1?"has":"have"} another status`:""}.</p>
  <div class="kp"><div><b>${tot}</b><span>Total Members</span></div><div><b>${A}</b><span>Active</span></div><div><b>${I}</b><span>Inactive</span></div><div><b>${O}</b><span>Other Status</span></div></div>
  <h3>Membership by Group</h3>
  ${tb(["Group","Sunday Mass","Total","Active","Inactive","Other"],gRows.map(r=>tr([[esc(r[0])],[esc(r[1])],[r[2],"num"],[r[3],"num"],[r[4],"num"],[r[5],"num"]])).join(""),tr([["Total"],[""],[sum(2),"num"],[sum(3),"num"],[sum(4),"num"],[sum(5),"num"]]).replace("<tr>",'<tr class="tot">'))}
  <h3>Membership by Status</h3>
  ${tb(["Status","Members","Share",""],stRows.map(([s,k])=>tr([[esc(s)],[k,"num"],[P(k)+"%","num"],[`<span class="rbar" style="width:${Math.max(P(k),2)}%"></span>`]])).join(""))}
  <h3>Officers and Leaders</h3>
  ${tb(["Role","Name"],oRows.map(([r,n])=>tr([[esc(r)],[n==="Vacant"?"<i>Vacant</i>":esc(n)]])).join(""))}
  <h3>Ministry Activities (${yr==="all"||!yr?"All Years":esc(yr)})</h3>
  ${aHtml}
  <h3>Formation and Sacraments</h3>
  <p>Among the <b>${act.length}</b> active member${act.length===1?"":"s"}: <b>${cf}</b> ha${cf===1?"s":"ve"} received the Sacrament of Confirmation, <b>${nc}</b> ${nc===1?"has":"have"} not yet, and <b>${nr}</b> ${nr===1?"has":"have"} no record.</p>
  <h3>Awards and Recognition</h3>
  ${aw.length?tb(["Member","Award","Date Given"],aw.map(r=>tr([[esc(r[0])],[esc(r[1])],[fmtS(r[2])]])).join("")):"<p>No awards have been recorded yet.</p>"}
  <h3>Points for Attention</h3>
  <ul>${flag.map(([k,t])=>`<li><b>${k}</b> member${k===1?" is":"s are"} ${t}.</li>`).join("")}${aL?`<li><b>${aL}</b> past ${aL===1?"activity has":"activities have"} no Done or Not Done update yet.</li>`:""}${aN?`<li><b>${aN}</b> ${aN===1?"activity was":"activities were"} not carried out. See the reasons above.</li>`:""}<li>Records of active members are <b>${pct}%</b> complete.</li></ul>
  <div class="sgn"><div>Prepared by:<br><b>${esc(by)||"&nbsp;"}</b></div><div>Received by:<br><b>${esc(to)||"&nbsp;"}</b></div></div>
  <p class="rnote">Confidential. This report contains no contact details of members or families.</p></div>`;
  printDoc(html,0);
}

function exportCsv(a){
  const q=v=>{v=String(v??"");if(/^[=+\-@\t\r]/.test(v))v="'"+v;return `"${v.replace(/"/g,'""')}"`};
  const rows=[F.map(f=>q(f[1])).join(",")].concat(a.map(m=>F.map(f=>q(m[f[0]])).join(",")));
  const l=document.createElement("a");
  l.href=URL.createObjectURL(new Blob(["\ufeff"+rows.join("\r\n")],{type:"text/csv"}));
  l.download="members-"+today+".csv";l.click();
}

/* ---------- Finance tab (see finance.js) ---------- */
const FIN=initFinance({db,auth,$,ic,esc,busy,busyEnd,toast,ask,showErr,errInfo,reauth,withTimeout,logH,hrow,pager,slice,pgClick,pg,fmtS,fmtL,today,phead,printDoc,redraw:()=>fill(),isActive:()=>view==="fin",lv:()=>lv("fin"),canVoid:()=>fl("finVoid"),canHist:()=>fl("hist")});
const ADM=initAdmins({db,auth,cfg,$,ic,esc,busy,busyEnd,toast,ask,showErr,errInfo,reauth,withTimeout,logH,GROUPS,GTIME,isActive:()=>view==="adm"});