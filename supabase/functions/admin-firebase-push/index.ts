import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
const origin="https://animeplex-admin-control.vercel.app";
const headers={"access-control-allow-origin":origin,"access-control-allow-methods":"POST, OPTIONS","access-control-allow-headers":"authorization, apikey, content-type, x-client-info","content-type":"application/json","cache-control":"no-store","vary":"Origin"};
const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers});
const project="animeplex-7361c";
function optionalHttps(value:unknown):string|null{
 if(value===undefined||value===null||value==="")return null;
 if(typeof value!=="string"||value.length>1800||/[\u0000-\u0020\u007f]/.test(value))throw Error("Invalid URL");
 const u=new URL(value);
 if(u.protocol!=="https:"||!u.hostname||u.username||u.password)throw Error("Invalid URL");
 return u.href;
}
const b64=(v:Uint8Array)=>btoa(String.fromCharCode(...v)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const encode=(v:unknown)=>b64(new TextEncoder().encode(JSON.stringify(v)));
async function accessToken(sa:{client_email:string;private_key:string}){
 const now=Math.floor(Date.now()/1000);
 const unsigned=encode({alg:"RS256",typ:"JWT"})+"."+encode({iss:sa.client_email,scope:"https://www.googleapis.com/auth/firebase.messaging",aud:"https://oauth2.googleapis.com/token",iat:now,exp:now+600});
 const pem=sa.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"");
 const key=await crypto.subtle.importKey("pkcs8",Uint8Array.from(atob(pem),c=>c.charCodeAt(0)),{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
 const sig=await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,new TextEncoder().encode(unsigned));
 const r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:unsigned+"."+b64(new Uint8Array(sig))}),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error("OAuth failed");
 const data=await r.json();if(typeof data.access_token!=="string")throw Error("OAuth failed");return data.access_token;
}
Deno.serve(async req=>{
 if(req.headers.get("origin")!==origin)return json({error:"Origin denied"},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return json({error:"POST required"},405);
 let id:string|undefined;
 let attempted=false;
 try{
  const bearer=req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if(!bearer)return json({error:"Sign in required"},401);
  const {data,error}=await db.auth.getUser(bearer);if(error||!data.user)return json({error:"Invalid session"},401);
  const {data:member,error:roleError}=await db.from("admin_members").select("role,is_active").eq("user_id",data.user.id).maybeSingle();
  if(roleError||!member?.is_active||!["owner","admin"].includes(member.role))return json({error:"Owner/admin required"},403);
  const raw=Deno.env.get("ANIMEPLEX_FIREBASE_SERVICE_ACCOUNT");
  let sa;try{sa=JSON.parse(raw||"null");}catch{}
  const ready=sa?.project_id===project&&sa?.type==="service_account"&&typeof sa?.client_email==="string"&&typeof sa?.private_key==="string";
  const text=await req.text();if(text.length>8192)return json({error:"Request too large"},413);
  const input=JSON.parse(text);
  if(input?.action==="status")return json({ok:true,configured:!!ready,project,topic:"all"});
  if(!ready)return json({error:"Firebase sender credential not configured"},503);
  const title=typeof input?.title==="string"?input.title.trim():"",body=typeof input?.body==="string"?input.body.trim():"";
  if(input?.action!=="send"||input.confirm!==true||!title||title.length>100||!body||body.length>500||typeof input.id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.id))return json({error:"Invalid notification"},400);
  let link:string|null,poster:string|null;
  try{link=optionalHttps(input.link);poster=optionalHttps(input.poster);}catch{return json({error:"Use valid HTTPS links and poster URLs"},400);}
  const {data:reserved,error:reserveError}=await db.rpc("reserve_animeplex_push",{p_id:input.id,p_actor:data.user.id,p_title:title,p_body:body});
  if(reserveError)return json({error:"Could not reserve audited send"},503);
  if(!reserved)return json({error:"Duplicate, permission changed, or send cooldown (30 seconds, max 10/hour)"},429);
  id=input.id;
  const audit=await db.from("animeplex_push_requests").update({link_url:link,poster_url:poster}).eq("id",id);
  if(audit.error)throw Error("Could not audit URLs");
  const token=await accessToken(sa);
  attempted=true;
  const resp=await fetch("https://fcm.googleapis.com/v1/projects/"+project+"/messages:send",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({message:{topic:"all",notification:{title,body,...(poster?{image:poster}:{})},data:{...(link?{url:link}:{}),...(poster?{image:poster}:{})},android:{priority:"HIGH",...(poster?{notification:{image:poster}}:{})}}}),signal:AbortSignal.timeout(12000)});
  const result=await resp.json().catch(()=>null);
  const accepted=resp.ok&&typeof result?.name==="string";
  const status=accepted?"accepted":resp.ok?"unknown":"failed";
  const saved=await db.from("animeplex_push_requests").update({status,fcm_message_id:accepted?result.name:null}).eq("id",id);
  if(accepted)return json({ok:true,accepted:true,auditUpdated:!saved.error});
  return json({error:status==="unknown"?"Send status uncertain. Do not immediately resend.":"Firebase rejected the message. Check service account permissions and FCM API."},502);
 }catch{
  if(id)await db.from("animeplex_push_requests").update({status:attempted?"unknown":"failed"}).eq("id",id);
  return json({error:attempted?"Send status uncertain. Check before retrying.":"Unable to send. Check sender configuration."},503);
 }
});
