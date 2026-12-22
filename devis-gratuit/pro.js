/* Ouvrio Pro dans le générateur : clé de licence Polar, sans logo Ouvrio, logo perso, devis enregistrés,
   numérotation, facture / facture d'acompte, lien de signature client. Données stockées dans le navigateur. */
(function(){
const SK='ouvrio-pro',DK='ouvrio-pro-docs',LK='ouvrio-pro-logo';
const box=document.getElementById('pro');if(!box)return;
let st=JSON.parse(localStorage.getItem(SK)||'{}');st.fn=st.fn||{};st.nextF=st.nextF||1;
const save=()=>localStorage.setItem(SK,JSON.stringify(st));
const isPro=()=>!!(st.key&&st.ok);
const docs=()=>JSON.parse(localStorage.getItem(DK)||'[]');
const yr=new Date().getFullYear();
let mode='devis';
const ref=window.OVREF||'';window.OVPRO=isPro;
const checkoutUrl=()=>OV.checkout+'?locale=fr&reference_id='+encodeURIComponent('gen-'+(ref||'direct'));

function offer(){box.innerHTML=`<p><b>Ouvrio Pro : vos devis et factures sans logo Ouvrio, à votre nom.</b></p>
<ul class="src" style="margin:0 0 12px;padding-left:18px"><li>Votre logo, sans mention Ouvrio sur le PDF</li><li>Devis enregistrés et numérotés automatiquement</li><li>Devis → facture ou facture d'acompte en 1 clic</li><li>Lien « Bon pour accord » : le client signe sur son téléphone, voit votre RIB pour l'acompte</li></ul>
<a class="btn" style="background:#e0b083;color:#0b0b0c;font-weight:700" href="${checkoutUrl()}" rel="noopener">Activer Pro : 1 € le 1er mois jusqu’au 31/12</a> <button type="button" class="btn gh" id="pdemo">Essayer la signature client</button>
<p class="src" style="margin:8px 0 12px">Puis 19 € TTC/mois, sans engagement, résiliable en 1 clic. Paiement sécurisé par Polar. Vous recevez votre clé tout de suite.</p>
<details><summary class="src" style="cursor:pointer">J'ai déjà ma clé Ouvrio Pro</summary><div style="display:flex;gap:8px;margin-top:8px"><input id="pkey" placeholder="OUVRIO-XXXX-XXXX" style="margin:0"><button type="button" class="btn" id="pgo">Activer</button></div><p class="src" id="pmsg" style="margin-top:6px"></p></details>`;
document.getElementById('pgo').onclick=activate;document.getElementById('pdemo').onclick=demoSign}

async function activate(){const k=document.getElementById('pkey').value.trim(),m=document.getElementById('pmsg');if(!k){m.textContent='Collez votre clé.';return}m.textContent='Vérification…';
try{const r=await OV.validate(k);if(!r.ok){m.textContent=r.reason;return}st.key=k;st.ok=true;st.at=Date.now();save();ui();post()}catch(_){m.textContent='Pas de connexion pour vérifier la clé. Réessayez dans un instant.'}}

function ui(){if(!isPro())return offer();
const list=docs();
box.innerHTML=`<p style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><b>Ouvrio Pro ✓</b><span class="src">Document : <select id="pmode" style="display:inline-block;width:auto;padding:4px 8px;margin:0"><option value="devis">Devis</option><option value="facture">Facture</option><option value="acompte">Facture d'acompte</option></select></span></p>
<p><button type="button" class="btn" id="psave">Enregistrer</button><button type="button" class="btn gh" id="pnew">Nouveau devis</button><button type="button" class="btn gh" id="psign">Lien de signature client</button></p>
<div id="plink"></div>
<details${list.length?' open':''}><summary class="src" style="cursor:pointer">Mes devis enregistrés (${list.length})</summary><div id="plist" style="margin-top:8px">${list.length?list.map((x,i)=>`<div style="display:flex;gap:8px;align-items:center;border-bottom:1px solid var(--line);padding:6px 0;font-size:14px"><span style="flex:1">${OV.esc(x.num)} · ${OV.esc(x.client||'client ?')} · ${OV.eur(x.ttc)}${x.signed?' · <b style="color:#7fd18b">signé</b>':''}</span><button type="button" class="btn gh" data-open="${i}" style="padding:5px 12px;margin:0">Ouvrir</button><button type="button" class="x" data-del="${i}" aria-label="Supprimer">×</button></div>`).join(''):'<p class="src">Aucun pour l\'instant : cliquez sur Enregistrer.</p>'}</div></details>
<details><summary class="src" style="cursor:pointer">Réglages : logo, RIB</summary><div style="margin-top:8px">
<label>Logo (PNG/JPG)<input type="file" id="plogo" accept="image/*"></label>${localStorage.getItem(LK)?'<p><button type="button" class="btn gh" id="plogox" style="padding:5px 12px">Retirer le logo</button></p>':''}
<label>IBAN pour les acomptes et factures<input id="piban" value="${OV.esc(st.iban||'')}" placeholder="FR76 …"></label>
<label>BIC<input id="pbic" value="${OV.esc(st.bic||'')}"></label>
<p class="src">Clé : ${OV.esc(st.key.slice(0,10))}… · <a href="https://polar.sh/ouvrio/portal" target="_blank" rel="noopener">gérer mon abonnement</a></p></div></details>`;
const pm=document.getElementById('pmode');pm.value=mode;pm.onchange=()=>{mode=pm.value;if(mode!=='devis')fnum();post()};
document.getElementById('psave').onclick=()=>{store();ui();flash('Devis enregistré ✓')};
document.getElementById('pnew').onclick=newDoc;
document.getElementById('psign').onclick=signLink;
box.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>openDoc(docs()[+b.dataset.open]));
box.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{const l=docs();if(!confirmDel(l[+b.dataset.del]))return;l.splice(+b.dataset.del,1);localStorage.setItem(DK,JSON.stringify(l));ui()});
document.getElementById('plogo').onchange=ev=>{const fl=ev.target.files[0];if(!fl)return;const im=new Image();im.onload=()=>{const c=document.createElement('canvas'),s=Math.min(1,360/im.width,160/im.height);c.width=im.width*s;c.height=im.height*s;c.getContext('2d').drawImage(im,0,0,c.width,c.height);localStorage.setItem(LK,c.toDataURL('image/png'));ui();post()};im.src=URL.createObjectURL(fl)};
const lx=document.getElementById('plogox');if(lx)lx.onclick=()=>{localStorage.removeItem(LK);ui();post()};
document.getElementById('piban').oninput=ev=>{st.iban=ev.target.value;save();post()};
document.getElementById('pbic').oninput=ev=>{st.bic=ev.target.value;save();post()};
}
const confirmDel=x=>x&&window.confirm('Supprimer le devis '+x.num+' de ce navigateur ?');
function flash(t){const l=document.getElementById('plink');if(l){l.innerHTML=`<p class="src" style="color:#7fd18b">${t}</p>`;setTimeout(()=>{if(l.textContent===t)l.innerHTML=''},2500)}}
function store(extra){const d=data(),T=OV.totals(d),l=docs();const i=l.findIndex(x=>x.num===d.num);const prev=i>=0?l[i]:{};const rec={...prev,num:d.num,client:d.c_nom,ttc:T.ttc,at:Date.now(),d,...(extra||{})};if(i>=0)l[i]=rec;else l.unshift(rec);const a=l.slice(0,300);/* mémoire du navigateur limitée : photos gardées sur les 20 derniers devis */a.forEach((x,k)=>{if(k>=20)a[k]=JSON.parse(OV.json(x))});try{localStorage.setItem(DK,JSON.stringify(a))}catch(_){localStorage.setItem(DK,OV.json(a))}}
function setForm(d){d={hors:false,...d};for(const[k,v]of Object.entries(d)){if(k==='lines')continue;const el=f.elements[k];if(!el||!el.name)continue;if(el.type==='checkbox')el.checked=!!v;else el.value=v}[...L.children].forEach(r=>r.remove());(d.lines||[]).forEach(addLine);render()}
function openDoc(x){if(!x)return;mode='devis';setForm(x.d);ui();window.scrollTo({top:0,behavior:'smooth'})}
function nextNum(){let max=0;for(const n of[...docs().map(x=>x.num),f.num.value]){const m=String(n||'').match(/(\d+)$/);if(m&&String(n).length-m[1].length<12)max=Math.max(max,+m[1]%100000)}const pre=(String(f.num.value).match(/^(.*?)\d+$/)||[0,'D-'+yr+'-'])[1];return pre+String(max+1).padStart(3,'0')}
function newDoc(){store();const keep={};for(const k of['e_nom','e_metier','e_adr','e_siret','e_contact','e_ass','e_franchise','tva','acompte','valid','hors','e_med'])keep[k]=f.elements[k].type==='checkbox'?f.elements[k].checked:f.elements[k].value;
for(const k of['c_nom','c_contact','c_adr','objet','debut'])f.elements[k].value='';Object.assign(keep,{num:nextNum(),lines:[{l:'',q:1,u:'u',p:''}]});mode='devis';setForm(keep);ui()}
function fnum(){const k=f.num.value+'|'+mode;if(!st.fn[k]){st.fn[k]='F-'+yr+'-'+String(st.nextF++).padStart(3,'0');save()}return st.fn[k]}

async function signLink(){const d=data();store();const T=OV.totals(d);
const payload={v:1,d,iban:st.iban||'',bic:st.bic||'',date:new Date().toLocaleDateString('fr-FR')};
const url='https://ouvrio.github.io/signer/#'+await OV.pack(payload);
const txt=`Bonjour${d.c_nom?' '+d.c_nom:''}, voici le devis n° ${d.num} (${OV.eur(T.ttc)} TTC). Vous pouvez le lire et le signer en ligne (« Bon pour accord ») ici : `;
const tel=String(d.c_contact||'').replace(/[^\d+]/g,'').replace(/^0(\d{9})$/,'33$1').replace(/^\+/,'');
const mail=(String(d.c_contact||'').match(/[\w.+-]+@[\w-]+\.[\w.-]+/)||[''])[0];
document.getElementById('plink').innerHTML=`<p class="src" style="margin:4px 0 8px">Envoyez ce lien au client : il lit le devis, signe au doigt et voit le montant de l'acompte${st.iban?' avec votre RIB':' (ajoutez votre IBAN dans Réglages pour qu\'il le voie)'}. Il vous renvoie ensuite le devis signé en 1 clic.${d.lines.some(l=>l.photo)?' Les photos sont dans le PDF, pas dans ce lien : envoyez aussi le PDF.':''}${d.hors?'':' <b>Client particulier ?</b> Cochez « Client particulier » dans le devis avant d\'envoyer le lien, pour l\'informer de ses 14 jours de rétractation.'}</p>
<a class="btn" target="_blank" rel="noopener" href="https://wa.me/${/^\d{10,15}$/.test(tel)?tel:''}?text=${encodeURIComponent(txt+url)}">WhatsApp</a><a class="btn gh" href="mailto:${mail}?subject=${encodeURIComponent('Devis n° '+d.num)}&body=${encodeURIComponent(txt+'\n'+url+'\n')}">Email</a><button type="button" class="btn gh" id="pcp">Copier le lien</button><a class="btn gh" target="_blank" rel="noopener" href="${url}">Voir</a>`;
document.getElementById('pcp').onclick=async ev=>{try{await navigator.clipboard.writeText(url);ev.target.textContent='Lien copié ✓'}catch(_){prompt('Copiez ce lien :',url)}}}

let busy=false;
function post(){if(!isPro()){return}busy=true;try{
const foot=P.querySelector('.foot');if(foot)foot.remove();
const logo=localStorage.getItem(LK),hd=P.querySelector('.hd>div');if(logo&&hd&&!P.querySelector('.plogo'))hd.insertAdjacentHTML('afterbegin',`<img class="plogo" src="${logo}" alt="" style="max-width:150px;max-height:70px;display:block;margin-bottom:8px">`);
const pay=st.iban?`Règlement par virement : IBAN ${OV.esc(st.iban)}${st.bic?' · BIC '+OV.esc(st.bic):''}. `:'';
if(mode!=='devis'){const d=data(),T=OV.totals(d),n=fnum(),h=P.querySelector('h3'),today=new Date().toLocaleDateString('fr-FR');
 const info=h&&h.nextElementSibling;
 if(h)h.textContent=(mode==='acompte'?"Facture d'acompte n° ":'Facture n° ')+n;
 if(info)info.innerHTML=`Date de facture : ${today} · Selon devis n° ${OV.esc(d.num)} accepté${d.debut?' · Travaux : '+OV.esc(d.debut):''}`;
 P.querySelectorAll('.sig,.ret,.frm,.ph').forEach(x=>x.remove());
 const sm=P.querySelector('.sm');if(sm)sm.innerHTML=sm.innerHTML.replace('Devis gratuit.','')+` ${pay}Paiement à réception de facture. Pas d'escompte pour paiement anticipé.`;
 const tabs=P.querySelectorAll('table');const acd=P.querySelector('.ac');
 if(mode==='acompte'&&tabs.length===2){const ttc=T.ac,ht=Math.round(ttc/(1+T.t)*100)/100,tv=Math.round((ttc-ht)*100)/100;
  tabs[0].outerHTML=`<table><thead><tr><th>Désignation</th><th class="n">Total HT</th></tr></thead><tbody><tr><td>Acompte de ${(+d.acompte*100)||0} % sur le devis n° ${OV.esc(d.num)} (${OV.esc(d.objet)||'travaux'}), montant total ${OV.eur(T.ttc)} TTC</td><td class="n">${OV.eur(ht)}</td></tr></tbody></table>`;
  P.querySelectorAll('table')[1].outerHTML=`<table class="tot" style="width:55%;margin-left:auto"><tr><td>Total HT</td><td class="n">${OV.eur(ht)}</td></tr><tr><td>${d.e_franchise?'TVA non applicable, art. 293 B du CGI':'TVA '+(T.t*100).toLocaleString('fr-FR')+' %'}</td><td class="n">${OV.eur(tv)}</td></tr><tr><td>Acompte TTC à régler</td><td class="n">${OV.eur(ttc)}</td></tr></table>`;
  if(acd)acd.remove()}
 else if(mode==='facture'&&acd){acd.innerHTML=T.ac?`Acompte déjà facturé (${(+d.acompte*100)} %) : ${OV.eur(T.ac)} · <b>Reste à payer : ${OV.eur(T.ttc-T.ac)}</b>`:''}
}else if(pay){const sm=P.querySelector('.sm');if(sm)sm.insertAdjacentHTML('beforeend',' '+pay)}
}finally{obs.takeRecords();busy=false}}
const obs=new MutationObserver(()=>{if(!busy)post()});obs.observe(P,{childList:true});
const pdfB=document.getElementById('pdf');pdfB.addEventListener('click',()=>{if(isPro())store()},true);
/* revalidation discrète : une fois par jour, tolère l'absence de réseau */
if(st.key&&(!st.at||Date.now()-st.at>864e5))OV.validate(st.key).then(r=>{st.ok=r.ok;st.at=Date.now();save();ui();post()}).catch(()=>{});
const urlKey=decodeURIComponent((location.hash.match(/cle=([^&]+)/)||[])[1]||'');if(urlKey)history.replaceState(null,'',location.pathname+location.search+'#pro');
ui();post();
if(urlKey&&!isPro()){const d=box.querySelector('details');if(d){d.open=true;document.getElementById('pkey').value=urlKey;activate()}}
if(location.hash==='#pro')box.scrollIntoView({block:'center'});
})();
