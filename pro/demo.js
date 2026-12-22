/* Démonstration de la signature client : ouvre /signer/ avec le devis en cours du visiteur, sinon un exemple.
   Utilisation : <button data-demo="origine">, après pro/doc.js. */
document.querySelectorAll('[data-demo]').forEach(b=>b.addEventListener('click',async()=>{
const from=b.dataset.demo;try{goatcounter.count({path:'evt-demo-signature-'+from,title:'demo-signature',event:true})}catch(_){}
let d=null;try{d=JSON.parse(localStorage.getItem('ouvrio-devis-v1')||'null')}catch(_){}
if(!d||!d.e_nom||!OV.totals(d).ht)d={e_nom:'Plomberie Martin (exemple)',e_metier:'Plombier-chauffagiste',e_adr:'Lyon',num:'D-'+new Date().getFullYear()+'-001',valid:'30 jours',objet:"Remplacement d'un chauffe-eau électrique 200 L",tva:'0.1',acompte:'0.3',lines:[{l:'Chauffe-eau électrique 200 L (fourniture)',q:1,u:'u',p:520},{l:'Groupe de sécurité et raccords',q:1,u:'forfait',p:65},{l:"Dépose et évacuation de l'ancien appareil",q:1,u:'forfait',p:90},{l:"Pose et mise en service",q:3,u:'h',p:55}]};
if(!d.c_nom)d.c_nom='Mme Durand (exemple)';
location.href='/signer/#'+await OV.pack({v:1,demo:1,ref:from,d,date:new Date().toLocaleDateString('fr-FR')})}));
