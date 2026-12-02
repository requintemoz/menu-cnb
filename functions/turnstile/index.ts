// Verificação anti-robô (Cloudflare Turnstile) antes das reservas online (2/12/2026, migração 0074).
// Publicada no Supabase como Edge Function "turnstile", sem verificação de JWT (verify_jwt = false).
// Recebe { token } da página de compra, confirma-o na Cloudflare com o segredo TURNSTILE_SECRET e devolve
// { passe }: um código de uso único, válido 10 minutos, que fn_criar_encomenda_online exige quando
// definicoes.seguranca.turnstile_activo = true. A própria verificação do token serve de autenticação.
const SEGREDO = Deno.env.get("TURNSTILE_SECRET") ?? "";
const SB_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SRK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const DOMINIOS = (Deno.env.get("TURNSTILE_DOMINIOS") ?? "bilhetes.requinte.co.mz").split(",").map((s) => s.trim()).filter(Boolean);
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const resposta = (estado: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status: estado, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resposta(405, { erro: "metodo" });
  if (!SEGREDO) return resposta(503, { erro: "sem_configuracao" });
  let token = "";
  try { token = String((await req.json())?.token ?? ""); } catch { /* corpo inválido */ }
  if (!token || token.length > 2048) return resposta(400, { erro: "sem_token" });
  const ip = req.headers.get("cf-connecting-ip") ?? (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  const fd = new FormData();
  fd.append("secret", SEGREDO);
  fd.append("response", token);
  if (ip) fd.append("remoteip", ip);
  let r: { success?: boolean; hostname?: string; "error-codes"?: string[] } = {};
  try {
    r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: fd }).then((x) => x.json());
  } catch (_e) {
    return resposta(502, { erro: "cloudflare_indisponivel" });
  }
  if (!r.success) return resposta(400, { erro: "verificacao_falhou", codigos: r["error-codes"] ?? [] });
  if (r.hostname && DOMINIOS.length && !DOMINIOS.includes(r.hostname)) return resposta(400, { erro: "dominio", dominio: r.hostname });
  const pr = await fetch(`${SB_URL}/rest/v1/rpc/fn_seg_passe_criar`, {
    method: "POST",
    headers: { apikey: SRK, Authorization: `Bearer ${SRK}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_ip: ip || null, p_host: r.hostname ?? null }),
  });
  if (!pr.ok) return resposta(500, { erro: "passe" });
  return resposta(200, { passe: await pr.json() });
});
