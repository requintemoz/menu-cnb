-- 0072: Facebook e Tripadvisor no ecrã de agradecimento do menu das mesas (ao lado do Google e do Instagram).
insert into menu_config (chave, valor, nota)
select 'link_facebook', 'https://www.facebook.com/profile.php?id=61577727187553', 'Página de Facebook da Requinte (ecrã de agradecimento do menu)'
where not exists (select 1 from menu_config where chave = 'link_facebook');
insert into menu_config (chave, valor, nota)
select 'link_tripadvisor', 'https://www.tripadvisor.com/Restaurant_Review-g298353-d2418050-Reviews-Clube_Nautico-Beira_Sofala_Province.html', 'Página do Tripadvisor (ecrã de agradecimento do menu)'
where not exists (select 1 from menu_config where chave = 'link_tripadvisor');
do $a$ declare d text; n text; begin
  d := pg_get_functiondef('public.menu_publico()'::regprocedure);
  if position('''tripadvisor''' in d) > 0 then return; end if;
  n := replace(d, '''instagram'', menu_cfg(''link_instagram''),', '''instagram'', menu_cfg(''link_instagram''), ''facebook'', menu_cfg(''link_facebook''), ''tripadvisor'', menu_cfg(''link_tripadvisor''),');
  if n = d then raise exception 'menu_publico: não encontrei o sítio do Instagram'; end if;
  execute n;
end $a$;
