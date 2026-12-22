/* Ouvrio : fabrique un vrai fichier PDF (texte sélectionnable) à partir de l'aperçu du document.
   Tout se passe dans le navigateur. Les bibliothèques ne sont chargées qu'au premier besoin. */
const OVPDF=(function(){
const BASE=new URL('lib/',document.currentScript.src).href;
let ready=null;
function script(u){return new Promise((ok,ko)=>{const s=document.createElement('script');s.src=u;s.onload=ok;s.onerror=()=>ko(new Error('chargement '+u));document.head.appendChild(s)})}
async function font(n){const r=await fetch(BASE+n);if(!r.ok)throw new Error('police '+r.status);const b=new Uint8Array(await r.arrayBuffer());let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode.apply(null,b.subarray(i,i+8192));return btoa(s)}
function load(){return ready||(ready=Promise.all([script(BASE+'jspdf.umd.min.js'),font('sans-Regular.ttf'),font('sans-Bold.ttf')]).then(r=>({r:r[1],b:r[2]})).catch(e=>{ready=null;throw e}))}
const clean=s=>String(s||'').replace(/[\u00a0\u202f\u2009]/g,' ').replace(/[ \t\r\n]+/g,' ').trim();
/* lignes de texte d'un élément, en respectant les <br> */
function lines(el){const c=el.cloneNode(true);c.querySelectorAll('br').forEach(b=>b.replaceWith('\u0001'));c.querySelectorAll('img,svg').forEach(x=>x.remove());return c.textContent.split('\u0001').map(clean).filter(Boolean)}

async function make(paper){
const F=await load();const doc=new window.jspdf.jsPDF({unit:'pt',format:'a4',compress:true});
doc.addFileToVFS('r.ttf',F.r);doc.addFont('r.ttf','S','normal');doc.addFileToVFS('b.ttf',F.b);doc.addFont('b.ttf','S','bold');
const W=595.28,H=841.89,M=42,CW=W-2*M,BOT=H-M;let y=M;
const set=(size,bold,col)=>{doc.setFont('S',bold?'bold':'normal');doc.setFontSize(size);doc.setTextColor(col||'#151515')};
const room=h=>{if(y+h>BOT){doc.addPage();y=M}};
/* écrit un paragraphe et renvoie l'ordonnée suivante */
function para(t,x,w,size,bold,col,lh,yy){set(size,bold,col);const L=doc.splitTextToSize(t,w);for(const l of L){doc.text(l,x,yy+size);yy+=lh}return yy}
function flow(t,size,bold,col,lh){set(size,bold,col);for(const l of doc.splitTextToSize(t,CW)){room(lh);set(size,bold,col);doc.text(l,M,y+size);y+=lh}}
function image(im,x,yy,mw,mh){const w=im.naturalWidth||mw,h=im.naturalHeight||mh,s=Math.min(mw/w,mh/h);doc.addImage(im.src,/^data:image\/jpe?g/.test(im.src)?'JPEG':'PNG',x,yy,w*s,h*s);return h*s}
function header(el){let end=y;[...el.children].forEach((c,i)=>{const x=M+i*(CW*.54),w=CW*(i?.46:.5);let yy=y;const im=c.querySelector('img');if(im)yy+=image(im,x,yy,130,60)+8;lines(c).forEach((l,k)=>{yy=para(l,x,w,k?9.5:11.5,!k,'#151515',k?13:16,yy)});end=Math.max(end,yy)});y=end+14}
function table(el){
const head=[...el.querySelectorAll('thead th')],rows=[...el.querySelectorAll('tbody tr')],n=head.length;
const P=n===5?[.44,.09,.11,.17,.19]:n===2?[.74,.26]:head.map(()=>1/n),X=[];P.reduce((s,p,i)=>(X[i]=s,s+p*CW),M);
const right=head.map(h=>h.classList.contains('n'));
const cell=(t,i,yy,size,bold,col)=>{set(size,bold,col);if(right[i])doc.text(t,X[i]+P[i]*CW-6,yy+size,{align:'right'});else doc.text(t,X[i]+6,yy+size)};
const top=()=>{doc.setFillColor('#151515');doc.rect(M,y,CW,21,'F');head.forEach((h,i)=>cell(clean(h.textContent),i,y+6,9,true,'#ffffff'));y+=21};
room(60);y+=8;top();
for(const r of rows){const T=[...r.children].map(c=>clean(c.textContent));set(9.5);const L=doc.splitTextToSize(T[0]||' ',P[0]*CW-12),im=r.querySelector('img'),hi=im&&im.naturalWidth?im.naturalHeight*Math.min(96/im.naturalWidth,72/im.naturalHeight)+5:0,h=hi+L.length*12.5+10;
if(y+h>BOT){doc.addPage();y=M;top()}
if(hi)image(im,X[0]+6,y+5,96,72);L.forEach((l,k)=>cell(l,0,y+5+hi+k*12.5,9.5));T.slice(1).forEach((t,i)=>cell(t,i+1,y+5,9.5));y+=h;doc.setDrawColor('#e0e0e0');doc.setLineWidth(.6);doc.line(M,y,M+CW,y)}
y+=8}
function totals(el){const rows=[...el.querySelectorAll('tr')],w=CW*.56,x=M+CW-w;const wrap=rows.map(r=>{set(10);return doc.splitTextToSize(clean(r.children[0].textContent),w*.62)});
room(wrap.reduce((s,l)=>s+l.length*13+4,12));
rows.forEach((r,i)=>{const last=i===rows.length-1,s=last?12:10;if(last){doc.setDrawColor('#151515');doc.setLineWidth(.8);doc.line(x,y,M+CW,y);y+=4}
set(s,last);wrap[i].forEach((l,k)=>doc.text(l,x+4,y+s+k*13));doc.text(clean(r.children[1].textContent),M+CW-6,y+s,{align:'right'});y+=wrap[i].length*13+(last?6:4)});y+=6}
function sign(el){const bw=CW*.48,im=el.querySelector('img'),bh=im?104:72;room(bh+16);y+=10;
[...el.children].forEach((c,i)=>{const x=M+i*(CW-bw);doc.setDrawColor('#b5b5b5');doc.setLineWidth(.7);doc.setLineDashPattern([3,2],0);doc.rect(x,y,bw,bh);doc.setLineDashPattern([],0);
const sp=c.querySelector('span'),k=c.cloneNode(true);k.querySelectorAll('span,img').forEach(z=>z.remove());let yy=para(clean(k.textContent),x+8,bw-16,8.5,false,'#151515',11,y+6);
const g=c.querySelector('img');if(g)yy+=image(g,x+8,yy+2,120,40)+4;if(sp)lines(sp).forEach(l=>{yy=para(l,x+8,bw-16,8,false,'#444444',10.5,yy)})});y+=bh+6}
function foot(el){room(54);y+=8;const p=el.querySelector('path');let x=M+CW/2-120;
if(p){doc.setFillColor('#151515');/* un seul rectangle par suite de modules, pour un QR net */
const S=[...p.getAttribute('d').matchAll(/M(\d+) (\d+)h1/g)].map(a=>[+a[1],+a[2]]);let i=0;const u=44/33;while(i<S.length){let n=1;while(i+n<S.length&&S[i+n][1]===S[i][1]&&S[i+n][0]===S[i][0]+n)n++;doc.rect(x+S[i][0]*u,y+S[i][1]*u,n*u+.05,u+.05,'F');i+=n}}
let yy=y+4;lines(el).forEach((l,k)=>{yy=para(l,x+56,240,k?8:9.5,!k,k?'#777777':'#151515',12,yy)});y+=48}
/* information sur la rétractation : encadré, avec la case de demande de début anticipé */
function retract(el){y+=6;[...el.children].forEach((p,i)=>{const t=clean(p.textContent),ck=p.querySelector('.ck'),x=ck?13:0;set(i?7.8:9,!i);const L=doc.splitTextToSize(t,CW-x);
if(ck)room(L.length*10.4+4);if(ck){doc.setDrawColor('#151515');doc.setLineWidth(.8);doc.rect(M+.5,y+1.5,7.5,7.5);if(ck.classList.contains('on')){doc.setFillColor('#151515');doc.rect(M+2.2,y+3.2,4.1,4.1,'F')}}
for(const l of L){room(10.4);set(i?7.8:9,!i,i?'#333333':'#151515');doc.text(l,M+x,y+(i?7.8:9));y+=i?10.4:13}y+=3})}
/* formulaire de rétractation : page à part, que le client peut détacher */
function form(el){doc.addPage();y=M;[...el.children].forEach((p,i)=>{const bl=p.classList.contains('bl');if(bl)y+=12;flow(clean(p.textContent),i?10:15,!i,i?'#333333':'#151515',i?14:22);
if(bl){y+=16;doc.setDrawColor('#999999');doc.setLineWidth(.6);doc.line(M,y,M+CW,y)}y+=7})}
for(const c of paper.children){
if(c.matches('.hd'))header(c);
else if(c.matches('h3')){room(40);flow(clean(c.textContent),16,true,'#151515',22)}
else if(c.matches('table.tot'))totals(c);
else if(c.matches('table'))table(c);
else if(c.matches('.sig'))sign(c);
else if(c.matches('.foot'))foot(c);
else if(c.matches('.ret'))retract(c);
else if(c.matches('.frm'))form(c);
else if(c.matches('.sm')){y+=5;flow(clean(c.textContent),7.8,false,'#555555',10.4)}
else{const t=lines(c);t.forEach(l=>flow(l,10,false,'#151515',14))}}
const n=doc.getNumberOfPages();if(n>1)for(let i=1;i<=n;i++){doc.setPage(i);set(8,false,'#777777');doc.text(i+' / '+n,W-M,H-18,{align:'right'})}
return doc.output('blob')}

const name=s=>clean(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\w.-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80)||'devis';
function save(blob,file){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=file;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)}
function canShare(blob,file){try{return matchMedia('(pointer:coarse)').matches&&!!navigator.canShare&&navigator.canShare({files:[new File([blob],file,{type:'application/pdf'})]})}catch(_){return false}}
function share(blob,file,title){return navigator.share({files:[new File([blob],file,{type:'application/pdf'})],title:title}).catch(()=>{})}
return{load,make,save,share,canShare,name}
})();
