const express=require("express");
const path=require("path"),fs=require("fs"),os=require("os");
const {promisify}=require("util"),{execFile}=require("child_process");
const archiver=require("archiver"),axios=require("axios");
const TGS=require("@boobablopars/tgs-to"),ffmpegPath=require("ffmpeg-static");
const execFileAsync=promisify(execFile),app=express(),PORT=process.env.PORT||3000,TOKEN=process.env.TELEGRAM_BOT_TOKEN;
app.use(express.json({limit:"1mb"}));app.use(express.static(__dirname));
const cache=new Map();
const api=axios.create({baseURL:`https://api.telegram.org/bot${TOKEN||""}`,timeout:30000});
const fileUrl=p=>`https://api.telegram.org/file/bot${TOKEN}/${p}`;

async function getSet(name){
 if(cache.has(name))return cache.get(name);
 const r=await api.get("/getStickerSet",{params:{name}}),s=r.data.result;
 const data={name:s.name,title:s.title,stickers:s.stickers.map(x=>({file_id:x.file_id,format:x.is_animated?"animated":x.is_video?"video":"static"}))};
 cache.set(name,data);return data;
}
async function getTelegramFile(id,dest){
 const meta=await api.get("/getFile",{params:{file_id:id}}),filePath=meta.data.result.file_path;
 const r=await axios.get(fileUrl(filePath),{responseType:"arraybuffer",timeout:60000});
 await fs.promises.writeFile(dest,Buffer.from(r.data));return filePath;
}
async function runFfmpeg(input,output,fps,quality){
 if(!ffmpegPath)throw new Error("FFmpeg n'est pas disponible sur ce serveur.");
 const vf=`fps=${fps},scale=512:512:force_original_aspect_ratio=decrease:flags=lanczos,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000`;
 await execFileAsync(ffmpegPath,["-y","-i",input,"-an","-vf",vf,"-vcodec","libwebp_anim","-loop","0","-lossless","0","-q:v",String(quality),"-compression_level","6","-preset","default",output],{timeout:180000,maxBuffer:16*1024*1024});
}
async function animatedWebp(source,dir,limit){
 const out=path.join(dir,`anim-${Date.now()}-${Math.random().toString(16).slice(2)}.webp`);
 const settings=limit?[[20,65],[18,55],[15,45],[12,35],[10,25],[8,18]]:[[20,65]];
 for(const [fps,q] of settings){
  await runFfmpeg(source,out,fps,q);
  const data=await fs.promises.readFile(out);
  if(!limit||data.length<=512000)return data;
 }
 throw new Error("Animation supérieure à 500 Ko après compression. Original conservé dans le rapport, mais non importable telle quelle dans WhatsApp.");
}
async function convertSticker(sticker,dir,forWhatsApp=false){
 const ext=sticker.format==="animated"?".tgs":sticker.format==="video"?".webm":".webp";
 const input=path.join(dir,`source-${Date.now()}-${Math.random().toString(16).slice(2)}${ext}`);
 const remotePath=await getTelegramFile(sticker.file_id,input);
 if(sticker.format==="static"){
  const data=await fs.promises.readFile(input);
  if(data.length>512000)throw new Error("Sticker statique supérieur à 500 Ko.");
  return {data,format:"static"};
 }
 let source=input;
 if(sticker.format==="animated"){
  source=input+".webp";
  const converter=new TGS(input);
  await converter.convertToWebp(source);
 }else if(sticker.format!=="video")throw new Error("Format Telegram inconnu.");
 const data=await animatedWebp(source,dir,forWhatsApp);
 if(forWhatsApp&&data.length>512000)throw new Error("Fichier animé trop lourd pour WhatsApp.");
 return {data,format:"animated",original:input,remotePath};
}
app.get("/api/stickers/:name",async(req,res)=>{
 if(!TOKEN)return res.status(503).json({error:"Ajoute TELEGRAM_BOT_TOKEN dans les variables d'environnement Render."});
 try{
  const name=req.params.name;
  if(!/^[A-Za-z0-9_]{1,64}$/.test(name))return res.status(400).json({error:"Nom de pack invalide."});
  const set=await getSet(name);
  res.json({name:set.name,title:set.title,stickers:set.stickers.map((s,i)=>({preview:`/api/preview/${encodeURIComponent(name)}/${i}`,format:s.format}))});
 }catch(e){console.error("getStickerSet:",e.message);res.status(400).json({error:e.response?.data?.description||e.message||"Erreur Telegram."});}
});
app.get("/api/preview/:name/:index",async(req,res)=>{
 if(!TOKEN)return res.status(503).end();
 const dir=await fs.promises.mkdtemp(path.join(os.tmpdir(),"stickerhex-"));
 try{
  const set=await getSet(req.params.name),i=Number(req.params.index);
  if(!Number.isInteger(i)||i<0||i>=set.stickers.length)return res.status(404).end();
  const result=await convertSticker(set.stickers[i],dir,false);
  res.setHeader("Content-Type","image/webp");res.setHeader("Cache-Control","public, max-age=1800");res.send(result.data);
 }catch(e){console.error("Preview error:",e.response?.data?.description||e.stack||e.message);res.status(415).json({error:e.message||"Aperçu indisponible."});}
 finally{fs.promises.rm(dir,{recursive:true,force:true}).catch(()=>{});}
});
app.post("/api/download",async(req,res)=>{
 if(!TOKEN)return res.status(503).json({error:"Serveur Telegram non configuré."});
 const dir=await fs.promises.mkdtemp(path.join(os.tmpdir(),"stickerhex-"));
 try{
  const {setName,indices}=req.body||{};
  if(typeof setName!=="string"||!Array.isArray(indices)||indices.length<1||indices.length>120)return res.status(400).json({error:"Sélection invalide (1 à 120 stickers)."});
  const set=await getSet(setName),ids=[...new Set(indices)];
  if(ids.some(i=>!Number.isInteger(i)||i<0||i>=set.stickers.length))return res.status(400).json({error:"Index de sticker invalide."});
  const converted=[],warnings=[];let stat=0,anim=0;
  for(const i of ids){
   try{
    const item=await convertSticker(set.stickers[i],dir,true);
    converted.push({index:i,...item});
   }catch(e){
    warnings.push(`Sticker ${i+1} (${set.stickers[i].format}) : ${e.message}`);
   }
  }
  if(!converted.length)return res.status(422).json({error:"Aucun sticker n'a pu être converti.",details:warnings.slice(0,8)});
  const zip=archiver("zip",{zlib:{level:5}});
  res.setHeader("Content-Type","application/zip");
  res.setHeader("Content-Disposition",`attachment; filename="${setName}-stickers-whatsapp.zip"`);
  zip.on("error",e=>{console.error("ZIP:",e);if(!res.headersSent)res.status(500).end();else res.destroy(e);});
  zip.pipe(res);
  for(const item of converted){
   if(item.format==="static"){stat++;zip.append(item.data,{name:`Stickers statiques/${String(stat).padStart(3,"0")}.webp`});}
   else{anim++;zip.append(item.data,{name:`Stickers animes/${String(anim).padStart(3,"0")}.webp`});}
  }
  zip.append(["STICKER-HEX — Rapport de conversion",`Statiques convertis : ${stat}`,`Animés convertis : ${anim}`,`Non convertis : ${warnings.length}`,"",...warnings].join("\n"),{name:"RAPPORT-CONVERSION.txt"});
  await zip.finalize();
 }catch(e){
  console.error("Download:",e.stack||e.message);
  if(!res.headersSent)res.status(400).json({error:e.response?.data?.description||e.message||"Erreur de conversion."});
  else res.destroy(e);
 }finally{fs.promises.rm(dir,{recursive:true,force:true}).catch(()=>{});}
});
app.get("/api/health",(req,res)=>res.json({status:"ok",telegramConfigured:Boolean(TOKEN),animatedFormats:["TGS","WebM"]}));
app.get("*",(req,res)=>res.sendFile(path.join(__dirname,"index.html")));
app.listen(PORT,()=>console.log(`STICKER-HEX écoute sur le port ${PORT}`));
