'use strict';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {getAuth,onAuthStateChanged,signInWithEmailAndPassword,createUserWithEmailAndPassword,sendPasswordResetEmail,GoogleAuthProvider,signInWithPopup,signInWithRedirect,signOut} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {initializeFirestore,persistentLocalCache,persistentMultipleTabManager,doc,setDoc,getDoc,collection,onSnapshot,addDoc,serverTimestamp,query,where,getDocs,writeBatch} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

// ---------- Firebase ----------
const firebaseConfig={apiKey:'AIzaSyDknsFnRKZCkZEgBHS6e_7y9xewa2--8k4',authDomain:'calendario-cuadraturnos.firebaseapp.com',projectId:'calendario-cuadraturnos',storageBucket:'calendario-cuadraturnos.firebasestorage.app',messagingSenderId:'262012629218',appId:'1:262012629218:web:c70cc949197592f113aebb'};
const fbApp=initializeApp(firebaseConfig);
const auth=getAuth(fbApp);
// Caché local: la app funciona sin cobertura y sube los cambios al recuperarla.
const db=initializeFirestore(fbApp,{localCache:persistentLocalCache({tabManager:persistentMultipleTabManager()})});
const CUADRANTE='noche-1-2'; // preparado para varios cuadrantes en el futuro

// ---------- Cuadrante base ----------
const LOCAL_KEY='noche12-pwa-v1';const MONTHS=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
// Festivos 2027 del turno de noche (instrucción oficial). En noche cuenta la víspera:
// víspera en servicio = TF (trabajo en festivo); víspera en descanso = LF (informativo).
const FESTIVOS={'1-1':['2027-01-06','2027-03-19','2027-03-27','2027-08-16','2027-12-06','2027-12-08','2027-12-24','2028-01-01'],'1-2':['2027-03-25','2027-03-26','2027-05-01','2027-05-15','2027-10-12','2027-11-01','2027-11-09','2027-12-25','2027-12-31']};
const festSet=new Set([...FESTIVOS['1-1'],...FESTIVOS['1-2']]);
// Códigos de libranza (valor guardado: 'c'+número).
const CODES=[[1,'HORAS LIBRES AÑOS ANTERIORES'],[2,'HORAS LIBRES'],[3,'AUSENCIA MEDICA SIN BAJA'],[4,'COMPENSACION FESTIVOS'],[5,'FESTIVOS'],[7,'ASUNTOS PARTICULARES'],[9,'DIAS ADICIONALES ASUNTOS PARTICULARES'],[10,'LIC. LACTANCIA ACUMULADA'],[12,'DESCANSO SEMANAL'],[14,'COMP. FESTIVOS AÑO ANTERIOR'],[16,'PRODUCTIVIDAD POR OBJETIVOS'],[19,'ENF/HOSP/REPO FAMILIAR'],[21,'DESCANSO SEMANAL ADELANTADO/RETRASADO'],[22,'DESCANSO SEMANAL CON DPO'],[23,'MATRIMONIO'],[24,'ASISTENCIA MATRIMONIO FAMILIAR'],[25,'FALLECIMIENTO FAMILIAR'],[26,'PERMISO PATERNIDAD'],[31,'EXAMENES'],[32,'DIAS ART. 15.4H (Tras. Domicilio, Tram. Matrimonio)'],[34,'CURSOS Artículo 70'],[40,'MATERNIDAD'],[41,'PERMISO SIN SUELDO'],[42,'SUSPENSION DE FUNCIONES'],[43,'DEBERES PUBLICOS Y PERSONALES. ART 15.4 J,K y N'],[45,'DIAS ADICIONALES POR ANTIGÜEDAD'],[49,'REUNION AF. MAYOR REPRE. 1º SEMESTRE'],[50,'REUNION AF. MAYOR REPRE. 2º SEMESTRE'],[51,'REUNION AF. ESPECIAL REPR. (4 H/Trimestre)'],[52,'REUNION AF. PRESENCIA CUALIF. (1 H/Trimestre)'],[53,'ASAMBLEA GENERAL'],[54,'ASAMBLEA LOCAL'],[56,'VACACIONES'],[61,'FLEXIBILIDAD HORARIA'],[81,'HORAS ART. 15 4º L (POLICIAL)'],[82,'HORAS ART. 15 4º L (POLICIAL) AÑO ANTERIOR'],[85,'COMP. FESTIVOS 24 Y 31 DICIEMBRE'],[89,'COMPENSACIÓN EXCESO/AJUSTE DE JORNADA'],[90,'NDPO - COMPENSACIÓN JORNADA SAN ISIDRO Y VERANO'],[94,'COMPENSACIÓN JORNADA SAN ISIDRO Y VERANO (AÑO ANT)'],[103,'AUSENCIAS PARCIALES'],[104,'HORAS LIBRES NO VALIDAS PARA DPO'],[106,'CREDITO SINDICAL'],[107,'HORAS LIBRES SI DPO-CADUCIDAD ANUAL'],[109,'PERMISO PARENTAL ART. 128.2 RD 5/23'],[110,'Compensación TAF fuera de jornada']];
const CODE_NAME=Object.fromEntries(CODES.map(([n,t])=>['c'+n,t]));
const SIGLA={service:'S',rest:'L',holiday:'TF',lf:'LF',extra:'SE',c1:'HLA',c2:'HL',c3:'AM',c4:'CF',c5:'F',c7:'AP',c9:'DAP',c10:'LAC',c12:'DS',c14:'CFA',c16:'PO',c19:'ENF',c21:'DSA',c22:'DSD',c23:'MTR',c24:'AMF',c25:'FF',c26:'PAT',c31:'EX',c32:'TD',c34:'CUR',c40:'MAT',c41:'PSS',c42:'SF',c43:'DP',c45:'Va',c49:'R1S',c50:'R2S',c51:'RE',c52:'RPC',c53:'AG',c54:'AL',c56:'V',c61:'FH',c81:'HP',c82:'HPA',c85:'C24',c89:'CEJ',c90:'CSV',c94:'CSA',c103:'AUP',c104:'HND',c106:'CS',c107:'HLD',c109:'PP',c110:'TAF'};
const VACATION=new Set(['c56','c45']);
const LEGACY={vacation:'c56'}; // valores de versiones anteriores
const $=id=>document.getElementById(id);
const state={name:'',days:{}};let uid=null,userEmail='',unsubDays=null;let month=0,year=2027,selected=null;
// Se abre en el mes actual; antes de 2027 (inicio del cuadrante) abre enero de 2027.
{const t=new Date();if(t.getFullYear()>=2027){year=t.getFullYear();month=t.getMonth()}}
function key(y,m,d){return `${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`}
function diffDays(y,m,d,yy,mm,dd){return Math.round((Date.UTC(y,m,d)-Date.UTC(yy,mm,dd))/86400000)}
// 1-3 Jan 2027 descanso, 4 servicio, 5-7 descanso, 8-10 servicio, 11 descanso, 12-14 servicio.
const pattern=['rest','rest','rest','service','rest','rest','rest','service','service','service','rest','service','service','service'];
function nextKey(y,m,d){const t=new Date(Date.UTC(y,m,d+1));return key(t.getUTCFullYear(),t.getUTCMonth(),t.getUTCDate())}
function base(y,m,d){const p=pattern[((diffDays(y,m,d,2027,0,1)%14)+14)%14];if(festSet.has(nextKey(y,m,d)))return p==='service'?'holiday':'lf';return p}
// Rotación de preferencias proyectada: 25 dic 2026 a 7 ene 2027 amarillo; 8-21 ene rojo; 22 ene-4 feb verde.
function basePref(y,m,d){const type=base(y,m,d);if(type==='rest'||type==='lf')return'none';const ix=((Math.floor(diffDays(y,m,d,2026,11,25)/14)%3)+3)%3;return ['yellow','red','green'][ix]}
function normStatus(s){s=LEGACY[s]||s;return s==='service'||s==='rest'||s==='holiday'||s==='lf'||s==='extra'||CODE_NAME[s]?s:'auto'}
function isEmpty(e){return normStatus(e.status)==='auto'&&(e.pref||'auto')==='auto'&&!e.note}
function effective(y,m,d){const k=key(y,m,d),e=state.days[k]||{},b=base(y,m,d),s=normStatus(e.status);const status=s!=='auto'?s:b;return{status,base:b,pref:e.pref&&e.pref!=='auto'?e.pref:basePref(y,m,d),note:e.note||'',changed:!!state.days[k]}}
function sigla(s){return SIGLA[s]||''}
function look(v){if(v.status===v.base)return v.status==='rest'?'rest':v.status==='holiday'?'holiday':v.status==='lf'?'lf':'service';return VACATION.has(v.status)?'vac':'mod'}
function label(s){return({auto:'Según cuadrante base',service:'Servicio',rest:'Descanso',holiday:'Trabajo en festivo',lf:'Descanso festivo',extra:'Servicio extra'})[s]||CODE_NAME[s]||s}
// Productividad: suma los días trabajados (S y TF) desde el inicio del periodo hasta hoy (incluido).
function todayKey(){const t=new Date();return key(t.getFullYear(),t.getMonth(),t.getDate())}
function workUntilToday(y,m0,m1){const lim=todayKey();let c=0;for(let m=m0;m<=m1;m++){const n=new Date(Date.UTC(y,m+1,0)).getUTCDate();for(let d=1;d<=n;d++){if(key(y,m,d)>lim)return c;{const st=effective(y,m,d).status;if(st==='service'||st==='holiday')c++}}}return c}
function show(){$('monthLabel').textContent=MONTHS[month][0].toUpperCase()+MONTHS[month].slice(1)+' '+year;const cal=$('calendar');cal.replaceChildren();const offset=(new Date(Date.UTC(year,month,1)).getUTCDay()+6)%7;for(let i=0;i<offset;i++){const e=document.createElement('div');e.className='cell empty';cal.append(e)}let stats={service:0,rest:0,holiday:0,other:0};const n=new Date(Date.UTC(year,month+1,0)).getUTCDate();for(let d=1;d<=n;d++){const v=effective(year,month,d);if(v.status==='service'||v.status==='extra')stats.service++;else if(v.status==='rest'||v.status==='lf')stats.rest++;else if(v.status==='holiday')stats.holiday++;else stats.other++;const b=document.createElement('button');b.className='cell '+look(v)+(v.changed?' changed':'');b.type='button';b.setAttribute('aria-label',`${d} de ${MONTHS[month]}: ${label(v.status)}`);const main=document.createElement('div');main.className='main';const number=document.createElement('span');number.className='num';number.textContent=d;const sig=document.createElement('span');sig.className='sig'+(sigla(v.status).length>2?' long':'');sig.textContent=sigla(v.status);main.append(number,sig);if(festSet.has(key(year,month,d))){const st=document.createElement('span');st.className='star';st.textContent='★';st.title='Festivo';main.append(st)}if(v.note){const dot=document.createElement('span');dot.className='note';dot.textContent='✎';main.append(dot)}const strip=document.createElement('div');strip.className='strip';strip.style.background=({red:'#d83a38',green:'#1b9c50',yellow:'#f5d529',none:'#dce4ec'})[v.pref]||'#dce4ec';b.append(main,strip);b.addEventListener('click',()=>edit(d));cal.append(b)}$('stats').innerHTML=`<div class="stat"><strong>${stats.service}</strong><small>Servicios</small></div><div class="stat"><strong>${stats.rest}</strong><small>Descansos</small></div><div class="stat"><strong>${stats.holiday}</strong><small>Trabajo en festivo</small></div><div class="stat prod"><strong>${workUntilToday(year,month,month)}</strong><small>Productividad mes (hasta hoy)</small></div><div class="stat prod"><strong>${workUntilToday(year,0,11)}</strong><small>Productividad ${year} (hasta hoy)</small></div>`;}

// ---------- Guardado en la nube ----------
const daysCol=()=>collection(db,'users',uid,'days');
const histCol=()=>collection(db,'users',uid,'history');
function clean(e){return{status:normStatus(e.status),pref:['auto','none','red','green','yellow'].includes(e.pref)?e.pref:'auto',note:String(e.note||'').trim().slice(0,2000)}}
function fail(err){console.error(err);alert('No se pudo guardar en tu cuenta: '+(err&&err.code||err)+'. Revisa la conexión e inténtalo de nuevo.')}
// Cada cambio actualiza el día y añade una entrada al historial (el historial nunca se borra).
function saveDay(k,e,action){const v=clean(e);state.days[k]=v;if(isEmpty(v))delete state.days[k];show();setDoc(doc(daysCol(),k),{...v,updatedAt:serverTimestamp()}).catch(fail);addDoc(histCol(),{date:k,...v,action,at:serverTimestamp()}).catch(fail)}
async function saveMany(entries,action){for(let i=0;i<entries.length;i+=200){const b=writeBatch(db);for(const [k,e] of entries.slice(i,i+200)){const v=clean(e);b.set(doc(daysCol(),k),{...v,updatedAt:serverTimestamp()});b.set(doc(histCol()),{date:k,...v,action,at:serverTimestamp()})}await b.commit()}}

// ---------- Editor de día ----------
function edit(d){selected=d;const k=key(year,month,d),e=state.days[k]||{};$('editTitle').textContent=`${d} de ${MONTHS[month]} de ${year}`;$('status').value=normStatus(e.status);$('pref').value=e.pref||'auto';$('note').value=e.note||'';$('editor').classList.remove('hide');$('editor').scrollIntoView({behavior:'smooth',block:'nearest'});loadHistory(k)}
function close(){$('editor').classList.add('hide');selected=null}
async function loadHistory(k){const box=$('history');box.textContent='Cargando historial…';try{const snap=await getDocs(query(histCol(),where('date','==',k)));if(selected===null||key(year,month,selected)!==k)return;const rows=[];snap.forEach(x=>{const v=x.data({serverTimestamps:'estimate'});rows.push({at:v.at&&v.at.toDate?v.at.toDate():null,v})});rows.sort((a,b)=>(b.at||0)-(a.at||0));box.replaceChildren();if(!rows.length){box.textContent='Sin cambios registrados para este día.';return}for(const {at,v} of rows){const li=document.createElement('div');li.className='hrow';const when=at?at.toLocaleString('es-ES',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}):'pendiente de subir';const st=normStatus(v.status);li.textContent=`${when} · ${st==='auto'?'Según cuadrante base':(sigla(st)+' – '+label(st))}${v.note?' · «'+v.note+'»':''}`;box.append(li)}}catch(err){box.textContent='No se pudo cargar el historial ('+(err.code||err)+').'}}
(function fillCodes(){const g=$('codes');for(const [n,t] of CODES){const o=document.createElement('option');o.value='c'+n;o.textContent=`${n} · ${t}`+(SIGLA['c'+n]?` (${SIGLA['c'+n]})`:'');g.append(o)}})();
$('prev').onclick=()=>{month--;if(month<0){month=11;year--}close();show()};$('next').onclick=()=>{month++;if(month>11){month=0;year++}close();show()};$('close').onclick=close;
$('save').onclick=()=>{if(selected===null||!uid)return;const k=key(year,month,selected);saveDay(k,{status:$('status').value,pref:$('pref').value,note:$('note').value},'guardar');close()};
$('resetDay').onclick=()=>{if(selected===null||!uid)return;saveDay(key(year,month,selected),{status:'auto',pref:'auto',note:''},'restablecer');close()};
$('displayName').onchange=e=>{state.name=e.target.value.slice(0,60);if(uid)setDoc(doc(db,'users',uid),{name:state.name,updatedAt:serverTimestamp()},{merge:true}).catch(fail)};
$('export').onclick=()=>{const blob=new Blob([JSON.stringify({app:'noche12',version:2,cuenta:userEmail,exportedAt:new Date().toISOString(),data:state},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='mi-cuadrante-noche12.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)};
$('import').onclick=()=>$('file').click();$('file').onchange=async e=>{const file=e.target.files[0];if(!file||!uid)return;try{if(file.size>2e6)throw Error('Archivo demasiado grande');const obj=JSON.parse(await file.text());if(obj.app!=='noche12'||!obj.data||typeof obj.data.days!=='object'||Array.isArray(obj.data.days))throw Error('Formato de copia no válido');const entries=Object.entries(obj.data.days).filter(([k,v])=>/^\d{4}-\d{2}-\d{2}$/.test(k)&&v&&typeof v==='object');if(!confirm(`¿Importar ${entries.length} días de esta copia a tu cuenta? Los días que ya tengas anotados se sustituirán por los de la copia.`))return;await saveMany(entries,'importar');alert('Copia importada correctamente')}catch(err){alert('No se pudo importar: '+(err.message||err))}finally{e.target.value=''}};
$('resetAll').onclick=async()=>{if(!uid)return;const entries=Object.keys(state.days).map(k=>[k,{status:'auto',pref:'auto',note:''}]);if(!entries.length)return alert('No tienes cambios que restablecer.');if(!confirm(`¿Restablecer tus ${entries.length} días anotados al cuadrante base? Quedará registrado en el historial.`))return;try{await saveMany(entries,'restablecer todo')}catch(err){fail(err)}};
$('printBtn').onclick=()=>window.print();

// ---------- Migración de anotaciones locales (versión sin cuenta) ----------
async function migrateLocal(){try{if(localStorage.getItem(LOCAL_KEY+'-migrated'))return;const d=JSON.parse(localStorage.getItem(LOCAL_KEY)||'null');const entries=d&&d.days&&typeof d.days==='object'?Object.entries(d.days).filter(([k,v])=>/^\d{4}-\d{2}-\d{2}$/.test(k)&&v&&typeof v==='object'):[];if(!entries.length)return;if(!confirm(`En este dispositivo hay ${entries.length===1?'1 día anotado':entries.length+' días anotados'} con la versión anterior. ¿Subirlos a tu cuenta (${userEmail})?`)){localStorage.setItem(LOCAL_KEY+'-migrated','no');return}await saveMany(entries,'migrar');localStorage.setItem(LOCAL_KEY+'-migrated',uid);alert('Anotaciones subidas a tu cuenta.')}catch(err){fail(err)}}

// ---------- Acceso ----------
const AUTH_ERR={'auth/invalid-email':'El correo no es válido.','auth/missing-password':'Escribe la contraseña.','auth/weak-password':'La contraseña debe tener al menos 6 caracteres.','auth/email-already-in-use':'Ese correo ya tiene cuenta: pulsa «Entrar».','auth/invalid-credential':'Correo o contraseña incorrectos.','auth/wrong-password':'Correo o contraseña incorrectos.','auth/user-not-found':'No hay ninguna cuenta con ese correo.','auth/too-many-requests':'Demasiados intentos. Espera unos minutos.','auth/network-request-failed':'Sin conexión. Inténtalo cuando tengas cobertura.','auth/popup-closed-by-user':'Se cerró la ventana de Google antes de terminar.','auth/unauthorized-domain':'Esta dirección no está autorizada en Firebase.'};
function authMsg(text,ok){const m=$('authMsg');m.textContent=text||'';m.className='authmsg'+(ok?' ok':'')}
function authErr(err){authMsg(AUTH_ERR[err&&err.code]||('Error: '+(err&&err.code||err)))}
function creds(){return[$('email').value.trim(),$('password').value]}
$('loginBtn').onclick=async()=>{authMsg('');const [e,p]=creds();try{await signInWithEmailAndPassword(auth,e,p)}catch(err){authErr(err)}};
$('signupBtn').onclick=async()=>{authMsg('');const [e,p]=creds();if(!e||!p)return authMsg('Escribe un correo y una contraseña (mínimo 6 caracteres) para crear tu cuenta.');try{await createUserWithEmailAndPassword(auth,e,p)}catch(err){authErr(err)}};
$('resetPwd').onclick=async()=>{const [e]=creds();if(!e)return authMsg('Escribe tu correo arriba y vuelve a pulsar aquí.');try{await sendPasswordResetEmail(auth,e);authMsg('Te hemos enviado un correo para cambiar la contraseña (mira también en spam).',true)}catch(err){authErr(err)}};
$('googleBtn').onclick=async()=>{authMsg('');const prov=new GoogleAuthProvider();try{await signInWithPopup(auth,prov)}catch(err){if(err&&(err.code==='auth/popup-blocked'||err.code==='auth/operation-not-supported-in-this-environment'))return signInWithRedirect(auth,prov).catch(authErr);authErr(err)}};
$('password').addEventListener('keydown',e=>{if(e.key==='Enter')$('loginBtn').click()});
$('logout').onclick=async()=>{if(confirm('¿Cerrar sesión en este dispositivo? Tus anotaciones siguen guardadas en tu cuenta.'))await signOut(auth)};

onAuthStateChanged(auth,user=>{
  if(unsubDays){unsubDays();unsubDays=null}
  $('loading').classList.add('hide');
  if(!user){uid=null;userEmail='';state.days={};state.name='';close();$('login').classList.remove('hide');$('app').classList.add('hide');return}
  uid=user.uid;userEmail=user.email||'';$('who').textContent=userEmail;$('login').classList.add('hide');$('app').classList.remove('hide');$('password').value='';authMsg('');show();
  const uref=doc(db,'users',uid);
  getDoc(uref).then(s=>{if(s.exists()){state.name=s.data().name||'';$('displayName').value=state.name}else setDoc(uref,{email:userEmail,name:'',cuadrante:CUADRANTE,createdAt:serverTimestamp()},{merge:true}).catch(fail)}).catch(()=>{});
  unsubDays=onSnapshot(daysCol(),snap=>{const d={};snap.forEach(x=>{const v=x.data();if(!isEmpty(v))d[x.id]={status:normStatus(v.status),pref:v.pref||'auto',note:v.note||''}});state.days=d;show()},err=>alert('No se pudieron cargar tus anotaciones: '+(err.code||err)));
  migrateLocal();
});
if('serviceWorker'in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
