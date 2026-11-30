-- 0071: panfletos do site também em inglês (titulo_en, quando_texto_en, texto_en, link_texto_en),
-- para a página inglesa requinte.co.mz/en/. Os eventos dos bilhetes só têm português; a página traduz os nomes conhecidos.
create or replace function public.fn_panfletos_site()
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public', 'extensions'
as $function$
  with me as (
    select m.*, (select i->>'url' from jsonb_array_elements(coalesce(m.imagens, '[]')) i where coalesce((i->>'promo')::boolean, false) is false limit 1) cartaz
    from menu_eventos m where m.activo and menu_data_op() between m.inicio and m.fim
  ),
  url as (select 'https://requintemoz.github.io/menu-cnb/'::text base_menu, 'https://bilhetes.requinte.co.mz/comprar/?e='::text base_compra),
  b as (
    select 0 grupo, (e->>'inicio_em')::timestamptz ord, jsonb_build_object(
      'titulo', e->>'nome', 'slug', e->>'slug', 'inicio', e->>'inicio_em', 'portas', e->>'portas_em', 'local', e->>'local',
      'imagem', coalesce(nullif(e->>'imagem_url', ''),
        (select case when me.cartaz ~ '^https?://' then me.cartaz else url.base_menu || ltrim(me.cartaz, '/') end
           from me where me.bilhetes_slug = e->>'slug' and me.cartaz is not null limit 1)),
      'link', url.base_compra || (e->>'slug'), 'link_texto', 'Comprar bilhetes', 'link_texto_en', 'Buy tickets', 'bilhetes', true) j
    from jsonb_array_elements(fn_eventos_publicos()) e, url
  ),
  m as (
    select 1 grupo, me.inicio::timestamptz ord, jsonb_build_object(
      'titulo', me.titulo, 'quando_texto', me.quando, 'texto', me.texto,
      'titulo_en', nullif(me.titulo_en, ''), 'quando_texto_en', nullif(me.quando_en, ''), 'texto_en', nullif(me.texto_en, ''),
      'imagem', case when me.cartaz ~ '^https?://' then me.cartaz else url.base_menu || ltrim(me.cartaz, '/') end,
      'link', nullif(me.link, ''), 'link_texto', coalesce(nullif(me.link_texto, ''), 'Saber mais'),
      'link_texto_en', coalesce(nullif(me.link_texto_en, ''), case when coalesce(nullif(me.link_texto, ''), 'Saber mais') = 'Saber mais' then 'Find out more' end), 'bilhetes', false) j
    from me, url where coalesce(me.bilhetes_slug, '') = '' and me.cartaz is not null
  )
  select coalesce(jsonb_agg(x.j order by x.grupo, x.ord), '[]') from (select * from b union all select * from m) x;
$function$;
