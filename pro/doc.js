/* Ouvrio Pro : outils partagés (lien de signature, rendu du devis). Aucune donnée n'est envoyée à un serveur : tout tient dans le lien. */
const OV={
  org:'d9e4980a-d422-4f78-8353-82f993e573d0',
  benefit:'c6587090-bee3-4985-92f3-3e792b4b318e',
  checkout:'https://buy.polar.sh/polar_cl_37H50Mf0KJtwbk8COsIdCieRmEIfVhwDHhepe3GDDsr',
  esc:s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])),
  eur:x=>(+x||0).toLocaleString('fr-FR',{style:'currency',currency:'EUR'}),
  /* sans les photos : trop lourdes pour un lien */
  json:o=>JSON.stringify(o,(k,v)=>k==='photo'?undefined:v),
  async pack(obj){const s=new Blob([OV.json(obj)]).stream().pipeThrough(new CompressionStream('deflate-raw'));const b=new Uint8Array(await new Response(s).arrayBuffer());let bin='';for(const x of b)bin+=String.fromCharCode(x);return btoa(bin).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')},
  async unpack(str){const bin=atob(str.replace(/-/g,'+').replace(/_/g,'/'));const b=Uint8Array.from(bin,c=>c.charCodeAt(0));const s=new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'));return JSON.parse(await new Response(s).text())},
  totals(d){const ht=(d.lines||[]).reduce((s,l)=>s+(+l.q||0)*(+l.p||0),0),t=d.e_franchise?0:+d.tva||0,tva=Math.round(ht*t*100)/100,ttc=ht+tva,ac=Math.round(ttc*(+d.acompte||0)*100)/100;return{ht,t,tva,ttc,ac}},
  async validate(key){const r=await fetch('https://api.polar.sh/v1/customer-portal/license-keys/validate',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({key:key.trim(),organization_id:OV.org})});if(r.status===404||r.status===422)return{ok:false,reason:'Clé introuvable. Vérifiez qu\'elle commence par OUVRIO- et qu\'il n\'y a pas d\'espace en trop.'};if(!r.ok)throw new Error('réseau '+r.status);const j=await r.json();const ok=j.status==='granted'&&(!j.expires_at||new Date(j.expires_at)>new Date());return{ok,reason:ok?'':'Cet abonnement n\'est plus actif ('+j.status+').'}},
  /* Droit de rétractation d'un client particulier (Code de la consommation, art. L221-5, L221-9, L221-10, L221-18 et L221-25).
     Textes repris des annexes aux articles R221-1 (formulaire) et R221-3 (information). */
  retCss:'.ret{margin-top:12px;border:1px solid #cfcfcf;border-radius:6px;padding:10px 12px;font-size:10.5px;color:#333}.ret p,.frm p{margin:4px 0}.ret b{color:#151515}.ck{display:inline-block;box-sizing:border-box;width:11px;height:11px;border:1.2px solid #151515;margin-right:6px;vertical-align:-1px}.ck.on{background:#151515;box-shadow:inset 0 0 0 2px #fff}.frm{margin-top:24px;border-top:1px dashed #999;padding-top:14px;font-size:11px;color:#333}.frm b{color:#151515;font-size:13px}.frm .bl{border-bottom:1px dotted #999;padding-bottom:3px;margin-top:12px}@media print{.frm{break-before:page;border:0}.ret{break-inside:avoid}.ck{print-color-adjust:exact;-webkit-print-color-adjust:exact}}',
  acompte(d,ac){return`Acompte${d.hors?'':' à la signature'} : <b>${OV.eur(ac)}</b> (${+d.acompte*100} %)${d.hors?', payable à partir du 8e jour suivant la signature':''}. Solde à la réception des travaux.`},
  pro(d){return[d.e_nom||'Votre entreprise',d.e_adr,d.e_contact].filter(Boolean).map(OV.esc).join(', ')},
  retract(d,s){if(!d.hors)return'';const req=!s?'<span class="ck"></span>':s.tot?'<span class="ck on"></span>':'';
return`<div class="ret"><p><b>Droit de rétractation (client particulier)</b></p>
<p>Vous avez le droit de vous rétracter du présent contrat sans donner de motif dans un délai de quatorze jours. Le délai de rétractation expire quatorze jours après le jour de la conclusion du contrat ou, si le contrat comprend la vente d'un bien, quatorze jours après le jour où vous-même, ou un tiers autre que le transporteur et désigné par vous, prenez physiquement possession du bien (du dernier bien s'il y en a plusieurs). Vous pouvez exercer ce droit dès la conclusion du contrat.</p>
<p>Pour exercer le droit de rétractation, vous devez nous notifier (${OV.pro(d)}) votre décision de rétractation du présent contrat au moyen d'une déclaration dénuée d'ambiguïté (par exemple, lettre envoyée par la poste ou courrier électronique). Vous pouvez utiliser le modèle de formulaire de rétractation joint, mais ce n'est pas obligatoire. Pour que le délai de rétractation soit respecté, il suffit que vous transmettiez votre communication relative à l'exercice du droit de rétractation avant l'expiration du délai de rétractation.</p>
<p>Effets de la rétractation : nous vous rembourserons tous les paiements reçus de vous sans retard excessif et, en tout état de cause, au plus tard quatorze jours à compter du jour où nous sommes informés de votre décision, par le même moyen de paiement que celui utilisé pour la transaction initiale, sauf si vous convenez expressément d'un moyen différent. Ce remboursement n'occasionnera pas de frais pour vous. Si vous avez demandé de commencer les travaux pendant le délai de rétractation, vous devrez nous payer un montant proportionnel à ce qui vous a été fourni jusqu'au moment où vous nous avez informés de votre rétractation, par rapport à l'ensemble des prestations prévues par le contrat.</p>
<p>Aucun paiement n'est demandé avant la fin d'un délai de sept jours suivant la signature.${d.e_med?` Médiateur de la consommation : ${OV.esc(d.e_med)}.`:''}</p>
<p class="req">${s&&!s.tot?'Le client n\'a pas demandé que les travaux commencent avant la fin du délai de rétractation.':req+(s?'':'(facultatif, à cocher par le client) ')+'Je demande expressément que les travaux commencent avant la fin du délai de rétractation. Je reconnais qu\'une fois le contrat entièrement exécuté, je ne disposerai plus du droit de rétractation.'}</p></div>`},
  retForm(d,date){if(!d.hors)return'';return`<div class="frm"><p><b>Formulaire de rétractation</b></p>
<p>(Veuillez compléter et renvoyer le présent formulaire uniquement si vous souhaitez vous rétracter du contrat.)</p>
<p>À l'attention de ${OV.pro(d)} :</p>
<p>Je/nous (*) vous notifie/notifions (*) par la présente ma/notre (*) rétractation du contrat portant sur la vente du bien (*)/pour la prestation de services (*) ci-dessous :</p>
<p>Devis n° ${OV.esc(d.num)} du ${OV.esc(date)}${d.objet?', '+OV.esc(d.objet):''}</p>
<p class="bl">Commandé le (*)/reçu le (*) :</p><p class="bl">Nom du (des) consommateur(s) :</p><p class="bl">Adresse du (des) consommateur(s) :</p><p class="bl">Signature du (des) consommateur(s) (uniquement en cas de notification du présent formulaire sur papier) :</p><p class="bl">Date :</p>
<p>(*) Rayez la mention inutile.</p></div>`}
};
document.head.insertAdjacentHTML('beforeend','<style>'+OV.retCss+'</style>');
