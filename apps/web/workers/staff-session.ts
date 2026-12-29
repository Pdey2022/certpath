const shared = "__Host-certpath_session";
const staff = "__Host-certpath_staff_session";

// Only called after the staging staff Access gate. Keep the shared session
// implementation responsible for validation, rotation, CSRF and revocation.
export async function staffSession(request: Request, handle: (input: Request) => Promise<Response>) {
  const headers = new Headers(request.headers);
  const cookies = (headers.get("Cookie") ?? "").split(";")
    .map(part => part.trim())
    .filter(part => part && !part.startsWith(shared + "=") && !part.startsWith("certpath_session="))
    .map(part => part.startsWith(staff + "=") ? shared + part.slice(staff.length) : part);
  if (cookies.length) headers.set("Cookie", cookies.join("; "));
  else headers.delete("Cookie");

  const url = new URL(request.url);
  const alias = /^\/api\/admin\/staff-session\/(csrf|logout)$/.exec(url.pathname);
  if (alias) url.pathname = "/api/auth/session/" + alias[1];
  const input = new Request(request, { headers });
  const response = await handle(alias ? new Request(url.toString(), input) : input);
  const values = response.headers.getSetCookie();
  if (!values.some(value => value.startsWith(shared + "="))) return response;
  const output = new Response(response.body, response);
  output.headers.delete("Set-Cookie");
  for (const value of values) {
    output.headers.append("Set-Cookie", value.startsWith(shared + "=") ? staff + value.slice(shared.length) : value);
  }
  return output;
}
