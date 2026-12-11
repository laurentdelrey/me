import { createHash } from "node:crypto";
import { authorized } from "../../../../lib/darkroom-auth";
import { firebaseClient, firebaseConfig } from "../../../../lib/darkroom-firebase";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers});
const validId=(s:unknown):s is string=>typeof s==="string"&&/^[a-zA-Z0-9_-]{1,80}$/.test(s);
const validHash=(s:unknown):s is string=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s);
const CHUNK=2*1024*1024, MAX_CHUNKS=1024;
type Manifest={id:string;name:string;modified:number;count:number;ratio:number;thumbs:string[];chunks:string[];bytes:number;syncId:string;deleted?:boolean};
type Doc={name:string;updateTime:string;fields?:{manifest?:{stringValue?:string}}};
function parseDoc(d:Doc){const m=JSON.parse(d.fields?.manifest?.stringValue||"null") as Manifest|null;return m?{...m,version:d.updateTime}:null}
function gate(r:Request){if(!authorized(r))return json({error:"Unlock Darkroom."},401);const origin=r.headers.get("origin");if(origin&&origin!==new URL(r.url).origin)return json({error:"Invalid origin."},403);try{if(!firebaseConfig())return json({error:"Firebase is not configured."},503)}catch{return json({error:"Firebase configuration is invalid."},503)}}
async function handle(r:Request){
 const denied=gate(r);if(denied)return denied;
 try{
 const u=new URL(r.url),op=u.searchParams.get("op")||"list",id=u.searchParams.get("id"),hash=u.searchParams.get("hash");
 const {request,collection,storage,upload}=await firebaseClient();
 if(r.method==="GET"&&op==="list"){
  const q=new URLSearchParams({pageSize:"20"});const page=u.searchParams.get("page");if(page)q.set("pageToken",page);
  const res=await request(collection+"?"+q);if(!res.ok)throw Error("Could not read Firestore");const d=await res.json();
  return json({projects:(d.documents||[]).map(parseDoc).filter(Boolean),next:d.nextPageToken||null});
 }
 if(!validId(id))return json({error:"Invalid project ID."},400);
 const doc=collection+"/"+encodeURIComponent(id);
 if(op==="chunk"&&validHash(hash)){
  if(r.method==="GET"){const res=await request(storage(id,hash)+"?alt=media");if(!res.ok)return json({error:"Project data unavailable."},res.status===404?404:502);return new Response(res.body,{headers:{...headers,"Content-Type":"application/octet-stream"}})}
  if(r.method==="PUT"){
   if(Number(r.headers.get("content-length")||0)>CHUNK)return json({error:"Chunk too large."},413);
   const bytes=await r.arrayBuffer();if(!bytes.byteLength||bytes.byteLength>CHUNK||createHash("sha256").update(Buffer.from(bytes)).digest("hex")!==hash)return json({error:"Invalid chunk."},400);
   const res=await request(upload(id,hash),{method:"POST",headers:{"Content-Type":"application/octet-stream"},body:bytes});
   if(!res.ok&&res.status!==412)throw Error("Could not store image data");return json({ok:true});
  }
 }
 if(r.method==="POST"&&(op==="commit"||op==="delete")){
  if(Number(r.headers.get("content-length")||0)>700000)return json({error:"Project metadata too large."},413);
  const data=await r.json(),base=typeof data.baseVersion==="string"?data.baseVersion:null;
  if(!validId(data.syncId))return json({error:"Invalid revision."},400);
  const existing=await request(doc);if(!existing.ok&&existing.status!==404)throw Error("Could not read project");
  const prior=existing.ok?parseDoc(await existing.json()):null;
  if(prior?.syncId===data.syncId)return json({project:prior});
  if((prior?.version||null)!==base)return json({error:"Project changed on another device. Local copy is retained.",conflict:true},409);
  let m:Manifest;
  if(op==="delete"){if(!prior)return json({ok:true});m={id,name:prior.name,modified:Date.now(),count:0,ratio:1,thumbs:[],chunks:[],bytes:0,syncId:data.syncId,deleted:true};}
  else{
   if(!Array.isArray(data.chunks)||!data.chunks.length||data.chunks.length>MAX_CHUNKS||!data.chunks.every(validHash)||!Number.isSafeInteger(data.bytes)||data.bytes<1||data.bytes>CHUNK*MAX_CHUNKS||!Number.isSafeInteger(data.count)||data.count<1||data.count>1000)return json({error:"Invalid project manifest."},400);
   const thumbs=Array.isArray(data.thumbs)?data.thumbs.filter((v:unknown):v is string=>typeof v==="string"&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v)&&v.length<=100000).slice(0,3):[];
   m={id,name:String(data.name||"Untitled project").slice(0,120),modified:Date.now(),count:data.count,ratio:typeof data.ratio==="number"&&Number.isFinite(data.ratio)?Math.max(.01,Math.min(100,data.ratio)):1,thumbs,chunks:data.chunks,bytes:data.bytes,syncId:data.syncId};
   const old=new Set(prior?.chunks||[]),missing=[...new Set<string>(m.chunks)].filter(v=>!old.has(v));
   for(let i=0;i<missing.length;i+=12){const checks=await Promise.all(missing.slice(i,i+12).map(v=>request(storage(id,v))));if(checks.some(v=>!v.ok))return json({error:"Some project data has not uploaded."},409)}
  }
  const q=new URLSearchParams();if(base)q.set("currentDocument.updateTime",base);else q.set("currentDocument.exists","false");
  const res=await request(doc+"?"+q,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({fields:{manifest:{stringValue:JSON.stringify(m)}}})});
  if(res.status===409||res.status===412)return json({error:"Project changed on another device. Local copy is retained.",conflict:true},409);
  if(!res.ok)throw Error("Could not commit Firestore project");
  return json({project:parseDoc(await res.json())});
 }
 return json({error:"Invalid request."},400);
 }catch(e){console.warn("Darkroom Firebase:",e instanceof Error?e.message:"Unknown error");return json({error:"Cloud operation failed. Local project data is retained."},502)}
}
export const GET=handle;
export const POST=handle;
export const PUT=handle;
