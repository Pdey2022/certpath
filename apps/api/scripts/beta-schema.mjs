import {readFileSync} from "node:fs";
import {mkdirSync,readdirSync,copyFileSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {execFileSync} from "node:child_process";
const checking=process.argv[2]==="--check";
const root=fileURLToPath(new URL("../../../",import.meta.url));
const api=join(root,"apps","api");
const temp=checking ? mkdtempSync(join(tmpdir(),"certpath-beta-")) : api;
const target=join(temp,"beta-schema");
mkdirSync(target);
let n=0;
for(const section of ["migrations","beta"]){
  const dir=fileURLToPath(new URL("../../../db/"+section+"/",import.meta.url));
  const files=readdirSync(dir).filter(name=>name.endsWith(".sql")).sort();
  if(!files.length)throw Error("Missing "+section);
  for(const file of files){
    copyFileSync(join(dir,file),join(target,String(++n).padStart(5,"0")+"_"+section+"_"+file));
  }
}
console.log("Prepared",n,"ordered migrations for the dedicated beta database");

if(checking){
  try{
    const config=JSON.parse(readFileSync(join(api,"wrangler.beta.json"),"utf8"));
    // Siteverify, the OAuth exchange and Cognito JWKS requests all reject redirects.
    if(config.compatibility_flags?.includes("no_fetch_redirect_error") ||
       (config.compatibility_date<"2026-12-22" && !config.compatibility_flags?.includes("fetch_redirect_error"))){
      throw Error("Beta identity requires Workers support for redirect: error");
    }
    copyFileSync(join(api,"wrangler.beta.json"),join(temp,"wrangler.beta.json"));
    const run=(...args)=>execFileSync(process.execPath,args,{cwd:temp,stdio:"inherit"});
    execFileSync(process.execPath,[join(api,"scripts","build-beta.mjs"),join(temp,"beta-worker.mjs")],{cwd:api,stdio:"inherit"});
    run(join(root,"node_modules","wrangler","bin","wrangler.js"),"deploy","--dry-run","--config","wrangler.beta.json");
  }finally{
    rmSync(temp,{recursive:true,force:true});
  }
}
