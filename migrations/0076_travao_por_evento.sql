-- 0076_travao_por_evento (2/12/2026): enquanto a verificação anti-robô (0074) não está ligada na página,
-- cada evento aceita no máximo 40 bilhetes em reservas online novas por pagar, por hora
-- (definicoes.limites.max_bilhetes_reservados_evento_hora). A procura real fica muito abaixo disto;
-- um ataque com IP sempre diferentes fica limitado a 40 bilhetes por hora em vez de esgotar o evento.
do $a$
declare d text; n text;
begin
  d := pg_get_functiondef('public.fn_seg_verificar(text,uuid)'::regprocedure);
  if position('max_bilhetes_reservados_evento_hora' in d) > 0 then return; end if;
  n := replace(d, E'  return v_ip;\nend',
    E'  if (select coalesce(sum(i.quantidade), 0) from encomendas e join encomenda_itens i on i.encomenda_id = e.id\n'
    || E'      where e.evento_id = p_evento and e.canal = ''online'' and e.estado = ''reservada'' and e.criado_em > now() - interval ''1 hour'')\n'
    || E'     >= coalesce((v_lim->>''max_bilhetes_reservados_evento_hora'')::int, 40) then\n'
    || E'    raise exception ''Recebemos muitas reservas na última hora. Tente de novo mais tarde ou contacte-nos pelo 84 626 2054.'' using errcode = ''22023'';\n'
    || E'  end if;\n  return v_ip;\nend');
  if n = d then raise exception '0076: fim da função não encontrado'; end if;
  execute n;
end $a$;
revoke execute on function public.fn_seg_verificar(text, uuid) from public, anon, authenticated;
update public.definicoes set valor = valor || '{"max_bilhetes_reservados_evento_hora": 40}'::jsonb, actualizado_em = now()
 where chave = 'limites' and not (valor ? 'max_bilhetes_reservados_evento_hora');
