import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { build } from "vite";

test("pilot browser journeys at five viewport widths", { skip: process.env.GITHUB_ACTIONS !== "true" && !process.env.CHROME_BIN }, async t => {
  const dir = mkdtempSync(join(tmpdir(),"certpath-browser-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const entry = fileURLToPath(new URL("./private-acceptance.jsx", import.meta.url));
  await build({configFile:false, envFile:false, publicDir:false, logLevel:"error",
    define:{"process.env.NODE_ENV":JSON.stringify("production")},
    build:{outDir:dir,emptyOutDir:false,lib:{entry,name:"Acceptance",formats:["iife"],fileName:()=>"fixture.js"}}});
  const css = ["app","cissp-site"].map(name=>readFileSync(new URL("../app/"+name+".css",import.meta.url),"utf8")).join("\n");
  const widths = [320,390,768,1024,1440];
  const page = join(dir,"check.html");
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="connect-src 'none'">
    <template><style>${css}</style><div id="app"></div></template>
    <body>
    <script>
    const results = [];
    const widths = ${JSON.stringify(widths)};
    function next(){
      const width=widths.shift();
      const frame = document.createElement("iframe");
      frame.width=width;
      frame.height=850;
      frame.srcdoc="<!doctype html><body>"+document.querySelector("template").innerHTML+"<script src='fixture.js'><"+"/script>";
      document.body.append(frame);
      const timer=setInterval(()=>{
        const result=frame.contentDocument?.body?.dataset.result;
        if (!result) return;
        clearInterval(timer);
        results.push(width+" "+result);
        document.title=results.join(", ");
        frame.remove();
        if(widths.length) next();
      },100);
    }
    next();
    </script>`);
  const result=spawnSync(process.env.CHROME_BIN || "google-chrome",["--headless","--disable-gpu","--disable-background-networking","--user-data-dir="+join(dir,"profile"),"--virtual-time-budget=20000","--dump-dom",pathToFileURL(page).href],{encoding:"utf8",timeout:60000,maxBuffer:4000000});
  assert.equal(result.status,0,result.error?.message || result.stderr.slice(-400));
  const report=result.stdout.match(/<title>(.*?)<\/title>/)?.[1];
  assert.equal(report,widths.map(w=>w+" passed").join(", "));
});
