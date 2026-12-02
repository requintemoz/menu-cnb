-- 0074_turnstile_reservas (2/12/2026, conversa "CNB Site e menu digital", a pedido do Carlos)
-- Verificação anti-robô (Cloudflare Turnstile) nas reservas online, depois do ataque de 2/12 (ver 0073).
-- Fluxo: a página de compra mostra o widget do Turnstile; antes de reservar, envia o token à função
-- `turnstile` (Edge Function), que o confirma na Cloudflare com o segredo TURNSTILE_SECRET e devolve um
-- passe de uso único (válido 10 minutos). fn_criar_encomenda_online só aceita a reserva com um passe válido
-- quando definicoes.seguranca.turnstile_activo = true. Fica desligado até a página nova estar publicada.

create table if not exists public.seg_passes (
  passe text primary key,
  criado_em timestamptz not null default now(),
  usado_em timestamptz,
  ip text,
  host text
);
create index if not exists seg_passes_criado on public.seg_passes (criado_em);
alter table public.seg_passes enable row level security;
revoke all on public.seg_passes from anon, authenticated;

create or replace function public.fn_seg_passe_criar(p_ip text, p_host text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v text := encode(extensions.gen_random_bytes(16), 'hex');
begin
  delete from seg_passes where criado_em < now() - interval '2 days';
  insert into seg_passes (passe, ip, host) values (v, left(p_ip, 60), left(p_host, 120));
  return v;
end $$;
revoke execute on function public.fn_seg_passe_criar(text, text) from public, anon, authenticated;
grant execute on function public.fn_seg_passe_criar(text, text) to service_role;

insert into public.definicoes (chave, valor, actualizado_em)
select 'seguranca', '{"turnstile_activo": false}'::jsonb, now()
where not exists (select 1 from public.definicoes where chave = 'seguranca');

do $a$
declare d text; n text;
begin
  d := pg_get_functiondef('public.fn_criar_encomenda_online(jsonb,inet,text)'::regprocedure);
  if position('seg_passes' in d) > 0 then return; end if;
  n := replace(d, E'  v_ip := fn_seg_verificar(''encomenda_online'', (p->>''evento_id'')::uuid);\n',
               E'  v_ip := fn_seg_verificar(''encomenda_online'', (p->>''evento_id'')::uuid);\n'
               || E'  if coalesce((fn_def(''seguranca'')->>''turnstile_activo'')::boolean, false) then\n'
               || E'    update seg_passes set usado_em = now() where passe = coalesce(p->>''passe'', '''') and usado_em is null and criado_em > now() - interval ''10 minutes'';\n'
               || E'    if not found then raise exception ''A verificação de segurança expirou ou não foi feita. Confirme de novo a verificação acima do botão e volte a carregar em Reservar.'' using errcode = ''22023''; end if;\n'
               || E'  end if;\n');
  if n = d then raise exception '0074: chamada a fn_seg_verificar não encontrada (aplicar a 0073 primeiro)'; end if;
  d := n;
  n := replace(d, 'r := fn_criar_encomenda(p || jsonb_build_object(', 'r := fn_criar_encomenda((p - ''passe'') || jsonb_build_object(');
  if n = d then raise exception '0074: chamada a fn_criar_encomenda não encontrada'; end if;
  execute n;
end $a$;
