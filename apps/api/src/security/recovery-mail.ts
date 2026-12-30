// Server-only adapter. No configured Worker binding or fallback transport.
type Purpose = "bind" | "rotate";
type Message = { from: string; to: string; subject: string; text: string };
type Binding = { send(message: Message): Promise<{ messageId: string }> };
type Outcome = "accepted" | "refused" | "failed" | "timeout";

export function validMailbox(recipient:string) {
  const address = /^[A-Za-z0-9_+-]+(?:\.[A-Za-z0-9_+-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/;
  return recipient.length<=254 && address.test(recipient) && !/[\r\n]/.test(recipient) &&
    !/^(support|privacy|recovery)@certpath\.uk$/i.test(recipient) && recipient.split("@")[0]!.length<=64;
}

export async function recoveryMail(
  binding: Binding,
  recipient: string,
  key: CryptoKey,
  record: (event: { purpose: Purpose; outcome: Outcome }) => void,
) {
  // A changed mailbox gets a different reference and cannot inherit an enrolment.

  if (!binding || typeof binding.send !== "function" || !validMailbox(recipient) || key.algorithm.name !== "HMAC") {
    throw Error("Invalid recovery mail configuration");
  }
  const signature = await crypto.subtle.sign("HMAC", key,
    new TextEncoder().encode("certpath-recovery-mail-v1\n" + recipient));
  const destination = Array.from(new Uint8Array(signature),
    byte => byte.toString(16).padStart(2, "0")).join("");
  if (destination.length !== 64) throw Error("Expected HMAC-SHA-256");

  async function sendCode(reference: string, code: string, purpose: Purpose, account: boolean) {
    const report = (outcome: Outcome) => {
      try { record({ purpose, outcome }); } catch { /* Metrics cannot trigger a resend. */ }
    };
    if (reference !== destination || !(account ? /^[A-Za-z0-9_-]{24}$/ : /^[0-9a-f]{8}$/).test(code) ||
        (purpose !== "bind" && purpose !== "rotate")) {
      report("refused");
      throw Error("Recovery mail unavailable");
    }
    const enrol = purpose === "bind";
    const message = {
      from: "recovery@certpath.uk",
      to: recipient,
      subject: account && enrol ? "Verify your CertPath registration" : enrol ? "Verify your CertPath recovery email" : "Confirm your CertPath password reset",
      text: [
        account && enrol ? "Enter this code on the CertPath sign-in page to create your learner account." : enrol ? "Enter this code on your CertPath dashboard to verify this recovery mailbox."
          : "Enter this code on the CertPath sign-in page to replace your learner password and end all sessions.",
        code,
        enrol && !account ? "Use this code in the same session within five minutes of signing in. Never share it, including with support." :
        "The code expires 10 minutes after your request. Never share it, including with support.",
        "If you did not request this, ignore this email. No change is made without confirmation.",
      ].join("\n\n"),
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;
    try {
      const receipt = await Promise.race([
        binding.send(message),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => { timedOut = true; reject(Error()); }, 8000);
        }),
      ]);
      if (typeof receipt?.messageId !== "string" || !receipt.messageId.trim()) throw Error();
    } catch {
      report(timedOut ? "timeout" : "failed");
      throw Error("Recovery mail unavailable");
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
    report("accepted");
  }
  return { destination,
    deliver: (reference:string, code:string, purpose:Purpose) => sendCode(reference,code,purpose,false),
    accountCode: (code:string, purpose:Purpose) => sendCode(destination,code,purpose,true),
  };
}
