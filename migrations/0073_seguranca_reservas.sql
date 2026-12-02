-- 0073_seguranca_reservas (2/12/2026, conversa "CNB Site e menu digital", a pedido do Carlos)
-- Motivo: a 2/12, entre as 15:35 e as 16:26 (Maputo), um programa fez 50 reservas falsas na festa da praia
-- (5 Normal + 5 VIP cada, nomes inventados, 1 IP Vodacom de Nampula e depois 1 servidor Linode em Milão,
-- navegador falso "Chrome/158") e enviou um PDF falso em cada uma, para a reserva nunca expirar.
-- O limite por telemóvel que já existia não chegava, porque usou um número diferente em cada reserva.
--
-- O que esta migração faz:
-- 1. seg_bloqueios: IP ou telemóvel bloqueados (com data de fim opcional).
-- 2. seg_pedidos: registo de cada reserva online (IP, telemóvel, evento, navegador), para os limites e para investigar.
-- 3. Limites novos em definicoes.limites (o painel pode mudá-los):
--    max_reservas_por_ip_hora (5), max_reservas_por_ip_dia (15), max_reservas_evento_10min (20).
-- 4. fn_criar_encomenda_online passa a verificar os bloqueios e os limites antes de criar a reserva,
--    e a guardar o IP e o navegador também nos consentimentos (antes ficavam vazios).
-- O IP vem do cabeçalho cf-connecting-ip, que a Cloudflare preenche e o cliente não consegue falsificar.

create table if not exists public.seg_bloqueios (
  id bigserial primary key,
  tipo text not null check (tipo in ('ip', 'telemovel')),
  valor text not null,
  motivo text,
  ate timestamptz,
  criado_em timestamptz not null default now(),
  unique (tipo, valor)
);
create table if not exists public.seg_pedidos (
  id bigserial primary key,
  em timestamptz not null default now(),
  accao text not null,
  ip text,
  telemovel text,
  evento_id uuid,
  user_agent text
);
create index if not exists seg_pedidos_ip_em on public.seg_pedidos (ip, em);
create index if not exists seg_pedidos_evento_em on public.seg_pedidos (evento_id, em);
alter table public.seg_bloqueios enable row level security;
alter table public.seg_pedidos enable row level security;
revoke all on public.seg_bloqueios, public.seg_pedidos from anon, authenticated;
revoke all on sequence public.seg_bloqueios_id_seq, public.seg_pedidos_id_seq from anon, authenticated;

create or replace function public.fn_seg_cabecalho(p_nome text) returns text
language sql stable set search_path = public as $$
  select (coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json) ->> lower(p_nome)
$$;

create or replace function public.fn_seg_verificar(p_accao text, p_evento uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_ip text := nullif(trim(split_part(coalesce(fn_seg_cabecalho('cf-connecting-ip'), fn_seg_cabecalho('x-forwarded-for'), ''), ',', 1)), '');
  v_lim jsonb := coalesce(fn_def('limites'), '{}');
begin
  if v_ip is not null and exists (select 1 from seg_bloqueios where tipo = 'ip' and valor = v_ip and (ate is null or ate > now())) then
    raise exception 'Não foi possível concluir a reserva. Contacte-nos pelo 84 626 2054.' using errcode = '22023';
  end if;
  if (v_ip is not null and (select count(*) from seg_pedidos where ip = v_ip and accao = p_accao and em > now() - interval '1 hour')
                            >= coalesce((v_lim->>'max_reservas_por_ip_hora')::int, 5))
     or (v_ip is not null and (select count(*) from seg_pedidos where ip = v_ip and accao = p_accao and em > now() - interval '24 hours')
                            >= coalesce((v_lim->>'max_reservas_por_ip_dia')::int, 15))
     or ((select count(*) from seg_pedidos where evento_id = p_evento and accao = p_accao and em > now() - interval '10 minutes')
                            >= coalesce((v_lim->>'max_reservas_evento_10min')::int, 20)) then
    raise exception 'Recebemos muitos pedidos seguidos. Aguarde alguns minutos e tente de novo, ou contacte-nos pelo 84 626 2054.' using errcode = '22023';
  end if;
  return v_ip;
end $$;

revoke execute on function public.fn_seg_cabecalho(text) from public, anon, authenticated;
revoke execute on function public.fn_seg_verificar(text, uuid) from public, anon, authenticated;

update public.definicoes
   set valor = coalesce(valor, '{}'::jsonb) || '{"max_reservas_por_ip_hora": 5, "max_reservas_por_ip_dia": 15, "max_reservas_evento_10min": 20}'::jsonb,
       actualizado_em = now()
 where chave = 'limites' and not (valor ? 'max_reservas_por_ip_hora');

do $a$
declare d text; n text;
begin
  d := pg_get_functiondef('public.fn_criar_encomenda_online(jsonb,inet,text)'::regprocedure);
  if position('fn_seg_verificar' in d) > 0 then return; end if;
  n := replace(d, 'v_exp timestamptz; v_lote timestamptz;', 'v_exp timestamptz; v_lote timestamptz; v_ip text;');
  if n = d then raise exception '0073: declaração não encontrada'; end if;
  d := n;
  n := replace(d, E'begin\n  if not coalesce((p->>''aceita_termos'')::boolean, false)',
               E'begin\n  v_ip := fn_seg_verificar(''encomenda_online'', (p->>''evento_id'')::uuid);\n'
               || E'  p_ua := left(coalesce(p_ua, fn_seg_cabecalho(''user-agent'')), 300);\n'
               || E'  if p_ip is null and v_ip ~ ''^[0-9a-fA-F:.]+$'' then p_ip := v_ip::inet; end if;\n'
               || E'  if not coalesce((p->>''aceita_termos'')::boolean, false)');
  if n = d then raise exception '0073: início da função não encontrado'; end if;
  d := n;
  n := replace(d, E'  r := fn_criar_encomenda(p || jsonb_build_object(''canal'', ''online'', ''entrega'', ''whatsapp''));\n',
               E'  r := fn_criar_encomenda(p || jsonb_build_object(''canal'', ''online'', ''entrega'', ''whatsapp''));\n'
               || E'  insert into seg_pedidos (accao, ip, telemovel, evento_id, user_agent)\n'
               || E'  values (''encomenda_online'', v_ip, fn_norm_telemovel(p->''cliente''->>''telemovel''), (p->>''evento_id'')::uuid, p_ua);\n');
  if n = d then raise exception '0073: chamada a fn_criar_encomenda não encontrada'; end if;
  execute n;
end $a$;

-- bloqueios do ataque de 2/12: o servidor em Milão (permanente) e o IP móvel de Nampula (7 dias, porque
-- os IP móveis são partilhados por muitos clientes da mesma rede e mudam de dono)
insert into public.seg_bloqueios (tipo, valor, motivo, ate) values
  ('ip', '172.238.229.155', 'Reservas falsas automáticas na festa da praia a 2/12/2026 (servidor Linode, Milão)', null),
  ('ip', '197.235.67.224', 'Reservas falsas automáticas na festa da praia a 2/12/2026 (Vodacom, Nampula)', now() + interval '7 days')
on conflict (tipo, valor) do nothing;
