-- 0078_validacao_reservas (2/12/2026, 22h, conversa "CNB Site e menu digital", a pedido do Carlos)
-- A reserva das 18:21 passou a verificação anti-robô a partir de uma ligação TVCabo em Moçambique, com o nome
-- "@&$&&@&", o telemóvel +258 89 000 1546 (o prefixo 89 não existe), um navegador falso e o mesmo PDF (o mesmo MD5)
-- das reservas falsas das 17:17. Foi cancelada à mão. Para travar estes casos sem afectar clientes reais:
-- 1. Reservas online: o nome tem de ter pelo menos duas letras (incluindo letras acentuadas e caracteres chineses) e
--    um número moçambicano (+258) tem de ser de telemóvel (82 a 87, 9 algarismos). Os números estrangeiros continuam
--    aceites. Só no canal online; as vendas feitas pela equipa não mudam.
-- 2. Comprovativos: o mesmo ficheiro (a mesma impressão digital guardada pelo Storage) não serve para duas reservas.

create or replace function public.fn_seg_validar_cliente(c jsonb) returns void
language plpgsql stable security definer set search_path = public, extensions as $$
declare v_tel text;
begin
  if coalesce(c->>'nome', '') !~ '[[:alpha:]].*[[:alpha:]]' then
    raise exception 'Indique o seu nome.' using errcode = '22023';
  end if;
  v_tel := fn_norm_telemovel(c->>'telemovel');
  if v_tel like '+258%' and v_tel !~ '^\+2588[2-7][0-9]{7}$' then
    raise exception 'O número de telemóvel não é válido. Indique um número moçambicano começado por 82, 83, 84, 85, 86 ou 87, ou um número estrangeiro com o indicativo do país.' using errcode = '22023';
  end if;
end $$;
revoke execute on function public.fn_seg_validar_cliente(jsonb) from public, anon, authenticated;

do $a$
declare d text; n text;
begin
  -- 1. validação do cliente nas reservas online (logo a seguir ao controlo do navegador)
  d := pg_get_functiondef('public.fn_criar_encomenda_online(jsonb,inet,text)'::regprocedure);
  if position('fn_seg_validar_cliente' in d) = 0 then
    n := replace(d, E'  if p_ip is null and v_ip ~ ',
                    E'  perform fn_seg_validar_cliente(p->''cliente'');\n  if p_ip is null and v_ip ~ ');
    if n = d then raise exception '0078: linha do p_ip não encontrada em fn_criar_encomenda_online'; end if;
    execute n;
  end if;

  -- 2. comprovativo repetido noutra reserva
  d := pg_get_functiondef('public.fn_registar_comprovativo(text,text,text,text,integer)'::regprocedure);
  if position('eTag' in d) = 0 then
    n := replace(d, E'  if en.estado <> ''reservada'' then',
                    E'  if exists (select 1 from storage.objects o1\n'
                 || E'             join storage.objects o2 on o2.bucket_id = ''comprovativos'' and o2.name <> o1.name and o2.metadata->>''eTag'' = o1.metadata->>''eTag''\n'
                 || E'             join comprovativos c2 on c2.caminho = o2.name\n'
                 || E'             where o1.bucket_id = ''comprovativos'' and o1.name = p_caminho and coalesce(o1.metadata->>''eTag'', '''') <> ''''\n'
                 || E'               and c2.encomenda_id <> en.id) then\n'
                 || E'    raise exception ''Este comprovativo já foi enviado noutra reserva. Se pagou várias reservas numa só transferência, contacte-nos pelo 84 626 2054.'' using errcode = ''22023'';\n'
                 || E'  end if;\n'
                 || E'  if en.estado <> ''reservada'' then');
    if n = d then raise exception '0078: linha do estado não encontrada em fn_registar_comprovativo'; end if;
    execute n;
  end if;
end $a$;
