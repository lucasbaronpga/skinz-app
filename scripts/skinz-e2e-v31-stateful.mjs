import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { buildFlightConfig, planFlightStart, toPublicFlight } from '../lib/flights.js';
import { applyHoleInput, calculateLiveResult, toLiveState } from '../lib/liveMatch.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = 'http://127.0.0.1:5173';
const OUT = path.join(os.tmpdir(), 'skinz-e2e-v31-stateful');
const USERS = [
  ['00000000-0000-4000-8000-000000000101','Demo Adler','DAD'],
  ['00000000-0000-4000-8000-000000000102','Demo Birdie','DBI'],
  ['00000000-0000-4000-8000-000000000103','Demo Eagle','DEA'],
  ['00000000-0000-4000-8000-000000000104','Demo Albatros','DAL']
].map(([id,displayName,shortName])=>({id,displayName,shortName,role:'user',status:'active',handicapIndex:18,homeClubName:'V31 Mock Club'}));
const CLUB_ID = '00000000-0000-4000-8000-000000000201';
const COURSE9 = '00000000-0000-4000-8000-000000000209';
const COURSE18 = '00000000-0000-4000-8000-000000000218';
const PAR9 = [4,4,3,5,4,4,5,3,4];
const courses = [
  {id:COURSE9,golfClubId:CLUB_ID,clubName:'V31 Mock Club',name:'V31 Nine',holeCount:9,par:36,pars:PAR9,handicapIndexes:[1,2,3,4,5,6,7,8,9]},
  {id:COURSE18,golfClubId:CLUB_ID,clubName:'V31 Mock Club',name:'V31 Eighteen',holeCount:18,par:72,pars:[...PAR9,...PAR9],handicapIndexes:Array.from({length:18},(_,i)=>i+1)}
];
function check(ok,msg){if(!ok)throw new Error(msg)}
function clone(v){return structuredClone(v)}
function newState(){return {flights:new Map(),seq:0,events:[],unknown:[],external:[],blocked:[]}}
function playerRows(f){return f.players.map((p,i)=>({id:p.matchPlayerId,user_id:p.userId,display_order:i+1,display_name_snapshot:USERS.find(u=>u.id===p.userId).displayName,short_name:USERS.find(u=>u.id===p.userId).shortName,handicap_index_snapshot:18,invitation_status:p.status}))}
function publicFlight(f,userId){return toPublicFlight({match:f.match,players:playerRows(f),currentUserId:userId})}
function liveState(f,userId){const players=playerRows(f);const result=calculateLiveResult({match:f.match,playerIds:players.map(p=>p.user_id),inputs:f.inputs});return toLiveState({match:f.match,players,inputs:f.inputs,legacy:false,result,currentUserId:userId,isAdmin:false})}
function jsonResponse(status,data){return {status,contentType:'application/json',body:JSON.stringify(data)}}
function api(state,userId,method,url,body){
 const p=url.pathname, fId=body?.flightId||body?.matchId||url.searchParams.get('id');
 const f=state.flights.get(fId);
 const fail=(status,error,code)=>jsonResponse(status,{error,...(code?{code}:{})});
 if(p==='/api/auth/session'&&method==='GET')return jsonResponse(200,{authenticated:true,user:USERS.find(u=>u.id===userId)});
 if(p==='/api/golf-courses'&&method==='GET')return jsonResponse(200,{golfClubs:[{id:CLUB_ID,name:'V31 Mock Club',country:'Deutschland',golfCourses:courses}]});
 if(p==='/api/players'&&method==='GET')return jsonResponse(200,{players:USERS.map(u=>({...u,isCurrentUser:u.id===userId}))});
 if(p==='/api/flights/list'&&method==='GET')return jsonResponse(200,{flights:[...state.flights.values()].filter(f=>f.match.status==='open'&&f.players.some(p=>p.userId===userId&&p.status!=='declined')).map(f=>publicFlight(f,userId))});
 if(p==='/api/flights/get'&&method==='GET')return f&&f.players.some(p=>p.userId===userId)?jsonResponse(200,{flight:publicFlight(f,userId)}):fail(404,'Flight nicht gefunden');
 if(p==='/api/flights/create'&&method==='POST'){
  if([...state.flights.values()].some(f=>f.match.status==='open'&&f.match.created_by_user_id===userId))return fail(409,'Du hast bereits einen offenen Flight.','OPEN_FLIGHT_EXISTS');
  const course=courses.find(c=>c.id===body?.golfCourseId);if(!course)return fail(404,'Platz fehlt');
  let cfg;try{cfg=buildFlightConfig({gameMode:body.gameMode,stakeCents:body.stakeCents,oozle:body.oozle},course.pars).database}catch(e){return fail(400,e.message)}
  if(body.segment!=='full')return fail(400,'Only full round supported in mock');
  const id=randomUUID();const snapshot={...clone(course),segment:'full',firstHole:1,courseHoleCount:course.holeCount,location:'Mock',tees:[{name:'Mock',lengths:course.pars.map(()=>100)}]};
  const match={id,match_code:'OPEN-'+id,status:'open',created_by_user_id:userId,golf_course_id:course.id,game_mode:cfg.gameMode,stake_amount:cfg.stakeAmount,hole_count:course.holeCount,oozle_enabled:false,oozle_value:null,oozle_carryover_enabled:true,course_snapshot:snapshot,invite_token:'mock-invite-'+id,created_at:new Date().toISOString(),state_version:1,paused_at:null};
  const item={match,players:[{userId,status:'accepted',matchPlayerId:randomUUID()}],inputs:[]};state.flights.set(id,item);state.events.push('create');return jsonResponse(201,{flight:publicFlight(item,userId)});
 }
 if(p==='/api/flights/invite'&&method==='POST'){
  if(!f||f.match.status!=='open'||f.match.created_by_user_id!==userId)return fail(403,'Not scorer');
  if(!Array.isArray(body.userIds)||!body.userIds.length)return fail(400,'No invitees');
  for(const id of body.userIds){if(!USERS.some(u=>u.id===id)||f.players.some(p=>p.userId===id)||f.players.length>=4)return fail(409,'Invalid invitee');}
  body.userIds.forEach(id=>f.players.push({userId:id,status:'invited',matchPlayerId:randomUUID()}));state.events.push('invite');return jsonResponse(200,{flight:publicFlight(f,userId)});
 }
 if(p==='/api/flights/respond'&&method==='POST'){
  const player=f?.players.find(p=>p.userId===userId);if(!player||f.match.status!=='open'||userId===f.match.created_by_user_id)return fail(403,'Not invitee');
  player.status=body.accept===true?'accepted':'declined';state.events.push('respond');return jsonResponse(200,{flight:publicFlight(f,userId)});
 }
 if(p==='/api/flights/start'&&method==='POST'){
  if(!f||f.match.status!=='open'||f.match.created_by_user_id!==userId)return fail(403,'Not scorer');
  try{planFlightStart({gameMode:f.match.game_mode,players:playerRows(f)})}catch(e){return fail(409,e.message)}
  f.players=f.players.filter(p=>p.status==='accepted');f.match.status='active';f.match.match_code='SKZ-MOCK-'+(++state.seq);state.events.push('start');return jsonResponse(200,{flight:publicFlight(f,userId)});
 }
 if(p==='/api/live/current'&&method==='GET'){
  const active=[...state.flights.values()].find(f=>['active','paused'].includes(f.match.status)&&f.players.some(p=>p.userId===userId));return jsonResponse(200,{match:active?liveState(active,userId):null});
 }
 if(p==='/api/live/get'&&method==='GET')return f&&f.players.some(p=>p.userId===userId)?jsonResponse(200,{match:liveState(f,userId)}):fail(404,'Match nicht gefunden');
 if(p==='/api/live/score'&&method==='POST'){
  if(!f||f.match.status!=='active'||f.match.created_by_user_id!==userId)return fail(403,'Not scorer');
  if(body.expectedVersion!==f.match.state_version)return fail(409,'Version conflict','VERSION_CONFLICT');
  try{const next=applyHoleInput(f.inputs,body.holeNumber,body.hole,f.match.hole_count);const result=calculateLiveResult({match:f.match,playerIds:f.players.map(p=>p.userId),inputs:next});f.inputs=next;f.match.state_version++;if(result.status==='completed')f.match.status='completed';state.events.push('score');return jsonResponse(200,{match:liveState(f,userId)})}catch(e){return fail(400,e.message)}
 }
 if(p==='/api/matches'&&method==='GET')return jsonResponse(200,{matches:[...state.flights.values()].filter(f=>f.players.some(p=>p.userId===userId)&&f.match.status==='completed').map(f=>({id:f.match.id,matchCode:f.match.match_code,status:'completed',gameMode:f.match.game_mode,completedAt:new Date().toISOString(),stake:f.match.stake_amount,course:{name:f.match.course_snapshot.name,clubName:'V31 Mock Club'},players:liveState(f,userId).result.players.map(r=>({userId:r.playerId,displayName:USERS.find(u=>u.id===r.playerId).displayName,skinzWon:r.skinz,totalWinnings:r.totalCents/100,totalStrokes:r.totalStrokes}))}))});
 if(p==='/api/stats/leaderboard'&&method==='GET')return jsonResponse(200,{rows:[]});
 if(p==='/api/stats/me'&&method==='GET')return jsonResponse(200,{profile:null,stats:null});
 state.unknown.push(method+' '+p);return fail(501,'Unmocked API endpoint');
}
async function browserFetch(page,method,path,body){return page.evaluate(async ({method,path,body})=>{const r=await fetch(path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()}},{method,path,body})}
function scenarioHoles(mode,pars,ids){return pars.map((par,i)=>{
 const scores=Object.fromEntries(ids.map((id,j)=>[id,Math.max(1,par+(j===0?0:1))]));
 if(mode==='professional') {if(i===0)scores[ids[0]]=Math.max(1,par-1);if(i===1)scores[ids[0]]=Math.max(1,par-2);if(i===2)scores[ids[1]]=Math.max(1,par-1)}
 if(mode==='classic'&&i===1)scores[ids[1]]=scores[ids[0]];
 return {scores,...(mode==='wolffn'?{wolffn:{decision:'alone'}}:{})};
})}
async function runScenario(browser,mode){
 const state=newState(), course=mode==='wolffn'?courses[1]:courses[0], count=mode==='wolffn'?4:2, players=USERS.slice(0,count);
 const contexts=[];const errors=[];let page;
 try{
  for(const user of players){
   const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});contexts.push(context);
   await context.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!==BASE){state.external.push(url.origin);return route.abort()}
    if(url.pathname.startsWith('/api/')){
      let body;try{body=req.postDataJSON()}catch{body={}}
      return route.fulfill(api(state,user.id,req.method(),url,body));
    }
    if(!['GET','HEAD'].includes(req.method())){state.blocked.push(req.method()+' '+url.pathname);return route.abort()}
    return route.continue();
   });
   const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));
   if(!page)page=p;
   await p.goto(BASE+'/round',{waitUntil:'domcontentloaded'});
   await p.getByText('Flight anlegen').first().waitFor({timeout:12000});
   user.page=p;
  }
  const creator=players[0],p=creator.page;
  const create=await browserFetch(p,'POST','/api/flights/create',{golfCourseId:course.id,gameMode:mode,segment:'full',stakeCents:200,oozle:{enabled:false,valueCents:null}});
  check(create.status===201,mode+' create '+JSON.stringify(create.data));const id=create.data.flight.id;
  await p.goto(BASE+'/flights/'+id,{waitUntil:'domcontentloaded'});
  await p.getByText('Wartet auf Start').first().waitFor({timeout:10000});
  const invite=await browserFetch(p,'POST','/api/flights/invite',{flightId:id,userIds:players.slice(1).map(u=>u.id)});
  check(invite.status===200&&invite.data.flight.players.length===count,mode+' invite');
  for(const u of players.slice(1)){
   const response=await browserFetch(u.page,'POST','/api/flights/respond',{flightId:id,accept:true});check(response.status===200&&response.data.flight.myStatus==='accepted',mode+' respond '+u.displayName);
  }
  const start=await browserFetch(p,'POST','/api/flights/start',{flightId:id});check(start.status===200&&start.data.flight.status==='active',mode+' start');
  await p.goto(BASE+'/live/'+id,{waitUntil:'domcontentloaded'});
  await p.getByText('Loch 1').first().waitFor({timeout:12000});
  const inputs=scenarioHoles(mode,course.pars,players.map(u=>u.id));
  let version=1,last;
  for(let i=0;i<inputs.length;i++){
   const response=await browserFetch(p,'POST','/api/live/score',{matchId:id,holeNumber:i+1,expectedVersion:version,hole:inputs[i]});
   check(response.status===200,mode+' hole '+(i+1)+' '+JSON.stringify(response.data));
   last=response.data.match;version=last.version;
   check(last.inputs.length===i+1,mode+' input count '+(i+1));
  }
  check(last.status==='completed',mode+' not completed');
  const totals=last.result.players.map(r=>r.totalCents);
  check(totals.reduce((a,b)=>a+b,0)===0,mode+' settlement not zero-sum');
  const archive=await browserFetch(p,'GET','/api/matches');check(archive.status===200&&archive.data.matches.some(m=>m.id===id),mode+' archive');
  check(state.events.filter(x=>x==='score').length===course.holeCount,mode+' score count');
  check(state.unknown.length===0,mode+' unknown endpoints '+state.unknown.join(','));
  check(state.external.length===0&&state.blocked.length===0,mode+' network isolation');
  check(errors.length===0,mode+' browser errors '+errors.join(';'));
  return {mode,status:'PASS',players:count,holes:course.holeCount,events:state.events,settlementCents:totals,matchId:id,uiCheck:'round/flight/live',archive:true};
 }finally{await Promise.all(contexts.map(c=>c.close()));}
}
async function main(){fs.mkdirSync(OUT,{recursive:true});const browser=await chromium.launch({channel:'chrome',headless:true});const results=[];let failure;
 try{for(const mode of ['classic','professional','wolffn']){try{const result=await runScenario(browser,mode);results.push(result);console.log(`${mode.toUpperCase()}: PASS (${result.holes} holes, ${result.players} players)`)}catch(e){failure=e;results.push({mode,status:'FAIL',reason:e.message});console.error(mode.toUpperCase()+': FAIL '+e.message);break}}}finally{await browser.close()}
 const report={timestamp:new Date().toISOString(),kind:'stateful browser-mediated mock API workflow',production:false,neon:false,results};
 fs.writeFileSync(path.join(OUT,'results.json'),JSON.stringify(report,null,2));
 const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const rows=results.map(r=>`<tr><td>${escape(r.mode)}</td><td>${escape(r.status)}</td><td>${escape(r.players??'-')}</td><td>${escape(r.holes??'-')}</td><td>${escape(r.reason??'')}</td></tr>`).join('');
 fs.writeFileSync(path.join(OUT,'report.html'),`<!doctype html><html lang="de"><meta charset="utf-8"><title>Skinz V3.1</title><style>body{font:16px system-ui;max-width:900px;margin:3rem auto;padding:1rem}td,th{padding:.7rem;border:1px solid #ccc}table{border-collapse:collapse}</style><h1>Skinz V3.1</h1><p>Lokaler zustandsbehafteter Mock, keine Neon- oder Vercel-Zugriffe.</p><table><tr><th>Modus</th><th>Status</th><th>Spieler</th><th>Löcher</th><th>Fehler</th></tr>${rows}</table><p>API-Abläufe browser-vermittelt; nicht jeder Score wurde durch UI-Klicks eingegeben.</p></html>`);
 console.log('Report:',path.join(OUT,'report.html'));if(failure)process.exitCode=1;
}
main().catch(e=>{console.error('V3.1 FAIL:',e.message);process.exitCode=1});
