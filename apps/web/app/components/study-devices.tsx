import {useEffect,useState,useRef,type ReactNode} from "react";
import type {StudyDeviceCommand,StudyDeviceState} from "@certpath/contracts";
import {deviceAction,deviceStatus,LearnerPracticeApiError} from "../lib/learner-practice-api";

const time=(stamp:number)=>new Date(stamp).toLocaleString("en-GB",{dateStyle:"medium",timeStyle:"short"});


export default function StudyDevices({children, compactEntry=false}:{children?:ReactNode; compactEntry?:boolean}){
 const study=children!==undefined;
 const [data,setData]=useState<StudyDeviceState>();
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const [confirm,setConfirm]=useState<StudyDeviceCommand>();
 const channelRef=useRef<BroadcastChannel|null>(null);
 const sequence=useRef(0);
 const pending=useRef(false);
 const state=useRef<StudyDeviceState|undefined>(undefined);
 const touched=useRef(Date.now());
 function apply(value:StudyDeviceState){
   state.current=value;setData(value);setError("");
 }
 async function refresh(){
   if(pending.current)return;
   const id=++sequence.current;
   try{
     const result=await deviceStatus();
     if(id===sequence.current)apply(result);
   }catch(e){
     if(id!==sequence.current)return;
     if(e instanceof LearnerPracticeApiError && [401,403].includes(e.status)){
       state.current=undefined;setData(undefined);setError("Sign in again to check your devices.");
     }else setError("Cannot check your study session. Reconnect before continuing.");
   }
 }
 async function run(command:StudyDeviceCommand){
   if(pending.current)return;
   const background=command.action==="renew";
   pending.current=true;sequence.current++;setBusy(true);setConfirm(undefined);
   try{
     const updated=await deviceAction(command);
     apply(updated);
     if(!background){touched.current=Date.now();channelRef.current?.postMessage("refresh")}
   }catch(e){
     const code=e instanceof LearnerPracticeApiError?e.code:"";
     if(!background || code==="study_elsewhere" || code==="devices_changed"){
       try{apply(await deviceStatus())}catch{setData(undefined);state.current=undefined}
     }
     setError(code==="verify_device"?"Sign out and sign back in to verify this browser.":
       code==="device_limit"?"Remove a registered browser before adding this one.":
       code==="study_elsewhere"?"Study is active elsewhere. Check the active browser before transferring.":
       "Could not confirm the change. Check your connection and refresh.");
   }finally{pending.current=false;setBusy(false)}
 }
 useEffect(()=>{
   void refresh();
   const channel=typeof BroadcastChannel!=="undefined"?new BroadcastChannel("certpath-study"):null;
   const activity=()=>{touched.current=Date.now()};
   const check=()=>{if(document.visibilityState!=="hidden")void refresh()};
   channelRef.current=channel;
   if(channel)channel.onmessage=check;
   window.addEventListener("certpath-study-check",check);
   document.addEventListener("visibilitychange",check);
   window.addEventListener("online",check);
   window.addEventListener("pointerdown",activity);
   window.addEventListener("keydown",activity);
   const timer=setInterval(()=>{
     const d=state.current;
     if(document.visibilityState==="hidden" || pending.current)return;
     if(study && d?.mine && d.lease && d.until && d.until>Date.now() && d.until-Date.now()<=600000 && Date.now()-touched.current<600000)
       void run({action:"renew",lease:d.lease});
     else void refresh();
   },study?45000:120000);
   return ()=>{
     sequence.current++;channelRef.current=null;channel?.close();clearInterval(timer);
     window.removeEventListener("certpath-study-check",check);
     document.removeEventListener("visibilitychange",check);
     window.removeEventListener("online",check);
     window.removeEventListener("pointerdown",activity);
     window.removeEventListener("keydown",activity);
   };
 },[study]);
 const here=data?.devices.find(d=>d.current);
 const full=!here && data?.devices.length===2;
 const needsLogin=!!data && !here && !data.fresh;
 const panel=<section className="card section-block" id="devices" aria-label="Study devices">
   <div className="sp-title"><h2>Study devices</h2>
     <button className="button-secondary" disabled={busy} onClick={()=>void refresh()}>Refresh devices</button>
   </div>
   {error && <p role="alert">{error}</p>}
   {!data && !error && <p role="status">Checking study access…</p>}
   {data && <>
     <p>Register up to two browsers and study in one at a time. Tabs in the same browser share access. Clearing cookies can require a new registration.</p>
     {data.devices.map(d=><article key={d.id} className="ot-record">
       <strong>{d.label}{d.current?" · This browser":""}{d.owner?" · Study active":""}</strong>
       <p>Registered {time(d.registered)} · Last active {time(d.last)}</p>
       <button className="button-secondary" disabled={busy||!data.fresh} onClick={()=>setConfirm({action:"remove",device:d.id})}>Remove browser</button>
     </article>)}
     {!data.devices.length && <p>No registered browsers.</p>}
     {data.until && <p>Reserved until {time(data.until)}. Active study renews the reservation. Exam timers keep running during transfers.</p>}
     {(needsLogin || (!data.fresh && data.devices.length>0)) && <p>For a new registration or removal, sign out and sign back in within 15 minutes.</p>}
     {full && <p>Both slots are in use. Remove a browser to free a slot.</p>}
     {confirm ? <div>
       <p>{confirm.action==="remove"?"Remove this registration and end its study access? Saved progress stays on your account. This does not sign out the account.":
         confirm.action==="release"?"End study access here? Saved answers remain available. Exam timers continue.":
         "Move study here? The previous session will lose study access. Only answers saved by the server will follow you."}</p>
       <div className="button-row">
         <button className="button-primary" disabled={busy} onClick={()=>void run(confirm)}>Confirm</button>
         <button className="button-secondary" disabled={busy} onClick={()=>setConfirm(undefined)}>Cancel</button>
       </div>
     </div>:data.mine && data.lease?
       <button className="button-secondary" disabled={busy} onClick={()=>setConfirm({action:"release",lease:data.lease!})}>End study session</button>:
       data.lease?<button className="button-primary" disabled={busy||full||needsLogin} onClick={()=>setConfirm({action:"transfer",lease:data.lease!})}>Transfer study here</button>:
       <button className="button-primary" disabled={busy||full||needsLogin} onClick={()=>void run({action:"claim"})}>{here?"Study here":"Register and study here"}</button>}
   </>}
 </section>;
 if(study && compactEntry && !error && data && here && !data.lease && !confirm && !full && !needsLogin) return <section className="card study-device-entry">
   <h1>Ready to practise?</h1>
   <p>Continue studying on this browser. Your saved progress stays with your account.</p>
   <button className="button-primary" disabled={busy} onClick={()=>void run({action:"claim"})}>{busy?"Connecting…":"Continue studying"}</button>
   <details><summary>Manage study devices</summary>{panel}</details>
 </section>;
 if(!study || !data?.mine)return panel;
 return <>{error && <p role="alert">{error}</p>}<details><summary>Studying here · Manage devices</summary>{panel}</details>{children}</>;
}
