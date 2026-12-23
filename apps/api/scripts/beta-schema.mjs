import {mkdirSync,readdirSync,copyFileSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
const target=fileURLToPath(new URL("../beta-schema/",import.meta.url));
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
