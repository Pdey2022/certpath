import app from "./app";
import {allowStaff,type StaffSettings} from "./staff-beta-access";

type StaffEnv=Parameters<typeof app.fetch>[1] & StaffSettings & {ASSETS:Fetcher};
export default {
  async fetch(request,env,ctx){
    const headers={"Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow"};
    if(!await allowStaff(request,env))return new Response(null,{status:403,headers});
    const path=new URL(request.url).pathname;
    if(path==="/" || path==="/admin" || path==="/admin/question-editor"){
      return new Response(null,{status:303,headers:{...headers,Location:"/admin/quality"}});
    }
    if(path.startsWith("/assets/"))return env.ASSETS.fetch(request);
    return app.fetch(request,env,ctx);
  },
} satisfies ExportedHandler<StaffEnv>;
