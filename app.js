'use strict';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {getAuth,onAuthStateChanged,signInWithEmailAndPassword,createUserWithEmailAndPassword,sendPasswordResetEmail,GoogleAuthProvider,signInWithPopup,signInWithRedirect,signOut} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {initializeFirestore,persistentLocalCache,persistentMultipleTabManager,doc,setDoc,collection,onSnapshot,addDoc,serverTimestamp,query,where,getDocs,writeBatch} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

// ---------- Firebase ----------
const firebaseConfig={apiKey:'AIzaSyDknsFnRKZCkZEgBHS6e_7y9xewa2--8k4',authDomain:'calendario-cuadraturnos.firebaseapp.com',projectId:'calendario-cuadraturnos',storageBucket:'calendario-cuadraturnos.firebasestorage.app',messagingSenderId:'262012629218',appId:'1:262012629218:web:c70cc949197592f113aebb'};
const fbApp=initializeApp(firebaseConfig);
const auth=getAuth(fbApp);
// Caché local: la app funciona sin cobertura y sube los cambios al recuperarla.
const db=initializeFirestore(fbApp,{localCache:persistentLocalCache({tabManager:persistentMultipleTabManager()})});

// ---------- Cuadrante base ----------
const LOCAL_KEY='noche12-pwa-v1';const MONTHS=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
// ---------- Cuadrantes ----------
const CUADRANTES={'noche-1-1':{tipo:'Noche',nombre:'Noche 1-1'},'noche-1-2':{tipo:'Noche',nombre:'Noche 1-2',pref:true},'fsl':{tipo:'Fin de semana libre',nombre:'Fin de semana libre'}};
for(const t of [['manana','Mañana'],['tarde','Tarde']])for(let i=1;i<=6;i++)CUADRANTES[`${t[0]}-${i}`]={tipo:t[1],nombre:`${t[1]} ${i}`,dia:i};
const TIPOS=[['Noche','Turno de noche 1 · 2 cuadrantes'],['Mañana','Turno de mañana · 6 cuadrantes'],['Tarde','Turno de tarde · 6 cuadrantes'],['Fin de semana libre','Lunes a viernes · 1 cuadrante']];
// Noche 1-2: ciclo de 14 días desde el 1/1/2027. Noche 1-1 es su inverso.
const N12=['rest','rest','rest','service','rest','rest','rest','service','service','service','rest','service','service','service'];
// Mañana y tarde: ciclo de 6 semanas desde el lunes 7/12/2026. A = L-V servicio; B = libra X-J y trabaja S-D; C = libra L-M y trabaja S-D.
const WEEK={A:'SSSSSLL',B:'SSLLSSS',C:'LLSSSSS'};const CYCLE='ABAACA';const OFFSET={1:0,2:3,3:2,4:5,5:1,6:4};
// ---------- Festivos 2027 (instrucción oficial) ----------
// Noche: cuenta la víspera (TF si es servicio, LF si es descanso). Día: el propio festivo (TF si está asignado, F si se libra, LF si cae en descanso).
const FEST_2027=['2027-01-01','2027-01-06','2027-03-19','2027-03-25','2027-03-26','2027-03-27','2027-05-01','2027-05-15','2027-08-16','2027-10-12','2027-11-01','2027-11-09','2027-12-06','2027-12-08','2027-12-24','2027-12-25','2027-12-31'];
const festDia=new Set(FEST_2027);
const festSet=new Set([...FEST_2027,'2028-01-01']); // ★ y vísperas de noche
const ASIG={'noche-1-1':['2027-01-06','2027-03-19','2027-03-27','2027-08-16','2027-12-06','2027-12-08','2027-12-24','2028-01-01'],'noche-1-2':['2027-03-25','2027-03-26','2027-05-01','2027-05-15','2027-10-12','2027-11-01','2027-11-09','2027-12-25','2027-12-31'],
 1:['2027-01-06','2027-05-15','2027-10-12','2027-11-01','2027-11-09','2027-12-31'],2:['2027-01-06','2027-05-15','2027-10-12','2027-11-01','2027-12-06','2027-12-31'],3:['2027-03-19','2027-05-01','2027-08-16','2027-11-09','2027-12-06','2027-12-08'],4:['2027-03-19','2027-05-01','2027-08-16','2027-11-09','2027-10-12','2027-12-08'],5:['2027-01-01','2027-03-25','2027-03-26','2027-03-27','2027-12-24','2027-12-25'],6:['2027-01-01','2027-03-25','2027-03-26','2027-03-27','2027-12-24','2027-12-25'],fsl:[]};
const ASIG_SET=Object.fromEntries(Object.entries(ASIG).map(([k,v])=>[k,new Set(v)]));
// Cambios de descanso semanal de la instrucción (factor corrector).
const OVR={2:{'2027-01-04':'rest','2027-01-05':'rest','2027-01-06':'service','2027-01-07':'service'},6:{'2027-03-22':'rest','2027-03-23':'rest','2027-03-24':'service','2027-03-25':'service'}};
// Códigos de libranza (valor guardado: 'c'+número).
const CODES=[[1,'HORAS LIBRES AÑOS ANTERIORES'],[2,'HORAS LIBRES'],[3,'AUSENCIA MEDICA SIN BAJA'],[4,'COMPENSACION FESTIVOS'],[5,'FESTIVOS'],[7,'ASUNTOS PARTICULARES'],[9,'DIAS ADICIONALES ASUNTOS PARTICULARES'],[10,'LIC. LACTANCIA ACUMULADA'],[12,'DESCANSO SEMANAL'],[14,'COMP. FESTIVOS AÑO ANTERIOR'],[16,'PRODUCTIVIDAD POR OBJETIVOS'],[19,'ENF/HOSP/REPO FAMILIAR'],[21,'DESCANSO SEMANAL ADELANTADO/RETRASADO'],[22,'DESCANSO SEMANAL CON DPO'],[23,'MATRIMONIO'],[24,'ASISTENCIA MATRIMONIO FAMILIAR'],[25,'FALLECIMIENTO FAMILIAR'],[26,'PERMISO PATERNIDAD'],[31,'EXAMENES'],[32,'DIAS ART. 15.4H (Tras. Domicilio, Tram. Matrimonio)'],[34,'CURSOS Artículo 70'],[40,'MATERNIDAD'],[41,'PERMISO SIN SUELDO'],[42,'SUSPENSION DE FUNCIONES'],[43,'DEBERES PUBLICOS Y PERSONALES. ART 15.4 J,K y N'],[45,'DIAS ADICIONALES POR ANTIGÜEDAD'],[49,'REUNION AF. MAYOR REPRE. 1º SEMESTRE'],[50,'REUNION AF. MAYOR REPRE. 2º SEMESTRE'],[51,'REUNION AF. ESPECIAL REPR. (4 H/Trimestre)'],[52,'REUNION AF. PRESENCIA CUALIF. (1 H/Trimestre)'],[53,'ASAMBLEA GENERAL'],[54,'ASAMBLEA LOCAL'],[56,'VACACIONES'],[61,'FLEXIBILIDAD HORARIA'],[81,'HORAS ART. 15 4º L (POLICIAL)'],[82,'HORAS ART. 15 4º L (POLICIAL) AÑO ANTERIOR'],[85,'COMP. FESTIVOS 24 Y 31 DICIEMBRE'],[89,'COMPENSACIÓN EXCESO/AJUSTE DE JORNADA'],[90,'NDPO - COMPENSACIÓN JORNADA SAN ISIDRO Y VERANO'],[94,'COMPENSACIÓN JORNADA SAN ISIDRO Y VERANO (AÑO ANT)'],[103,'AUSENCIAS PARCIALES'],[104,'HORAS LIBRES NO VALIDAS PARA DPO'],[106,'CREDITO SINDICAL'],[107,'HORAS LIBRES SI DPO-CADUCIDAD ANUAL'],[109,'PERMISO PARENTAL ART. 128.2 RD 5/23'],[110,'Compensación TAF fuera de jornada']];
const CODE_NAME=Object.fromEntries(CODES.map(([n,t])=>['c'+n,t]));
const SIGLA={service:'S',rest:'L',holiday:'TF',lf:'LF',fl:'F',extra:'SE',c1:'HLA',c2:'HL',c3:'AM',c4:'CF',c5:'FES',c7:'AP',c9:'DAP',c10:'LAC',c12:'DS',c14:'CFA',c16:'PO',c19:'ENF',c21:'DSA',c22:'DSD',c23:'MTR',c24:'AMF',c25:'FF',c26:'PAT',c31:'EX',c32:'TD',c34:'CUR',c40:'MAT',c41:'PSS',c42:'SF',c43:'DP',c45:'Va',c49:'R1S',c50:'R2S',c51:'RE',c52:'RPC',c53:'AG',c54:'AL',c56:'V',c61:'FH',c81:'HP',c82:'HPA',c85:'C24',c89:'CEJ',c90:'CSV',c94:'CSA',c103:'AUP',c104:'HND',c106:'CS',c107:'HLD',c109:'PP',c110:'TAF'};
const VACATION=new Set(['c56','c45']);
const LEGACY={vacation:'c56'}; // valores de versiones anteriores
const $=id=>document.getElementById(id);
const state={name:'',days:{},asig:[]};let uid=null,userEmail='',unsubDays=null,unsubUser=null;let month=0,year=2027,selected=null;
// Se abre en el mes actual; antes de 2027 (inicio del cuadrante) abre enero de 2027.
{const t=new Date();if(t.getFullYear()>=2027){year=t.getFullYear();month=t.getMonth()}}
function key(y,m,d){return `${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`}
function diffDays(y,m,d,yy,mm,dd){return Math.round((Date.UTC(y,m,d)-Date.UTC(yy,mm,dd))/86400000)}
function nextKey(y,m,d){const t=new Date(Date.UTC(y,m,d+1));return key(t.getUTCFullYear(),t.getUTCMonth(),t.getUTCDate())}
// Cuadrante vigente en una fecha: la última asignación con fecha de inicio anterior o igual (antes de la primera, la primera).
function cuadranteOn(k){const a=state.asig;if(!a.length)return null;let c=a[0].c;for(const x of a)if(x.desde<=k)c=x.c;return c}
function patternOf(c,y,m,d){const k=key(y,m,d);const def=CUADRANTES[c];
  if(c==='noche-1-2'||c==='noche-1-1'){const p=N12[((diffDays(y,m,d,2027,0,1)%14)+14)%14];return c==='noche-1-2'?p:(p==='service'?'rest':'service')}
  const dow=(new Date(Date.UTC(y,m,d)).getUTCDay()+6)%7;
  if(c==='fsl')return dow<5?'service':'rest';
  const o=OVR[def.dia];if(o&&o[k])return o[k];
  const w=((Math.floor(diffDays(y,m,d,2026,11,7)/7)%6)+6)%6;return WEEK[CYCLE[(w+OFFSET[def.dia])%6]][dow]==='S'?'service':'rest'}
function baseFor(c,y,m,d){if(!c||!CUADRANTES[c])return'rest';const p=patternOf(c,y,m,d),k=key(y,m,d);
  if(c.startsWith('noche')){const nk=nextKey(y,m,d);if(festSet.has(nk))return p==='service'?(ASIG_SET[c].has(nk)?'holiday':'service'):'lf';return p}
  if(festDia.has(k)){const own=ASIG_SET[c==='fsl'?'fsl':CUADRANTES[c].dia];if(own.has(k))return'holiday';return p==='service'?'fl':'lf'}
  return p}
function base(y,m,d){return baseFor(cuadranteOn(key(y,m,d)),y,m,d)}
// Franja de preferencias (solo Noche 1-2). Rotación proyectada: 25 dic 2026 a 7 ene 2027 amarillo; 8-21 ene rojo; 22 ene-4 feb verde.
function basePref(y,m,d){const c=cuadranteOn(key(y,m,d));if(!c||!CUADRANTES[c].pref)return'none';const type=base(y,m,d);if(type!=='service'&&type!=='holiday')return'none';const ix=((Math.floor(diffDays(y,m,d,2026,11,25)/14)%3)+3)%3;return ['yellow','red','green'][ix]}
function normStatus(s){s=LEGACY[s]||s;return s==='service'||s==='rest'||s==='holiday'||s==='lf'||s==='fl'||s==='extra'||CODE_NAME[s]?s:'auto'}
function isEmpty(e){return normStatus(e.status)==='auto'&&(e.pref||'auto')==='auto'&&!e.note}
function effective(y,m,d){const k=key(y,m,d),e=state.days[k]||{},b=base(y,m,d),s=normStatus(e.status);const status=s!=='auto'?s:b;return{status,base:b,pref:e.pref&&e.pref!=='auto'?e.pref:basePref(y,m,d),note:e.note||'',changed:!!state.days[k]}}
function sigla(s){return SIGLA[s]||''}
function look(v){if(v.status===v.base)return v.status==='rest'?'rest':v.status==='holiday'?'holiday':v.status==='lf'?'lf':v.status==='fl'?'fl':'service';return VACATION.has(v.status)?'vac':'mod'}
function label(s){return({auto:'Según cuadrante base',service:'Servicio',rest:'Descanso',holiday:'Trabajo en festivo',lf:'Descanso festivo',fl:'Festivo libre',extra:'Servicio extra'})[s]||CODE_NAME[s]||s}
// Productividad: suma los días trabajados (S y TF) desde el inicio del periodo hasta hoy (incluido).
function todayKey(){const t=new Date();return key(t.getFullYear(),t.getMonth(),t.getDate())}
function workUntilToday(y,m0,m1){const lim=todayKey();let c=0;for(let m=m0;m<=m1;m++){const n=new Date(Date.UTC(y,m+1,0)).getUTCDate();for(let d=1;d<=n;d++){if(key(y,m,d)>lim)return c;{const st=effective(y,m,d).status;if(st==='service'||st==='holiday')c++}}}return c}
function show(){updateCuadranteInfo();$('monthLabel').textContent=MONTHS[month][0].toUpperCase()+MONTHS[month].slice(1)+' '+year;const cal=$('calendar');cal.replaceChildren();const offset=(new Date(Date.UTC(year,month,1)).getUTCDay()+6)%7;for(let i=0;i<offset;i++){const e=document.createElement('div');e.className='cell empty';cal.append(e)}let stats={service:0,rest:0,holiday:0,other:0};const n=new Date(Date.UTC(year,month+1,0)).getUTCDate();for(let d=1;d<=n;d++){const v=effective(year,month,d);if(v.status==='service'||v.status==='extra')stats.service++;else if(v.status==='rest'||v.status==='lf'||v.status==='fl')stats.rest++;else if(v.status==='holiday')stats.holiday++;else stats.other++;const b=document.createElement('button');b.className='cell '+look(v)+(v.changed?' changed':'');b.type='button';b.setAttribute('aria-label',`${d} de ${MONTHS[month]}: ${label(v.status)}`);const main=document.createElement('div');main.className='main';const number=document.createElement('span');number.className='num';number.textContent=d;const sig=document.createElement('span');sig.className='sig'+(sigla(v.status).length>2?' long':'');sig.textContent=sigla(v.status);main.append(number,sig);if(festSet.has(key(year,month,d))){const st=document.createElement('span');st.className='star';st.textContent='★';st.title='Festivo';main.append(st)}if(v.note){const dot=document.createElement('span');dot.className='note';dot.textContent='✎';main.append(dot)}const strip=document.createElement('div');strip.className='strip';strip.style.background=({red:'#d83a38',green:'#1b9c50',yellow:'#f5d529',none:'#dce4ec'})[v.pref]||'#dce4ec';b.append(main,strip);b.addEventListener('click',()=>edit(d));cal.append(b)}$('stats').innerHTML=`<div class="stat"><strong>${stats.service}</strong><small>Servicios</small></div><div class="stat"><strong>${stats.rest}</strong><small>Descansos</small></div><div class="stat"><strong>${stats.holiday}</strong><small>Trabajo en festivo</small></div><div class="stat prod"><strong>${workUntilToday(year,month,month)}</strong><small>Productividad mes (hasta hoy)</small></div><div class="stat prod"><strong>${workUntilToday(year,0,11)}</strong><small>Productividad ${year} (hasta hoy)</small></div>`;}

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
async function loadHistory(k){const box=$('history');box.textContent='Cargando historial…';try{const snap=await getDocs(query(histCol(),where('date','==',k)));if(selected===null||key(year,month,selected)!==k)return;const rows=[];snap.forEach(x=>{const v=x.data({serverTimestamps:'estimate'});rows.push({at:v.at&&v.at.toDate?v.at.toDate():null,v})});rows.sort((a,b)=>(b.at||0)-(a.at||0));box.replaceChildren();if(!rows.length){box.textContent='Sin cambios registrados para este día.';return}for(const {at,v} of rows){const li=document.createElement('div');li.className='hrow';const when=at?at.toLocaleString('es-ES',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}):'pendiente de subir';const st=normStatus(v.status);li.textContent=v.action==='cambio de cuadrante'?`${when} · Cambio de cuadrante a ${nombreC(v.cuadrante)}`:`${when} · ${st==='auto'?'Según cuadrante base':(sigla(st)+' – '+label(st))}${v.note?' · «'+v.note+'»':''}`;box.append(li)}}catch(err){box.textContent='No se pudo cargar el historial ('+(err.code||err)+').'}}
(function fillCodes(){const g=$('codes');for(const [n,t] of CODES){const o=document.createElement('option');o.value='c'+n;o.textContent=`${n} · ${t}`+(SIGLA['c'+n]?` (${SIGLA['c'+n]})`:'');g.append(o)}})();
$('prev').onclick=()=>{month--;if(month<0){month=11;year--}close();show()};$('next').onclick=()=>{month++;if(month>11){month=0;year++}close();show()};
// Deslizar el dedo sobre el calendario: izquierda = mes siguiente, derecha = mes anterior.
{let sx=0,sy=0,st=0;const area=$('calendar');
 area.addEventListener('touchstart',e=>{if(e.touches.length!==1)return;sx=e.touches[0].clientX;sy=e.touches[0].clientY;st=Date.now()},{passive:true});
 area.addEventListener('touchend',e=>{const t=e.changedTouches[0];if(!t||!st)return;const dx=t.clientX-sx,dy=t.clientY-sy,dt=Date.now()-st;st=0;
  if(Math.abs(dx)>50&&Math.abs(dx)>1.5*Math.abs(dy)&&dt<800){e.preventDefault();area.classList.remove('swl','swr');void area.offsetWidth;area.classList.add(dx<0?'swl':'swr');$(dx<0?'next':'prev').click()}},{passive:false});}$('close').onclick=close;
$('save').onclick=()=>{if(selected===null||!uid)return;const k=key(year,month,selected);saveDay(k,{status:$('status').value,pref:$('pref').value,note:$('note').value},'guardar');close()};
$('resetDay').onclick=()=>{if(selected===null||!uid)return;saveDay(key(year,month,selected),{status:'auto',pref:'auto',note:''},'restablecer');close()};
$('displayName').onchange=e=>{state.name=e.target.value.slice(0,60);if(uid)setDoc(doc(db,'users',uid),{name:state.name,updatedAt:serverTimestamp()},{merge:true}).catch(fail)};
$('export').onclick=()=>{const blob=new Blob([JSON.stringify({app:'noche12',version:2,cuenta:userEmail,exportedAt:new Date().toISOString(),data:state},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='mi-cuadrante-noche12.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)};
$('import').onclick=()=>$('file').click();$('file').onchange=async e=>{const file=e.target.files[0];if(!file||!uid)return;try{if(file.size>2e6)throw Error('Archivo demasiado grande');const obj=JSON.parse(await file.text());if(obj.app!=='noche12'||!obj.data||typeof obj.data.days!=='object'||Array.isArray(obj.data.days))throw Error('Formato de copia no válido');const entries=Object.entries(obj.data.days).filter(([k,v])=>/^\d{4}-\d{2}-\d{2}$/.test(k)&&v&&typeof v==='object');if(!confirm(`¿Importar ${entries.length} días de esta copia a tu cuenta? Los días que ya tengas anotados se sustituirán por los de la copia.`))return;await saveMany(entries,'importar');alert('Copia importada correctamente')}catch(err){alert('No se pudo importar: '+(err.message||err))}finally{e.target.value=''}};
$('resetAll').onclick=async()=>{if(!uid)return;const entries=Object.keys(state.days).map(k=>[k,{status:'auto',pref:'auto',note:''}]);if(!entries.length)return alert('No tienes cambios que restablecer.');if(!confirm(`¿Restablecer tus ${entries.length} días anotados al cuadrante base? Quedará registrado en el historial.`))return;try{await saveMany(entries,'restablecer todo')}catch(err){fail(err)}};
$('printBtn').onclick=()=>window.print();

// ---------- Migración de anotaciones locales (versión sin cuenta) ----------
async function migrateLocal(){try{if(localStorage.getItem(LOCAL_KEY+'-migrated'))return;const d=JSON.parse(localStorage.getItem(LOCAL_KEY)||'null');const entries=d&&d.days&&typeof d.days==='object'?Object.entries(d.days).filter(([k,v])=>/^\d{4}-\d{2}-\d{2}$/.test(k)&&v&&typeof v==='object'):[];if(!entries.length)return;if(!confirm(`En este dispositivo hay ${entries.length===1?'1 día anotado':entries.length+' días anotados'} con la versión anterior. ¿Subirlos a tu cuenta (${userEmail})?`)){localStorage.setItem(LOCAL_KEY+'-migrated','no');return}await saveMany(entries,'migrar');localStorage.setItem(LOCAL_KEY+'-migrated',uid);alert('Anotaciones subidas a tu cuenta.')}catch(err){fail(err)}}

// ---------- Cuadrante asignado y selector ----------
function fmt(k){const [y,m,d]=k.split('-');return `${d}/${m}/${y}`}
function nombreC(c){return c&&CUADRANTES[c]?CUADRANTES[c].nombre:'Sin cuadrante'}
function updateCuadranteInfo(){const today=cuadranteOn(todayKey());$('subtitle').textContent=`${nombreC(today)} · Calendario personal`;
  const n=new Date(Date.UTC(year,month+1,0)).getUTCDate();const seen=[];for(let d=1;d<=n;d++){const c=cuadranteOn(key(year,month,d));if(!seen.length||seen[seen.length-1].c!==c)seen.push({c,d})}
  $('monthCuadrante').textContent=seen.length>1?seen.map(x=>`${nombreC(x.c)} desde el ${x.d}`).join(' · '):`Cuadrante: ${nombreC(seen[0]&&seen[0].c)}`;
  const hasPref=Object.keys(CUADRANTES).some(c=>CUADRANTES[c].pref&&state.asig.some(a=>a.c===c));document.querySelectorAll('.prefleg').forEach(e=>e.classList.toggle('hide',!hasPref))}
const sel={step:1,tipo:null,c:null,forced:false};
function mondayOf(k){const [y,m,d]=k.split('-').map(Number);const t=new Date(Date.UTC(y,m-1,d));const dow=(t.getUTCDay()+6)%7;t.setUTCDate(t.getUTCDate()-dow);return t}
function openSelector(forced){sel.step=1;sel.tipo=null;sel.c=null;sel.forced=!!forced;document.body.classList.toggle('needc',sel.forced);$('selector').classList.remove('hide');$('selClose').classList.toggle('hide',sel.forced);renderSelector();$('selector').scrollIntoView({behavior:'smooth',block:'start'})}
function closeSelector(){if(sel.forced)return;$('selector').classList.add('hide')}
function chip(st,today){const e=document.createElement('span');e.className='chip2 '+(({rest:'rest',lf:'lf',fl:'fl',holiday:'holiday'})[st]||'service')+(today?' today':'');e.textContent=sigla(st);return e}
function renderSelector(){const box=$('selBody');box.replaceChildren();const h=document.createElement('p');h.className='muted';
  const steps=['Tipo','Tu cuadrante','Desde cuándo'];$('selSteps').textContent=steps.map((t,i)=>(i+1===sel.step?'● ':'○ ')+t).join('   ');
  if(sel.step===1){h.textContent='¿Qué turno tienes?';box.append(h);for(const [t,desc] of TIPOS){const b=document.createElement('button');b.className='optbtn';b.innerHTML=`<strong>${t}</strong><small>${desc}</small>`;b.onclick=()=>{sel.tipo=t;sel.step=2;renderSelector()};box.append(b)}}
  else if(sel.step===2){const tk=todayKey(),mon=mondayOf(tk);h.textContent=`Toca la fila que coincide con lo que te toca. Se muestran 2 semanas desde el lunes ${mon.getUTCDate()}/${mon.getUTCMonth()+1}/${mon.getUTCFullYear()}.`;box.append(h);
    const grid=document.createElement('div');grid.className='selgrid';const head=document.createElement('div');head.className='selrow head';head.append(document.createElement('span'));
    const days=[];for(let i=0;i<14;i++){const t=new Date(mon);t.setUTCDate(t.getUTCDate()+i);days.push([t.getUTCFullYear(),t.getUTCMonth(),t.getUTCDate()])}
    for(const [y,m,d] of days){const e=document.createElement('span');e.className='dh'+(key(y,m,d)===tk?' today':'');e.innerHTML=`${'LMXJVSD'[(new Date(Date.UTC(y,m,d)).getUTCDay()+6)%7]}<br>${d}`;head.append(e)}grid.append(head);
    for(const c of Object.keys(CUADRANTES).filter(c=>CUADRANTES[c].tipo===sel.tipo)){const row=document.createElement('button');row.className='selrow';const lab=document.createElement('span');lab.className='rl';lab.textContent=CUADRANTES[c].nombre.replace(sel.tipo+' ','')||CUADRANTES[c].nombre;row.append(lab);for(const [y,m,d] of days)row.append(chip(baseFor(c,y,m,d),key(y,m,d)===tk));row.onclick=()=>{sel.c=c;if(!state.asig.length){saveAsig(c,'2000-01-01')}else{sel.step=3;renderSelector()}};grid.append(row)}box.append(grid);box.append(backBtn())}
  else{h.textContent=`Has elegido ${CUADRANTES[sel.c].nombre}. ¿Desde qué día? Los días anteriores mantienen tu cuadrante anterior.`;box.append(h);const inp=document.createElement('input');inp.type='date';inp.id='selDate';inp.value=todayKey();box.append(inp);const ok=document.createElement('button');ok.className='primary';ok.textContent='Guardar cambio de cuadrante';ok.onclick=()=>{const v=$('selDate').value;if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return alert('Elige una fecha.');saveAsig(sel.c,v)};const a=document.createElement('div');a.className='actions';a.append(backBtn(),ok);box.append(a)}
  const hist=$('selHist');hist.replaceChildren();if(state.asig.length){const t=document.createElement('h3');t.textContent='Tus cuadrantes';hist.append(t);for(const x of state.asig){const r=document.createElement('div');r.className='hrow';r.textContent=x.desde<='2000-01-01'?`${nombreC(x.c)} (inicial)`:`${nombreC(x.c)} desde el ${fmt(x.desde)}`;hist.append(r)}}}
function backBtn(){const b=document.createElement('button');b.textContent='Atrás';b.onclick=()=>{sel.step--;renderSelector()};return b}
function saveAsig(c,desde){if(!uid)return;const a=state.asig.filter(x=>x.desde!==desde).concat([{c,desde}]).sort((x,y)=>x.desde<y.desde?-1:1);state.asig=a;sel.forced=false;document.body.classList.remove('needc');$('selector').classList.add('hide');show();
  setDoc(doc(db,'users',uid),{asignaciones:a,updatedAt:serverTimestamp()},{merge:true}).catch(fail);addDoc(histCol(),{date:desde<='2000-01-01'?todayKey():desde,action:'cambio de cuadrante',cuadrante:c,status:'auto',pref:'auto',note:'',at:serverTimestamp()}).catch(fail)}
$('changeC').onclick=()=>openSelector(false);$('selClose').onclick=closeSelector;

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
  if(unsubDays){unsubDays();unsubDays=null}if(unsubUser){unsubUser();unsubUser=null}
  $('loading').classList.add('hide');
  if(!user){uid=null;userEmail='';state.days={};state.name='';state.asig=[];close();$('selector').classList.add('hide');document.body.classList.remove('needc');$('login').classList.remove('hide');$('app').classList.add('hide');return}
  uid=user.uid;userEmail=user.email||'';$('who').textContent=userEmail;$('login').classList.add('hide');$('app').classList.remove('hide');$('password').value='';authMsg('');show();
  const uref=doc(db,'users',uid);
  unsubUser=onSnapshot(uref,s=>{const d=s.exists()?s.data():null;
    if(!d){setDoc(uref,{email:userEmail,name:'',createdAt:serverTimestamp()},{merge:true}).catch(fail);state.asig=[]}
    else{state.name=d.name||'';$('displayName').value=state.name;let a=Array.isArray(d.asignaciones)?d.asignaciones.filter(x=>x&&CUADRANTES[x.c]&&/^\d{4}-\d{2}-\d{2}$/.test(x.desde)):[];
      // Cuentas creadas con la versión anterior: tenían Noche 1-2 fijo.
      if(!a.length&&d.cuadrante&&CUADRANTES[d.cuadrante]){a=[{c:d.cuadrante,desde:'2000-01-01'}];setDoc(uref,{asignaciones:a},{merge:true}).catch(fail)}
      state.asig=a.sort((x,y)=>x.desde<y.desde?-1:1)}
    if(!state.asig.length&&$('selector').classList.contains('hide'))openSelector(true);show()},err=>console.error(err));
  unsubDays=onSnapshot(daysCol(),snap=>{const d={};snap.forEach(x=>{const v=x.data();if(!isEmpty(v))d[x.id]={status:normStatus(v.status),pref:v.pref||'auto',note:v.note||''}});state.days=d;show()},err=>alert('No se pudieron cargar tus anotaciones: '+(err.code||err)));
  migrateLocal();
});
if('serviceWorker'in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
