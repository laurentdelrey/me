import { createSign } from "node:crypto";

type Account = { project_id: string; client_email: string; private_key: string };
let cached: { key: string; token: string; expires: number } | undefined;
export function firebaseConfig() {
  const raw = process.env.DARKROOM_FIREBASE_SERVICE_ACCOUNT_JSON;
  const bucket = process.env.DARKROOM_FIREBASE_STORAGE_BUCKET;
  if (!raw || !bucket) return null;
  const account = JSON.parse(raw) as Account;
  if (!account.project_id || !account.client_email || !account.private_key || !/^[a-z0-9][a-z0-9._-]+$/.test(bucket)) throw new Error("Invalid Firebase configuration");
  return { account, bucket };
}
async function accessToken(account: Account) {
  if (cached?.key === account.client_email && cached.expires > Date.now()+60_000) return cached.token;
  const now = Math.floor(Date.now()/1000);
  const enc = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const claims = enc({alg:"RS256",typ:"JWT"})+"."+enc({iss:account.client_email,scope:"https://www.googleapis.com/auth/cloud-platform",aud:"https://oauth2.googleapis.com/token",iat:now,exp:now+3600});
  const assertion = claims+"."+createSign("RSA-SHA256").update(claims).sign(account.private_key).toString("base64url");
  const response = await fetch("https://oauth2.googleapis.com/token",{method:"POST",body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion}),cache:"no-store"});
  if (!response.ok) throw new Error("Firebase authentication failed");
  const data=await response.json();
  if (typeof data.access_token!=="string") throw new Error("Firebase authentication failed");
  cached={key:account.client_email,token:data.access_token,expires:Date.now()+Number(data.expires_in||3600)*1000};
  return cached.token;
}
export async function firebaseClient() {
  const cfg=firebaseConfig();if(!cfg)throw new Error("Cloud storage is not configured");
  const token=await accessToken(cfg.account);
  const request=(url:string,init:RequestInit={})=>fetch(url,{...init,cache:"no-store",headers:{...init.headers,Authorization:"Bearer "+token}});
  const collection="https://firestore.googleapis.com/v1/projects/"+encodeURIComponent(cfg.account.project_id)+"/databases/(default)/documents/darkroomProjects";
  const bucket=encodeURIComponent(cfg.bucket);
  const object=(id:string,hash:string)=>"darkroom/"+id+"/"+hash;
  const storage=(id:string,hash:string)=>"https://storage.googleapis.com/storage/v1/b/"+bucket+"/o/"+encodeURIComponent(object(id,hash));
  const upload=(id:string,hash:string)=>"https://storage.googleapis.com/upload/storage/v1/b/"+bucket+"/o?uploadType=media&ifGenerationMatch=0&name="+encodeURIComponent(object(id,hash));
  return {request,collection,storage,upload};
}
