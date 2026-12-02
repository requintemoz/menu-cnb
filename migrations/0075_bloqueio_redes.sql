-- 0075_bloqueio_redes (2/12/2026, 17h30): o atacante voltou às 17:17 de outro servidor Linode (172.234.96.158),
-- com navegador falso "Turkey" e nomes inventados, e fez 5 reservas até o limite por IP o travar.
-- 1. Bloqueio de redes inteiras (tipo 'rede', em notação CIDR): a rede da Akamai/Linode 172.232.0.0/13,
--    que inclui os dois servidores usados. Clientes reais não reservam a partir de servidores alugados.
-- 2. Reservas online só de navegadores: o navegador declarado tem de começar por Mozilla/ ou Opera/
--    (todos os navegadores de telemóvel e computador, incluindo Opera Mini).
-- 3. Limites mais apertados até a verificação anti-robô (0074) estar ligada: 2 reservas por IP por hora,
--    4 por dia e 4 por evento em cada 10 minutos.

alter table public.seg_bloqueios drop constraint if exists seg_bloqueios_tipo_check;
alter table public.seg_bloqueios add constraint seg_bloqueios_tipo_check check (tipo in ('ip', 'telemovel', 'rede'));

create or replace function public.fn_seg_verificar(p_accao text, p_evento uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_ip text := nullif(trim(split_part(coalesce(fn_seg_cabecalho('cf-connecting-ip'), fn_seg_cabecalho('x-forwarded-for'), ''), ',', 1)), '');
  v_lim jsonb := coalesce(fn_def('limites'), '{}');
  v_ua text := coalesce(fn_seg_cabecalho('user-agent'), '');
begin
  if v_ip is not null and exists (select 1 from seg_bloqueios where (ate is null or ate > now()) and
       ((tipo = 'ip' and valor = v_ip) or (tipo = 'rede' and v_ip ~ '^[0-9a-fA-F:.]+$' and v_ip::inet <<= valor::cidr))) then
    raise exception 'Não foi possível concluir a reserva. Contacte-nos pelo 84 626 2054.' using errcode = '22023';
  end if;
  if v_ip is not null and v_ua !~ '^(Mozilla|Opera)/' then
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
revoke execute on function public.fn_seg_verificar(text, uuid) from public, anon, authenticated;

-- o navegador declarado pela página (p_ua) também tem de ser um navegador
do $a$
declare d text; n text;
begin
  d := pg_get_functiondef('public.fn_criar_encomenda_online(jsonb,inet,text)'::regprocedure);
  if position('(Mozilla|Opera)' in d) > 0 then return; end if;
  n := replace(d, E'  p_ua := left(coalesce(p_ua, fn_seg_cabecalho(''user-agent'')), 300);\n',
               E'  p_ua := left(coalesce(p_ua, fn_seg_cabecalho(''user-agent'')), 300);\n'
               || E'  if v_ip is not null and coalesce(p_ua, '''') !~ ''^(Mozilla|Opera)/'' then raise exception ''Não foi possível concluir a reserva. Contacte-nos pelo 84 626 2054.'' using errcode = ''22023''; end if;\n');
  if n = d then raise exception '0075: linha do p_ua não encontrada'; end if;
  execute n;
end $a$;

update public.definicoes set valor = valor || '{"max_reservas_por_ip_hora": 2, "max_reservas_por_ip_dia": 4, "max_reservas_evento_10min": 4}'::jsonb, actualizado_em = now()
 where chave = 'limites';

insert into public.seg_bloqueios (tipo, valor, motivo, ate) values
  ('rede', '172.232.0.0/13', 'Servidores Akamai/Linode usados nos ataques de 2/12/2026 (Milão e 172.234.96.158)', null),
  ('ip', '172.234.96.158', 'Reservas falsas automáticas na festa da praia a 2/12/2026, 17:17 (navegador falso "Turkey")', null)
on conflict (tipo, valor) do nothing;
