const form=document.querySelector("#stickerForm");
const input=document.querySelector("#packUrl");
const statusBox=document.querySelector("#status");
const packArea=document.querySelector("#packArea");
const grid=document.querySelector("#stickerGrid");
const loadBtn=document.querySelector("#loadBtn");
let currentPack=null;
let selected=new Set();

function setStatus(message,type=""){statusBox.textContent=message;statusBox.className="status "+type;}
async function readJson(response){
  const text=await response.text();
  if(!text.trim())throw new Error("Le serveur a renvoyé une réponse vide. Vérifie Render.");
  try{return JSON.parse(text);}catch{throw new Error("Réponse serveur invalide. Consulte les journaux Render.");}
}
function validTelegramLink(value){
  try{
    const url=new URL(value);
    if(!["t.me","telegram.me","www.t.me"].includes(url.hostname))return null;
    const match=url.pathname.match(/^\/addstickers\/([A-Za-z0-9_]+)\/?$/);
    return match?match[1]:null;
  }catch{return null;}
}
form.addEventListener("submit",async event=>{
  event.preventDefault();
  const name=validTelegramLink(input.value.trim());
  if(!name){setStatus("Lien Telegram invalide. Utilise un lien t.me/addstickers/NomDuPack.","error");return;}
  loadBtn.disabled=true;loadBtn.textContent="Chargement…";packArea.classList.add("hidden");setStatus("Récupération du pack Telegram…");
  try{
    const response=await fetch(`/api/stickers/${encodeURIComponent(name)}`);
    const data=await readJson(response);
    if(!response.ok)throw new Error(data.error||"Impossible de charger le pack.");
    if(!Array.isArray(data.stickers))throw new Error("Liste de stickers manquante.");
    currentPack=data;selected=new Set(data.stickers.map((_,i)=>i));renderPack();
    setStatus("Pack chargé. Les aperçus se chargent individuellement.","success");
  }catch(error){setStatus(error.message,"error");}
  finally{loadBtn.disabled=false;loadBtn.innerHTML='Charger <span>→</span>';}
});
function renderPack(){
  document.querySelector("#packTitle").textContent=currentPack.title||currentPack.name;
  document.querySelector("#packCount").textContent=`${currentPack.stickers.length} sticker(s) disponible(s), statiques et/ou animés`;
  grid.innerHTML="";
  currentPack.stickers.forEach((sticker,index)=>{
    const label=document.createElement("label");label.className="sticker"+(selected.has(index)?" selected":"");
    const checkbox=document.createElement("input");checkbox.type="checkbox";checkbox.checked=selected.has(index);checkbox.setAttribute("aria-label",`Sélectionner le sticker ${index+1}`);
    checkbox.addEventListener("change",()=>{
      checkbox.checked?selected.add(index):selected.delete(index);
      label.classList.toggle("selected",checkbox.checked);updateCount();
    });
    const image=document.createElement("img");image.alt=`Sticker ${index+1}`;image.loading=index<12?"eager":"lazy";
    image.src=sticker.preview;
    image.onerror=()=>{image.alt="Aperçu indisponible";image.classList.add("image-error");};
    const type=document.createElement("span");type.className="sticker-type";type.textContent=sticker.format==="static"?"STATIQUE":"ANIMÉ";
    label.append(checkbox,image,type);grid.append(label);
  });
  packArea.classList.remove("hidden");updateCount();
}
function updateCount(){document.querySelector("#selectionCount").textContent=`${selected.size} / ${currentPack?.stickers.length||0} sticker(s) sélectionné(s)`;}
document.querySelector("#selectAll").addEventListener("click",()=>{
  if(!currentPack)return;
  selected=new Set(currentPack.stickers.map((_,i)=>i));renderPack();
});
document.querySelector("#downloadBtn").addEventListener("click",async()=>{
  if(!currentPack||!selected.size){setStatus("Sélectionne au moins un sticker.","error");return;}
  const button=document.querySelector("#downloadBtn");button.disabled=true;button.textContent="Conversion en cours…";
  try{
    const response=await fetch("/api/download",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({setName:currentPack.name,indices:[...selected]})});
    if(!response.ok){const data=await readJson(response);throw new Error(data.error||"Échec de conversion.");}
    const blob=await response.blob();if(!blob.size)throw new Error("Le ZIP reçu est vide.");
    const url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download=`${safeName(currentPack.title||currentPack.name)}-stickers.zip`;
    document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
    setStatus("ZIP téléchargé. Ouvre RAPPORT-CONVERSION.txt pour consulter les éventuels fichiers non convertis.","success");
  }catch(error){setStatus(error.message,"error");}
  finally{button.disabled=false;button.innerHTML='Télécharger le ZIP <span>↓</span>';}
});
function safeName(value){return value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9-_]+/gi,"-").replace(/^-|-$/g,"").slice(0,50)||"telegram-pack";}
