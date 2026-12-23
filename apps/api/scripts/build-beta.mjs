import {build} from "esbuild";
import assert from "node:assert/strict";
import {writeFile} from "node:fs/promises";

const options={bundle:true,write:false,minify:true,target:"es2022",platform:"browser"};
const client=await build({...options,entryPoints:["../web/app/beta-study.tsx"],
  jsx:"automatic",outdir:"dist",metafile:true,define:{"process.env.NODE_ENV":'"production"'}});
assert(!Object.keys(client.metafile.inputs).some(path=>path.includes("api/src/") || path.startsWith("src/")));
const asset=ext=>JSON.stringify(client.outputFiles.find(file=>file.path.endsWith(ext)).text);
const worker=await build({...options,entryPoints:["src/beta-identity.ts"],format:"esm",
  define:{__BETA_JS__:asset(".js"),__BETA_CSS__:asset(".css")}});
const bytes=worker.outputFiles[0].contents;
const {default:entry}=await import("data:text/javascript;base64,"+Buffer.from(bytes).toString("base64"));
assert.equal((await entry.fetch(new Request("https://app.certpath.uk/account"),{})).status,503);
if(process.argv[2])await writeFile(process.argv[2],bytes,{flag:"wx"});
console.log("11K isolated beta Worker built and closed by default",bytes.length);
