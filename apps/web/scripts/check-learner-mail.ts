// Standalone operator check. Never bind this to a learner or public route.
import { pathToFileURL } from "node:url";
import { validMailbox } from "../../api/src/security/recovery-mail.ts";

type Inputs = { account:string; token:string; recipient:string; send:boolean };

export async function checkMail(input:Inputs, request:typeof fetch=fetch) {
  const {account,token,recipient,send}=input;
  if (!/^[a-f0-9]{32}$/.test(account) || !token.trim() || !validMailbox(recipient)) {
    throw Error("Invalid account, credential or destination");
  }
  async function api(path:string, message?:object) {
    const response=await request("https://api.cloudflare.com/client/v4/accounts/"+account+"/email/"+path,{
      method: message ? "POST":"GET", redirect:"error", signal:AbortSignal.timeout(15000),
      headers: { Authorization:"Bearer "+token, "Content-Type":"application/json" },
      ...(message ? {body:JSON.stringify(message)} : {}),
    });
    if (!response.ok) throw Error("Email service unavailable");
    const payload=await response.json();
    if (payload?.success!==true || !payload.result) throw Error("Unconfirmed provider response");
    return payload;
  }
  const limits=(await api("sending/limits")).result;
  const mode=limits.recipient_mode;
  if (mode==="verified_only") {
    let verified=false;
    for(let page=1;page<=100;page++){
      const data=await api("routing/addresses?page="+page+"&per_page=20");
      if (data.result.some((row:{email:string;verified?:string}) =>
        row.email.toLowerCase()===recipient.toLowerCase() && typeof row.verified==="string" &&
        Number.isFinite(Date.parse(row.verified)))) {
        verified=true;
        break;
      }
      if (!(data.result_info?.total_pages>page)) break;
    }
    if (!verified) return "verification-required";
  } else if (mode!=="arbitrary") {
    throw Error("Unknown recipient policy");
  } else if (limits.usage?.over_quota!==false) {
    return "quota-unconfirmed";
  }
  if (!send) return mode==="verified_only" ? "verified-only-ready" : "arbitrary-ready";
  const receipt=(await api("sending/send",{
    from:"recovery@certpath.uk",to:[recipient],
    subject:"CertPath email delivery check",
    text:"This is the requested CertPath delivery test. No account was created or changed. No action is required.",
  })).result;
  if (!receipt.message_id?.trim() || receipt.permanent_bounces?.length ||
      receipt.suppressed_recipients?.length) return "delivery-unconfirmed";
  if (receipt.delivered?.includes(recipient)) return "provider-delivered";
  if (receipt.queued?.includes(recipient)) return "queued";
  return "delivery-unconfirmed";
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const args=process.argv.slice(2);
    if (args.length && (args.length!==1 || args[0]!=="--send-once")) throw Error();
    const status=await checkMail({
      account:process.env.CLOUDFLARE_ACCOUNT_ID??"",token:process.env.CERTPATH_MAIL_TOKEN??"",
      recipient:process.env.CERTPATH_TEST_MAILBOX??"",send:args.length===1,
    });
    console.log(status);
    if (!["verified-only-ready","arbitrary-ready","provider-delivered"].includes(status)) process.exitCode=1;
  } catch {
    console.error("Mail check inconclusive. Check permissions and provider activity before retrying.");
    process.exitCode=1;
  }
}
