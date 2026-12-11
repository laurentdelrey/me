import { put, get, list, del, head } from "@vercel/blob-darkroom";
import { randomUUID } from "node:crypto";
import { getVercelOidcToken } from "@vercel/oidc";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=30;
export async function GET(){
 if(process.env.VERCEL_ENV!=="preview")return new Response(null,{status:404});
 const configured=process.env.BLOB_STORE_ID;
 const expected="store_00xP4qIAxBgO0TL3";
 if(configured!==expected&&configured!==expected.slice(6))return Response.json({ok:false,step:"store configuration",configured:!!configured,matches:false},{status:503});
 const path="darkroom-smoke/"+randomUUID()+".txt";
 const payload="Darkroom private storage smoke test";
 let step="OIDC",created=false;let auth:{storeId:string;oidcToken:string}|undefined;
 try{
  const oidcToken=await getVercelOidcToken();
  if(!oidcToken)throw Error("Missing OIDC");
  auth={storeId:configured,oidcToken};
  step="list";const before=await list({prefix:"darkroom/v1/projects/",limit:1,...auth});
  step="put";const out=await put(path,payload,{access:"private",...auth,addRandomSuffix:false,allowOverwrite:false,contentType:"text/plain"});created=true;
  step="head";const info=await head(path,auth);
  step="get";const read=await get(path,{access:"private",...auth,useCache:false});
  if(!read||read.statusCode!==200||!read.stream||await new Response(read.stream).text()!==payload)throw Error("Readback mismatch");
  step="delete";await del(path,auth);created=false;
  return Response.json({ok:true,readback:true,private:true,bytes:info.size,existingManifestCountAtLeast:before.blobs.length,cleanup:true});
 }catch(e){return Response.json({ok:false,step,error:e instanceof Error?e.name:"Error",message:e instanceof Error?e.message.replace(/(?:vercel_blob_|eyJ)[^\s]+/g,"[redacted]").slice(0,180):"Unknown"},{status:502})}
 finally{if(created&&auth)try{await del(path,auth)}catch{}}
}
