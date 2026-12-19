import { Resvg, initWasm } from '@resvg/resvg-wasm';
import wasm from '@resvg/resvg-wasm/index_bg.wasm?module';

const WIDTH = 1536, HEIGHT = 1024;
const CDN = new Set(['cdn.discordapp.com', 'media.discordapp.net']);
const snowflake = s => /^\d{17,20}$/.test(s || '');
let wasmReady, frameReady;
const json = (data, status = 200) => Response.json(data, {status, headers:{'Cache-Control':'no-store'}});

function dataURL(bytes, type) {
  let parts = [];
  for (let i=0; i<bytes.length; i+=16384) parts.push(String.fromCharCode(...bytes.subarray(i,i+16384)));
  return `data:${type};base64,${btoa(parts.join(''))}`;
}
function loadFrame(env) {
  frameReady ??= (async () => {
    const response = await env.ASSETS.fetch('https://assets.local/frame.png');
    if (!response.ok) throw new Error('Missing public/frame.png');
    return dataURL(new Uint8Array(await response.arrayBuffer()),'image/png');
  })().catch(e => { frameReady = undefined; throw e; });
  return frameReady;
}
async function readLimited(response, max) {
  if (Number(response.headers.get('content-length')) > max || !response.body) throw new Error('Invalid image size');
  const reader = response.body.getReader(); let size=0, chunks=[];
  while (true) {
    const {done,value}=await reader.read(); if(done) break;
    size+=value.length; if(size>max){await reader.cancel();throw new Error('Image too large');}
    chunks.push(value);
  }
  const bytes=new Uint8Array(size); let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  return bytes;
}
async function loadAvatar(raw) {
  if (!raw) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:' || !CDN.has(url.hostname) || url.username || url.password || url.port) return null;
    if (!/^\/(?:avatars\/\d+\/[^/]+|guilds\/\d+\/users\/\d+\/avatars\/[^/]+|embed\/avatars\/\d+)\.(?:png|gif|webp|jpe?g)$/i.test(url.pathname)) return null;
    url.pathname = url.pathname.replace(/\.(gif|webp|jpe?g)$/i,'.png');
    url.search = ''; if(!url.pathname.startsWith('/embed/')) url.searchParams.set('size','512');
    const response = await fetch(url, {redirect:'error',signal:AbortSignal.timeout(6000)});
    if(!response.ok) return null;
    const b=await readLimited(response,2*1024*1024);
    const mime=b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71?'image/png':b[0]===255&&b[1]===216&&b[2]===255?'image/jpeg':null;
    return mime ? dataURL(b,mime) : null;
  } catch { return null; }
}
async function welcome(request,env) {
  const url=new URL(request.url);
  const [frame,avatar]=await Promise.all([loadFrame(env),loadAvatar(url.searchParams.get('avatar'))]);
  wasmReady ??= initWasm(wasm).catch(e=>{wasmReady=undefined;throw e;});
  await wasmReady;
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
    <defs><clipPath id="avatar"><ellipse cx="791.5" cy="538" rx="276.5" ry="254"/></clipPath></defs>
    <g clip-path="url(#avatar)"><rect x="515" y="284" width="553" height="508" fill="#7950F2"/>
      ${avatar ? `<image x="515" y="284" width="553" height="508" preserveAspectRatio="xMidYMid slice" xlink:href="${avatar}"/>` : '<circle cx="791" cy="461" r="95" fill="white"/><ellipse cx="791" cy="706" rx="190" ry="128" fill="white"/>'}
    </g><image x="0" y="0" width="1536" height="1024" xlink:href="${frame}"/>
    </svg>`;
  const renderer=new Resvg(svg,{fitTo:{mode:'width',value:1024},font:{loadSystemFonts:false}});
  const rendered=renderer.render();
  try {
    const png=rendered.asPng();
    return new Response(png,{headers:{'Content-Type':'image/png','Cache-Control':'public, max-age=300','X-Avatar-Status':avatar?'ok':'fallback'}});
  } finally { rendered.free?.(); renderer.free?.(); }
}

// Optional inviter tracking: compare guild invite counters, never guess when ambiguous.
export function inferInviter(previous,current) {
  if (!previous) return null;
  const prior=new Map(previous.map(i=>[i.code,i]));
  const now=new Map(current.map(i=>[i.code,i]));
  // Deleted invites or decreases make attribution ambiguous.
  if(previous.some(i=>!now.has(i.code)&&i.uses>0 || now.has(i.code)&&now.get(i.code).uses<i.uses)) return null;
  const changed=current.map(i=>({i,delta:i.uses-(prior.get(i.code)?.uses??0)})).filter(x=>x.delta>0);
  return changed.length===1 && changed[0].delta===1 && snowflake(changed[0].i.inviter) ? changed[0].i.inviter : null;
}
export class InviteTracker {
  constructor(ctx,env){this.ctx=ctx;this.env=env;this.queue=Promise.resolve();}
  fetch(request){
    const task=this.queue.then(()=>this.handle(request));
    this.queue=task.catch(()=>{});
    return task;
  }
  async handle(request){
    const u=new URL(request.url), guild=u.searchParams.get('guild'), member=u.searchParams.get('member');
    const sync=u.pathname==='/invites/sync';
    if(!this.env.DISCORD_BOT_TOKEN) return json({ok:false,by:'Unknown',reason:'token_not_configured'});
    if(!sync){
      const last=await this.ctx.storage.get('last');
      if(last?.member===member && Date.now()-last.time<15000) return json(last.result);
    }
    let response;
    try {
      response=await fetch(`https://discord.com/api/v10/guilds/${guild}/invites`,{headers:{Authorization:`Bot ${this.env.DISCORD_BOT_TOKEN}`},signal:AbortSignal.timeout(6000)});
      if(!response.ok) return json({ok:false,by:'Unknown',reason:`discord_${response.status}`});
      const raw=await response.json();
      if(!Array.isArray(raw)||raw.some(i=>!Number.isInteger(i.uses))) return json({ok:false,by:'Unknown',reason:'invite_uses_unavailable'});
      const current=raw.map(i=>({code:i.code,uses:i.uses,inviter:i.inviter?.id??null}));
      const previous=await this.ctx.storage.get('snapshot');
      const id=sync?null:inferInviter(previous,current);
      const result={ok:true,by:id?`<@${id}>`:'Unknown',inviter:id,reason:sync?'synced':!previous?'first_snapshot':id?'matched':'ambiguous_or_unknown'};
      await this.ctx.storage.put('snapshot',current);
      if(sync) await this.ctx.storage.delete('last');
      else await this.ctx.storage.put('last',{member,time:Date.now(),result});
      return json(result);
    } catch {return json({ok:false,by:'Unknown',reason:'discord_or_storage_error'});}
  }
}

export default {async fetch(request,env){
  try {
    const url=new URL(request.url), path=url.pathname.replace(/\/+$/,'')||'/';
    if(path==='/health'&&request.method==='GET') return json({ok:true,version:'Rush Welcome 1.0',inviteTracking:Boolean(env.TRACKER_KEY&&env.DISCORD_BOT_TOKEN)});
    if((path==='/welcome'||path==='/welcome.png')&&request.method==='GET') return await welcome(request,env);
    if(path==='/invites/sync'||path==='/invites/join'){
      if(request.method!=='POST') return json({ok:false,by:'Unknown'},405);
      if(!env.TRACKER_KEY||request.headers.get('X-Tracker-Key')!==env.TRACKER_KEY) return json({ok:false,by:'Unknown'},401);
      const guild=url.searchParams.get('guild'),member=url.searchParams.get('member');
      if(!snowflake(guild)||(path.endsWith('/join')&&!snowflake(member))) return json({ok:false,by:'Unknown'},400);
      return await env.INVITES.get(env.INVITES.idFromName(guild)).fetch(request);
    }
    return json({error:'Unknown endpoint',endpoints:['/welcome','/health']},404);
  }catch(error){console.error('Rush Welcome:',error?.message);return json({ok:false,error:'Internal server error',by:'Unknown'},500);}
}};
