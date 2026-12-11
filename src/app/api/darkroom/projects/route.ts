import { createHash } from "node:crypto";
import { get, put, list, head, BlobPreconditionFailedError } from "@vercel/blob-darkroom";
import { getVercelOidcToken } from "@vercel/oidc";
import { authorized } from "../../../../lib/darkroom-auth";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
const json=(v:unknown,status=200)=>Response.json(v,{status,headers});
const validId=(v:unknown):v is string=>typeof v==="string"&&/^[a-zA-Z0-9_-]{1,80}$/.test(v);
const validHash=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const prefix="darkroom/v1/", CHUNK=2*1024*1024, MAX_CHUNKS=1024;
type Manifest={id:string;name:string;modified:number;count:number;ratio:number;thumbs:string[];chunks:string[];bytes:number;syncId:string;deleted?:boolean};
async function config(){const storeId=process.env.BLOB_STORE_ID;const expected="store_00xP4qIAxBgO0TL3";if(storeId===expected||storeId===expected.slice(6)){const oidcToken=await getVercelOidcToken();if(!oidcToken)throw Error("Vercel OIDC unavailable");return {storeId,oidcToken}}const dedicated=process.env.DARKROOM_BLOB_READ_WRITE_TOKEN||process.env.DARKROOM_READ_WRITE_TOKEN;if(dedicated)return {token:dedicated};return null}
function manifestPath(id:string){return prefix+"projects/"+id+".json"}
function chunkPath(id:string,hash:string){return prefix+"chunks/"+id+"/"+hash}
async function readManifest(path:string,auth:{storeId?:string;oidcToken?:string;token?:string}){const r=await get(path,{access:"private",...auth,useCache:false});if(!r||r.statusCode!==200||!r.stream)return null;const m=await new Response(r.stream).json() as Manifest;return {...m,version:r.blob.etag}}
async function handle(r:Request){
 if(!authorized(r))return json({error:"Unlock Darkroom."},401);
 const origin=r.headers.get("origin");if(origin&&origin!==new URL(r.url).origin)return json({error:"Invalid origin."},403);
 try{
 const auth=await config();if(!auth)return json({error:"Private cloud storage is not configured."},503);
 const u=new URL(r.url),op=u.searchParams.get("op")||"list",id=u.searchParams.get("id"),hash=u.searchParams.get("hash");
 if(r.method==="GET"&&op==="list"){
  const page=u.searchParams.get("page")||undefined;
  const result=await list({prefix:prefix+"projects/",...auth,limit:20,cursor:page});
  const projects=await Promise.all(result.blobs.map(b=>readManifest(b.pathname,auth)));
  return json({projects:projects.filter(Boolean),next:result.hasMore?result.cursor:null});
 }
 if(!validId(id))return json({error:"Invalid project ID."},400);
 if(op==="chunk"&&validHash(hash)){
  const path=chunkPath(id,hash);
  if(r.method==="GET"){const res=await get(path,{access:"private",...auth});if(!res||res.statusCode!==200||!res.stream)return json({error:"Project data unavailable."},404);return new Response(res.stream,{headers:{...headers,"Content-Type":"application/octet-stream"}})}
  if(r.method==="PUT"){
   if(Number(r.headers.get("content-length")||0)>CHUNK)return json({error:"Chunk too large."},413);
   const bytes=await r.arrayBuffer();if(!bytes.byteLength||bytes.byteLength>CHUNK||createHash("sha256").update(Buffer.from(bytes)).digest("hex")!==hash)return json({error:"Invalid chunk."},400);
   try{await put(path,Buffer.from(bytes),{access:"private",...auth,addRandomSuffix:false,allowOverwrite:false,contentType:"application/octet-stream"})}catch(e){try{const existing=await head(path,{...auth});if(existing.size!==bytes.byteLength)throw e}catch{throw e}}
   return json({ok:true});
  }
 }
 if(r.method==="POST"&&(op==="commit"||op==="delete")){
  if(Number(r.headers.get("content-length")||0)>700000)return json({error:"Project metadata too large."},413);
  const data=await r.json(),base=typeof data.baseVersion==="string"?data.baseVersion:null;
  if(!validId(data.syncId))return json({error:"Invalid revision."},400);
  const path=manifestPath(id),prior=await readManifest(path,auth);
  if(prior?.syncId===data.syncId)return json({project:prior});
  if((prior?.version||null)!==base)return json({error:"Project changed on another device. Local copy retained.",conflict:true},409);
  let m:Manifest;
  if(op==="delete"){if(!prior)return json({ok:true});m={id,name:prior.name,modified:Date.now(),count:0,ratio:1,thumbs:[],chunks:[],bytes:0,syncId:data.syncId,deleted:true}}
  else{
   if(!Array.isArray(data.chunks)||!data.chunks.length||data.chunks.length>MAX_CHUNKS||!data.chunks.every(validHash)||!Number.isSafeInteger(data.bytes)||data.bytes<1||data.bytes>CHUNK*MAX_CHUNKS||!Number.isSafeInteger(data.count)||data.count<1||data.count>1000)return json({error:"Invalid project manifest."},400);
   const thumbs=Array.isArray(data.thumbs)?data.thumbs.filter((v:unknown):v is string=>typeof v==="string"&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v)&&v.length<=100000).slice(0,3):[];
   m={id,name:String(data.name||"Untitled project").slice(0,120),modified:Date.now(),count:data.count,ratio:typeof data.ratio==="number"&&Number.isFinite(data.ratio)?Math.max(.01,Math.min(100,data.ratio)):1,thumbs,chunks:data.chunks,bytes:data.bytes,syncId:data.syncId};
   const missing=[...new Set<string>(m.chunks)].filter(v=>!prior?.chunks.includes(v));for(let i=0;i<missing.length;i+=12)await Promise.all(missing.slice(i,i+12).map(v=>head(chunkPath(id,v),{...auth})));
  }
  try{const out=await put(path,JSON.stringify(m),{access:"private",...auth,addRandomSuffix:false,allowOverwrite:!!prior,...(prior?{ifMatch:prior.version}:{}),contentType:"application/json",cacheControlMaxAge:60});return json({project:{...m,version:out.etag}})}
  catch(e){if(e instanceof BlobPreconditionFailedError||(!prior&&await readManifest(path,auth)))return json({error:"Project changed on another device. Local copy retained.",conflict:true},409);throw e}
 }
 return json({error:"Invalid request."},400);
 }catch(e){console.warn("Darkroom cloud:",e instanceof Error?e.name:"Unknown error");return json({error:"Cloud operation failed. Local project data is retained."},502)}
}
export const GET=handle;export const PUT=handle;export const POST=handle;
