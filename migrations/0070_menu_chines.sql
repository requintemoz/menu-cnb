-- =============================================================================
-- 0070: chinês simplificado no menu digital, da mesma forma que o inglês.
--   Colunas _zh em menu_extra (nome, descrição, secção), menu_destaques e menu_eventos;
--   textos da Config em chinês; dados do Vivino em chinês; menuPublico passa os campos _zh.
--   Aproveita para preencher em inglês os nomes dos artigos e das secções que faltavam
--   (só onde estavam vazios) e os destaques activos.
-- =============================================================================
alter table menu_extra add column if not exists nome_zh text, add column if not exists descricao_zh text, add column if not exists seccao_zh text;
alter table menu_destaques add column if not exists titulo_zh text, add column if not exists texto_zh text;
alter table menu_eventos add column if not exists titulo_zh text, add column if not exists texto_zh text, add column if not exists quando_zh text,
  add column if not exists link_texto_zh text, add column if not exists promo_titulo_zh text, add column if not exists promo_premio_zh text;

CREATE OR REPLACE FUNCTION public.menu_publico()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_menu jsonb; v_regras jsonb; v_obrig text[]; v_unica text[];
begin
  v_obrig := case when menu_cfg_existe('mod_obrigatorio') then array(select lower(x) from unnest(menu_lista(menu_cfg('mod_obrigatorio'))) x) else array['ponto da carne', 'tipo de chá'] end;
  v_unica := case when menu_cfg_existe('mod_escolha_unica') then array(select lower(x) from unnest(menu_lista(menu_cfg('mod_escolha_unica'))) x) else array['temperatura', 'como servir'] end;
  with it as (
    select a.*, e.nome_en, e.descricao_pt, e.descricao_en, e.etiquetas, e.foto_url, e.seccao_en, e.vivino, e.nome_zh, e.descricao_zh, e.seccao_zh,
      coalesce(nullif(btrim(e.seccao), ''), a.categoria) sec, coalesce(e.ordem, 9999) ord
    from menu_artigos a left join menu_extra e on e.item_id = a.item_id
    where a.activo and not coalesce(e.oculto, false) and btrim(coalesce(e.seccao, '')) <> ''),
  sec as (
    select sec, min(ord) ord, max(nullif(btrim(seccao_en), '')) sec_en, max(nullif(btrim(seccao_zh), '')) sec_zh,
      jsonb_agg(jsonb_build_object('id', item_id, 'nome', nome, 'nome_en', coalesce(nome_en, ''), 'nome_zh', coalesce(nome_zh, ''), 'cat', sec, 'preco', preco, 'sku', sku,
        'variantes', variantes,
        'modificadores', (select coalesce(jsonb_agg(g || jsonb_build_object('obrigatorio', lower(btrim(g->>'nome')) = any(v_obrig),
                            'unica', lower(btrim(g->>'nome')) = any(v_obrig) or lower(btrim(g->>'nome')) = any(v_unica))), '[]') from jsonb_array_elements(modificadores) g),
        'descricao', coalesce(descricao_pt, ''), 'descricao_en', coalesce(descricao_en, ''), 'descricao_zh', coalesce(descricao_zh, ''),
        'etiquetas', case when coalesce(etiquetas, '') = '' then '[]'::jsonb else (select coalesce(jsonb_agg(btrim(x)), '[]') from regexp_split_to_table(etiquetas, '[,|]') x) end,
        'ordem', ord, 'foto', coalesce(foto_url, ''), 'vivino', vivino) order by ord, nome) itens
    from it group by sec)
  select coalesce(jsonb_agg(jsonb_build_object('nome', sec, 'nome_en', coalesce(sec_en, ''), 'nome_zh', coalesce(sec_zh, ''), 'itens', itens, 'ordem', ord) order by ord, sec), '[]') into v_menu from sec;

  select coalesce(jsonb_object_agg(a, jsonb_build_object('itens', s, 'horario', h)), '{}') into v_regras from (
    select menu_ref(r.artigo_id, r.artigo) a, r.horario h,
      (select coalesce(jsonb_agg(x) filter (where x <> ''), '[]') from unnest(array[menu_ref(r.sugestao_1_id, r.sugestao_1), menu_ref(r.sugestao_2_id, r.sugestao_2), menu_ref(r.sugestao_3_id, r.sugestao_3)]) x) s
    from menu_regras r) z where a <> '';

  return jsonb_build_object('menu', v_menu, 'regras', v_regras, 'destaques', menu_destaques_activos(),
    'lembretes', jsonb_build_object('bebidas', menu_ref_lista('lembrete_bebidas'), 'sobremesa', menu_ref_lista('lembrete_sobremesa')),
    'principais', to_jsonb(string_to_array(menu_cfg('categorias_principais'), '|')), 'sobremesas', to_jsonb(string_to_array(menu_cfg('categorias_sobremesa'), '|')),
    'textos', jsonb_build_object('boas_vindas', menu_cfg('texto_boas_vindas'), 'garcom_vem', menu_cfg('texto_garcom_vem'), 'indisponivel', menu_cfg('texto_indisponivel'),
      'boas_vindas_en', menu_cfg('texto_boas_vindas_en'), 'garcom_vem_en', menu_cfg('texto_garcom_vem_en'), 'indisponivel_en', menu_cfg('texto_indisponivel_en'),
      'boas_vindas_zh', menu_cfg('texto_boas_vindas_zh'), 'garcom_vem_zh', menu_cfg('texto_garcom_vem_zh'), 'indisponivel_zh', menu_cfg('texto_indisponivel_zh')),
    'wifi', jsonb_build_object('nome', menu_cfg('wifi_nome'), 'senha', menu_cfg('wifi_senha')), 'nome', menu_cfg('nome_restaurante'), 'clube', menu_cfg('nome_clube'),
    'motivos', '["Preciso de ajuda","Outro"]'::jsonb,
    'eventos', menu_eventos_activos(),
    'fid', jsonb_build_object('google', menu_cfg('link_avaliacao_google'), 'instagram', menu_cfg('link_instagram'), 'agradecimento', menu_cfg('texto_agradecimento'), 'agradecimento_en', menu_cfg('texto_agradecimento_en'), 'agradecimento_zh', menu_cfg('texto_agradecimento_zh'),
      'escaloes', menu_escaloes(), 'promos', menu_promos_publico(), 'aniversario', true));
end $function$;

CREATE OR REPLACE FUNCTION public.menu_destaques_activos()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'tipo', d.tipo, 'titulo', d.titulo, 'texto', d.texto, 'titulo_en', d.titulo_en, 'texto_en', d.texto_en, 'titulo_zh', d.titulo_zh, 'texto_zh', d.texto_zh,
    'item', menu_ref(d.item_id, d.item), 'so_membros', d.so_membros, 'fim', case when d.fim is null then '' else to_char(d.fim, 'YYYY-MM-DD') || 'T23:59:59' end) order by d.id), '[]')
  from menu_destaques d
  where d.activo and (d.inicio is null or menu_local()::date >= d.inicio) and (d.fim is null or menu_local()::date <= d.fim)
    and (btrim(d.dias_semana) = '' or extract(isodow from menu_local())::text = any(string_to_array(replace(d.dias_semana, ' ', ''), ',')))
    and (position('-' in d.horario) = 0 or to_char(menu_local(), 'HH24:MI') between btrim(split_part(d.horario, '-', 1)) and btrim(split_part(d.horario, '-', 2)));
$function$;

CREATE OR REPLACE FUNCTION public.menu_eventos_activos()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v jsonb; b jsonb := '[]'; m jsonb := '{}';
begin
  if to_regclass('public.eventos') is not null then
    execute $q$
      select coalesce(jsonb_object_agg(e.slug, jsonb_build_object('id', 'b-' || e.slug, 'titulo', e.nome, 'titulo_en', '', 'titulo_zh', '', 'texto', '', 'texto_en', '', 'texto_zh', '',
          'detalhe', left(coalesce(e.descricao, ''), 1200), 'quando', e.inicio_em, 'local', coalesce(e."local", ''), 'bilhetes', true, 'idade', e.idade_minima,
          'imagens', case when coalesce(e.imagem_url, '') <> '' then jsonb_build_array(jsonb_build_object('url', e.imagem_url, 'alt', e.nome)) else '[]'::jsonb end,
          'compra', coalesce(menu_cfg('eventos_url_compra'), '') || e.slug, 'ord', to_char(e.inicio_em, 'YYYYMMDDHH24MI'))), '{}')
      from eventos e
      where e.estado::text = 'a_venda' and coalesce(e.fim_em, e.inicio_em + interval '8 hours') > now()
    $q$ into m;
  end if;
  select coalesce(jsonb_agg(x.j order by x.d, x.id), '[]') into v from (
    select e.fim d, e.id, jsonb_build_object('id', e.id, 'titulo', e.titulo, 'titulo_en', e.titulo_en, 'titulo_zh', e.titulo_zh, 'texto', e.texto, 'texto_en', e.texto_en, 'texto_zh', e.texto_zh,
      'quando', e.quando, 'quando_en', e.quando_en, 'quando_zh', e.quando_zh, 'imagens', e.imagens,
      'link', nullif(e.link, ''), 'link_texto', e.link_texto, 'link_texto_en', e.link_texto_en, 'link_texto_zh', e.link_texto_zh,
      'compra', m->e.bilhetes_slug->>'compra', 'detalhe', m->e.bilhetes_slug->>'detalhe', 'idade', m->e.bilhetes_slug->'idade',
      'promo', case when e.promo_qtd > 0 and cardinality(e.promo_itens) > 0 and menu_data_op() <= coalesce(e.promo_ate, e.fim) then
        jsonb_build_object('itens', to_jsonb(e.promo_itens), 'qtd', e.promo_qtd, 'ate', e.promo_ate, 'titulo', e.promo_titulo, 'titulo_en', e.promo_titulo_en, 'titulo_zh', e.promo_titulo_zh,
          'premio', e.promo_premio, 'premio_en', e.promo_premio_en, 'premio_zh', e.promo_premio_zh) end) j
    from menu_eventos e where e.activo and menu_data_op() between e.inicio and e.fim) x;
  select coalesce(jsonb_agg(k.value - 'ord' order by k.value->>'ord'), '[]') into b from jsonb_each(m) k
    where not (k.key = any(string_to_array(coalesce(menu_cfg('eventos_fora_do_menu'), ''), '|')))
      and not exists (select 1 from menu_eventos e where e.activo and e.bilhetes_slug = k.key and menu_data_op() between e.inicio and e.fim);
  return v || b;
end $function$;

-- nomes e descrições dos artigos (287 artigos do menu de 29/11)
update menu_extra e set nome_en = coalesce(nullif(btrim(e.nome_en), ''), v.nome_en), nome_zh = v.nome_zh, descricao_zh = nullif(v.descricao_zh, '')
from (values
  ('6d9fab23-69ec-4c62-bf9c-df5ca6008890', 'Chicken and cheese samosas (3)', '鸡肉芝士三角酥（3个）', '三个三角酥，内馅为鸡胸肉和芝士。'),
  ('ab4846fe-94ba-4671-88cb-470448041aac', 'Prawn rissoles (3)', '鲜虾酥饺（3个）', '三个鲜虾酥饺，配洋葱、大蒜和新鲜香草。'),
  ('bd3c2f0e-da8c-4022-a351-b2c58deb51de', 'Beef samosas (3)', '牛肉三角酥（3个）', '三个印度香料牛肉三角酥。'),
  ('21c9cab2-145f-4c8e-a799-4e6760e1a1f3', 'Garlic prawns', '蒜香大虾', '大蒜白葡萄酒香草烹大虾，配面包片。'),
  ('8074696e-7956-4570-81ec-181b4b0e2cb2', 'Vegetable spring rolls (3)', '蔬菜春卷（3个）', '三个蔬菜春卷（胡萝卜、卷心菜和甜椒），配中式酱汁。'),
  ('e68d17fa-c22c-4510-9834-a72f1eed2cb9', 'Couvert (bread and starters)', '餐前小食拼盘', '橄榄、芝士、烤面包和黄油。'),
  ('553a5be4-39dc-4d46-b07f-d87e6945c153', 'Garlic bread with cheese', '芝士蒜香面包', ''),
  ('90fdaefc-ca24-4376-875d-f173c0e9ff0f', 'Caldo verde soup', '葡式青菜汤（Caldo Verde）', '葡式羽衣甘蓝土豆汤。每日汤品不同，请询问服务员。'),
  ('fdf6c4e4-c900-4e93-9b42-44a81a399308', 'Vegetable soup', '蔬菜汤', '蔬菜汤。每日汤品不同，请询问服务员。'),
  ('2261516e-75c2-4806-9032-f3cb2c41f29c', 'Bean soup', '豆子汤', '豆子汤。每日汤品不同，请询问服务员。'),
  ('7795944c-7c2b-4d11-b317-8182d0958e7b', 'Clams Bulhão Pato', '葡式蒜香蛤蜊', '葡式蛤蜊，以大蒜和香菜酱汁烹制。推荐搭配：起泡酒或清爽白葡萄酒。'),
  ('8270f4bb-8fef-4ba0-8cb4-610477cf1f88', 'Stewed chicken gizzards', '炖鸡胗', '炖鸡胗，作为下酒小吃。'),
  ('ae878eb6-5424-4a08-a68b-3ac8a304c9f8', 'Fish head', '鱼头', '鱼头，作为下酒小吃。'),
  ('8ce4f728-4ce1-4da7-9f76-cdc6835c40f3', 'Steamed crab', '清蒸螃蟹', '清蒸螃蟹，配柠檬。'),
  ('c2221e3a-9518-4f53-9646-55936ec750f9', 'Fried squid heads', '炸鱿鱼头', '炸鱿鱼头，作为下酒小吃。'),
  ('0bf93fd1-3a59-4062-88de-c496f2f71804', 'Fried marora', '炸小鱼（Marora）', '炸小鱼，当地特色。'),
  ('3cd3368f-82e2-454d-8a43-f86fcc925b65', 'Fish steak with rice, potatoes and salad', '烤鱼排配米饭、土豆和沙拉', '烤鱼排（石斑鱼或红鲷鱼），配米饭、土豆和沙拉。推荐搭配：葡萄牙绿酒或清爽白葡萄酒。'),
  ('28d5e1fb-8f88-417a-ae00-e00414b582ae', 'Grilled squid with rice, potatoes and salad', '烤鱿鱼配米饭、土豆和沙拉', '烤鱿鱼，配米饭、土豆和沙拉。推荐搭配：霞多丽或长相思。'),
  ('08b45596-e748-4d53-8867-42bf39cfedaa', 'Fried or grilled prawns', '炸虾或烤虾', '大虾，可选油炸或烧烤。推荐搭配：长相思。'),
  ('4a23ad48-6eff-4e95-af51-1f397b7b6b14', 'Grouper or red snapper fillet with rice and potatoes', '石斑鱼或红鲷鱼柳配米饭和土豆', '石斑鱼或红鲷鱼柳，配米饭和土豆。'),
  ('ff78b560-0a73-4978-8311-bf9264cbd75d', 'Grilled tiger prawns', '烤虎虾', '烤虎虾。推荐搭配：霞多丽。'),
  ('e02aef9e-7e8f-4bf2-b18e-75e85e7ee0c2', 'Whole fish for 1, with rice, potatoes and salad', '整条鱼（1人份）配米饭、土豆和沙拉', '一人份整条鱼，配米饭、土豆和沙拉。'),
  ('bcd0fac9-5c69-4f38-aedb-201f6c8d3fea', 'Whole fish for 2, with rice, potatoes and salad', '整条鱼（2人份）配米饭、土豆和沙拉', '两人份整条鱼，配土豆、米饭和沙拉。'),
  ('f96114a3-c85a-42ee-b9f8-8695a8abeeaf', 'Seafood platter (for 2)', '海鲜拼盘（2人份）', '两人份海鲜盛宴：虎虾、鱼排、鱿鱼、蛤蜊和螃蟹。推荐搭配：清爽白葡萄酒或起泡酒。'),
  ('918c6fad-38c3-4b5f-bc5c-0c49657b00b9', 'Seafood platter (for 4)', '海鲜拼盘（4人份）', '四人份海鲜盛宴：虎虾、鱼排、鱿鱼、蛤蜊和螃蟹。推荐搭配：清爽白葡萄酒或起泡酒。'),
  ('cd868963-9935-44e2-92f6-7a0c7e0c8f7c', 'Brazilian-style picanha', '巴西式烤牛臀肉（Picanha）', '巴西式牛臀肉（300克），配米饭、黑豆、炒青菜和土豆。推荐搭配：赤霞珠或西拉。'),
  ('363445f1-e31e-49c5-8081-63767456d202', 'T-Bone steak', 'T骨牛排', 'T骨牛排。推荐搭配：西拉。'),
  ('d844aca3-7be0-4427-9a8c-17eaf3e0d80d', 'Pork chop', '猪排', '猪排。'),
  ('c64f1e5f-7492-487b-9293-e6244a5bae6d', 'Portuguese-style steak', '葡式牛排', '葡式牛排：牛臀肉配培根和煎蛋，淋葡萄酒酱汁。'),
  ('1e14ab5e-cd35-4546-8c87-95905b345732', 'Grilled pork belly', '烤五花肉', '烤五花肉。'),
  ('447857b2-09ae-4f78-9948-6a4c4b728e6e', 'Filet mignon with pepper sauce', '菲力牛排配黑椒汁', '菲力牛排配黑椒汁。'),
  ('dc1b1f49-ffe1-4233-a3e2-b223ee848396', 'Half grilled chicken', '烤鸡（半只）', '烤半只鸡。'),
  ('de616067-16d6-4176-b165-dcf23724993f', 'Whole grilled chicken', '烤鸡（整只）', '烤整只鸡。'),
  ('809ba3f7-62eb-4147-af9b-8184e9f2ee9e', 'Chicken breast with mushroom and pepper sauce', '鸡胸肉配蘑菇黑椒汁', '鸡胸肉配蘑菇，淋黑椒汁。'),
  ('193429f7-389d-4806-ae17-08cc3ac3d6d9', 'Mixed grill (for 2)', '肉类拼盘（2人份）', '两人份烤肉拼盘：羊肉、五花肉、牛臀肉（Picanha）、里脊、鸡肉和木薯。'),
  ('d89200f9-ffe5-40df-b7a7-6c19e7b70059', 'Mixed grill (for 4)', '肉类拼盘（4人份）', '四人份烤肉拼盘：羊肉、五花肉、牛臀肉（Picanha）、里脊、鸡肉和木薯。'),
  ('3b20d53b-5d95-4ce5-87e6-5938a20447de', 'Steak roll (prego)', '牛排面包', '牛排三明治。'),
  ('7c3e9fb0-d862-41d3-929b-f30f453d02bd', 'Steak on the plate (prego)', '牛排配薯条和煎蛋', '牛排配薯条、煎蛋和面包。'),
  ('3f350c4b-4035-47a4-bbda-35cc683ca45a', 'Ham and cheese toastie', '火腿芝士烤三明治', '火腿芝士烤三明治。'),
  ('743fb937-82aa-48d9-8050-e417c73fc051', 'Beef burger with everything', '豪华牛肉汉堡', '牛肉汉堡全配：煎蛋、生菜、番茄、芝士，配薯条。'),
  ('4cb10702-0546-400b-8e7e-d5f520962a5d', 'Plain beef burger', '简单牛肉汉堡', '简单牛肉汉堡。'),
  ('1cea610d-269e-4e6b-81cd-597fe3ecb0b0', 'English breakfast', '英式早餐', '英式早餐：2个鸡蛋、培根、香肠、番茄、蘑菇、焗豆和面包。'),
  ('27d43965-5ca5-4c32-b578-3b9729e10c41', 'Chicken fingers', '炸鸡柳', '炸鸡柳：裹粉鸡肉条。'),
  ('5cf98a3c-be35-44a4-899e-d460a7f218a3', 'Tomato, onion and pepper omelette', '番茄洋葱甜椒煎蛋卷', '番茄洋葱甜椒煎蛋卷。'),
  ('5f140380-5740-4bf8-914c-c3c6cf2ce501', 'Cheese toastie', '芝士烤三明治', '芝士烤三明治。'),
  ('eb5658f1-5b3a-4f84-9396-dc811ba5b2d2', 'Crispy chicken burger', '香脆鸡肉汉堡', '香脆鸡肉汉堡：裹粉鸡胸、芝士、培根，配薯条。'),
  ('fb36697b-0b07-431a-8c3a-08d355373c4a', 'Ham and cheese omelette', '火腿芝士煎蛋卷', '火腿芝士煎蛋卷。'),
  ('5e92855f-3105-4382-80d6-94bb9add0f5e', 'Pork steak roll (bifana)', '葡式猪排面包', '葡式猪排三明治。'),
  ('b8d1b1f7-6802-4b83-b4de-d572372fbf17', 'Bacon, eggs and chips', '培根煎蛋配薯条', '培根、煎蛋和薯条。'),
  ('cecb515d-8eb7-425a-a067-2ccfb5510c86', 'Chicken salad', '鸡肉沙拉', '鸡肉沙拉。'),
  ('6b77fa82-df07-4e02-b918-60f00484f25c', 'Greek salad', '希腊沙拉', '希腊沙拉：番茄、黄瓜、红洋葱、橄榄、菲达奶酪和苹果。'),
  ('e49a529a-88bb-429c-9e99-bcce33e8fca4', 'Chicken and mushroom fettuccine', '鸡肉蘑菇宽面', '宽面配鸡肉、蘑菇、奶油和马苏里拉芝士。'),
  ('d3c0c78f-79a6-4252-afeb-bc9d39ded942', 'Sweet and sour chicken wings', '糖醋鸡翅', '糖醋鸡翅。'),
  ('532e76f9-488c-4a24-9e74-dd19b7e9e2aa', 'Cereal', '麦片', ''),
  ('327ee9b8-bdec-41ae-8aaa-c74e8f75bbd4', 'Burger combo (for 2)', '汉堡套餐（2人份）', '两人套餐：每人一个汉堡、一份薯条和一罐汽水。'),
  ('eecc7467-2ee7-4165-9624-dcba7947add2', 'Burger combo (for 4)', '汉堡套餐（4人份）', '四人套餐：每人一个汉堡、一份薯条和一罐汽水。'),
  ('3f6fc515-2ec6-46ad-8daf-80b35b9feb95', 'Chicken pizza', '鸡肉披萨', '鸡肉披萨，标准尺寸。'),
  ('d41c02fe-70e5-462c-9bb5-64bf7756479f', 'Tuna pizza', '金枪鱼披萨', '金枪鱼披萨，标准尺寸。'),
  ('ec827fee-ecc2-4cf6-ae87-7530045970ab', 'Portuguese pizza', '葡式披萨', '葡式披萨，标准尺寸。'),
  ('19c519dc-395d-4003-8e64-c04fd6ecc681', 'Margherita pizza', '玛格丽特披萨', '玛格丽特披萨，标准尺寸。'),
  ('4be48115-db54-4a7b-8f6b-2319151251c2', 'Prawn pizza', '鲜虾披萨', '鲜虾披萨，标准尺寸。'),
  ('e6c1af70-bb1b-4f1e-9146-5e1d2b0b601f', 'Mexican pizza', '墨西哥披萨', '墨西哥披萨，标准尺寸。'),
  ('e80a7719-8de2-49c4-b736-9ab9a52aaf81', 'Hawaiian pizza', '夏威夷披萨', '夏威夷披萨，标准尺寸。'),
  ('8fa05571-7437-49a3-8888-d49c6a68143a', 'Chorizo pizza', '西班牙辣香肠披萨', '西班牙辣香肠披萨，标准尺寸。'),
  ('ad43cf7a-1fee-4257-a178-317feda2c331', 'Vegetarian pizza', '素食披萨', '素食披萨，标准尺寸。'),
  ('57f93daf-df3a-492e-b882-98387d2f836b', 'Extra cheese for pizza', '披萨加芝士', '披萨额外加芝士。'),
  ('992677f7-f608-4e03-8f63-677223feb881', 'Extra olives for pizza', '披萨加橄榄', '披萨额外加橄榄。'),
  ('e583911e-ae0f-4c80-8faf-09b4fa71dd2d', 'Chips', '薯条', '配菜：薯条。'),
  ('a6e121f2-eaa0-472e-a808-da8c9c8b0ee5', 'Fresh salad', '新鲜沙拉', '配菜：新鲜沙拉。'),
  ('116b471c-e56c-4bb2-bafd-c8e96fc1cf2f', 'Vegetable rice', '蔬菜饭', '配菜：蔬菜饭。'),
  ('55f4d7b0-1011-4cc5-908b-23762b48d6c8', 'Sautéed vegetables', '清炒时蔬', '配菜：清炒时蔬。'),
  ('a0b24428-e09d-4b72-99f7-81ac46abe12a', 'Extra fried egg', '加煎蛋', '额外加一个煎蛋。'),
  ('6afd654c-901a-43ad-9f64-8e50ddb15ccb', 'Extra cheese (sandwich or egg)', '加芝士（三明治或鸡蛋）', '额外加芝士，用于三明治或鸡蛋。'),
  ('703a3c9c-2f13-440e-8b6e-bac88845cd7c', 'Extra butter', '加黄油', ''),
  ('6216071a-538f-4f59-a0ad-7ad2d3224388', 'Extra black beans', '加黑豆', ''),
  ('31ae5aed-c717-4a04-965d-25dd5008e1a2', 'Ice cream', '冰淇淋', '冰淇淋。'),
  ('5d5da41d-4965-483b-8639-f7c2bddb4528', 'Caramel pudding', '焦糖布丁', '焦糖布丁。'),
  ('d89bf1d5-76da-4645-b870-631cd86d6f85', 'Chocolate mousse', '巧克力慕斯', '巧克力慕斯。'),
  ('a4dd6862-76de-4404-b9a6-cdfd726b908b', 'Strawberry cheesecake', '草莓芝士蛋糕', '草莓芝士蛋糕。'),
  ('f912222f-cd0e-48eb-a22e-efc6b7aa783a', 'Fruit salad', '水果沙拉', '水果沙拉。'),
  ('6b37817a-e663-4dbe-a3e6-b4cc5332a66f', 'Petit gâteau', '熔岩巧克力蛋糕', '熔岩巧克力蛋糕。'),
  ('87b8982b-ea63-480a-82d3-92697340149a', 'Chocolate cake', '巧克力蛋糕', '巧克力蛋糕。'),
  ('bc0208cc-4a15-451e-ba7c-b780ecb6622e', 'Ice cream cake', '冰淇淋蛋糕', ''),
  ('2f83a148-829b-479f-9e2f-2e075c0f7b39', 'Caramel cake', '焦糖蛋糕', ''),
  ('658f61e2-b19a-419f-8dc5-f0e5388f18c0', 'Fresh tropical juice', '热带水果鲜榨汁', '热带水果鲜榨汁。'),
  ('fd519fe6-b558-4935-8d7d-23de3702d95a', 'Fresh orange juice', '鲜榨橙汁', '鲜榨橙汁。'),
  ('12d12c1d-b779-4109-8e05-7c8add77e129', 'Fresh pineapple juice', '鲜榨菠萝汁', '鲜榨菠萝汁。'),
  ('0458c059-35ab-4ab9-a8d1-aa6c39a21e0e', 'Cappy mango 300 ml', 'Cappy 芒果汁 300毫升', 'Cappy 芒果汁，300毫升。'),
  ('d65eb6f6-ce09-406a-9e42-db8238cff61d', 'Cappy passion fruit 300 ml', 'Cappy 百香果汁 300毫升', 'Cappy 百香果汁，300毫升。'),
  ('549d44b2-361d-4416-944b-d62c9840dd47', 'Cappy orange 300 ml (can)', 'Cappy 橙汁 300毫升（罐装）', 'Cappy 橙汁，300毫升罐装。'),
  ('0386fdfb-2aa7-448e-a20e-4a07ba9a52d2', 'Compal or Ceres juice 1 L', 'Compal 或 Ceres 果汁 1升', 'Compal 或 Ceres 果汁，1升。口味请询问服务员。'),
  ('2b28e2a8-a684-4792-bb4e-2ea6153e5363', 'Lemonade', '柠檬水', '柠檬水。'),
  ('06a42d20-f8db-4e4b-97ad-1aed35a51ee9', 'Passion fruit mocktail', '百香果无酒精鸡尾酒', '百香果无酒精鸡尾酒。'),
  ('6b1b98ab-1988-4a7c-9d11-2dfb3b35f973', 'Red berry caipirinha, alcohol-free', '无酒精红莓卡琵莉亚', '无酒精红莓卡琵莉亚。'),
  ('934b6ac2-1ed5-4f5f-ab7e-72a1b684275f', 'Strawberry caipirinha, alcohol-free', '无酒精草莓卡琵莉亚', '无酒精草莓卡琵莉亚。'),
  ('da3520ed-2747-49c7-883a-27228ff4f4de', 'Strawberry daiquiri mocktail', '无酒精草莓代基里', '无酒精草莓代基里（0%）。'),
  ('6d2eb9c3-1f73-4775-9347-67431ea369d8', 'Coca-Cola 330 ml', '可口可乐 330毫升', '可口可乐，罐装。'),
  ('3ee4990c-7599-42ef-a86a-8769fe8d0f26', 'Coca-Cola Zero 330 ml', '零度可口可乐 330毫升', '零度可口可乐，罐装。'),
  ('7a4d53f6-8fd8-4e02-9bf7-19d4a817c5ee', 'Fanta Orange 330 ml', '芬达橙味 330毫升', '芬达橙味，罐装。'),
  ('8c3ecc56-7941-4553-9fda-debdef777231', 'Fanta Pineapple 330 ml', '芬达菠萝味 330毫升', '芬达菠萝味，罐装。'),
  ('b5b3f432-4006-4f1d-af78-1217c1999461', 'Fanta Grape 330 ml', '芬达葡萄味 330毫升', '芬达葡萄味，罐装。'),
  ('b3256d79-97d7-4b42-ade3-03288f46e0fe', 'Sprite 330 ml', '雪碧 330毫升', '雪碧，罐装。'),
  ('0f756330-14fc-4eb2-98bd-f3fd7a9bf78c', 'Sparletta Cream Soda 330 ml', 'Sparletta 奶油苏打 330毫升', 'Sparletta 奶油苏打，罐装。'),
  ('40b691ff-5d33-47e4-aad1-8a6925876dc1', 'Sparletta Strawberry 330 ml', 'Sparletta 草莓汽水 330毫升', 'Sparletta 草莓汽水，罐装。'),
  ('35418636-6a9f-4b30-a0a3-0d858d0a2a10', 'Vumba still water 500 ml', 'Vumba 矿泉水 500毫升', 'Vumba 矿泉水（不含气），500毫升。'),
  ('9d85c15e-0da0-49e0-b269-873e15685668', 'Vumba still water 1.5 L', 'Vumba 矿泉水 1.5升', 'Vumba 矿泉水（不含气），1.5升。'),
  ('31d8e3e5-8d17-40eb-acf2-13d0fbf93e6e', 'Água das Pedras sparkling water', 'Água das Pedras 气泡水', 'Água das Pedras 天然气泡水。'),
  ('7a7e96a9-9832-4faf-a9a9-4c9f08bf8b91', 'Tonic water 330 ml', '汤力水 330毫升', '汤力水，330毫升。'),
  ('dcef2547-13d3-4391-af3d-0aa4c781d5c3', 'Schweppes Ginger Ale', '怡泉姜汁汽水', '怡泉姜汁汽水。'),
  ('84d98735-1494-4a77-87cd-a9180b486c36', 'Twist Lemon 330 ml', 'Twist 柠檬汽水 330毫升', 'Twist 柠檬汽水，330毫升。'),
  ('dc8fa3be-38e5-4363-aa9a-18523bf1be03', 'Dry Lemon 330 ml', 'Dry Lemon 柠檬汽水 330毫升', 'Dry Lemon 柠檬汽水，330毫升。'),
  ('b0c80820-2dda-4fd8-a424-aebe99f27ce8', 'Soda water 330 ml', '苏打水 330毫升', '苏打水，330毫升。'),
  ('ddfaf6a4-9e8f-4b38-92ce-4ecb285b0151', 'Red Bull 250 ml', '红牛 250毫升', '红牛能量饮料，250毫升。'),
  ('e0bb574e-fd79-4768-b90a-08372a69c492', 'Slush', '冰沙', '冰沙饮品。'),
  ('a6561b68-7e48-4afd-b116-a4feee3bb7d7', 'Nutella milkshake', '能多益奶昔', '能多益（Nutella）奶昔。'),
  ('302738c6-3f4f-46a4-a048-efa270a24173', 'Oreo milkshake', '奥利奥奶昔', '奥利奥奶昔。'),
  ('a273d91b-9140-4ff6-b5c5-78e8eef4aa7a', 'Chocolate milkshake', '巧克力奶昔', '巧克力奶昔。'),
  ('b7b24579-7b22-4e9c-b202-a0bca5ce0436', 'Strawberry milkshake', '草莓奶昔', '草莓奶昔。'),
  ('32e3c588-ce70-43af-94ad-7cd63709eec4', 'Vanilla milkshake', '香草奶昔', '香草奶昔。'),
  ('f5569b80-daa4-4e16-af78-0101b938f2d5', 'Bubblegum milkshake', '泡泡糖奶昔', '泡泡糖奶昔。'),
  ('fa958b4b-f176-434e-a64b-dfc65292f301', 'Nutella frappé', '能多益冰沙', '能多益（Nutella）冰沙。'),
  ('d0366720-960e-4bd0-bbd9-a76e893e3c58', 'Oreo frappé', '奥利奥冰沙', '奥利奥冰沙。'),
  ('845e53cd-c5b5-4412-a86e-457cc731d1f7', 'Bar One frappé', 'Bar One 巧克力冰沙', 'Bar One 巧克力冰沙。'),
  ('c286ed29-5d64-4a95-828d-ff43d513f7fd', 'Plain frappé', '原味冰沙', '原味冰沙。'),
  ('23dfeb17-0c98-4681-9c82-49e5e63cd6ab', 'Torrier espresso', 'Torrier 意式浓缩咖啡', 'Torrier 意式浓缩咖啡。'),
  ('ddb5a598-9bda-4e65-bf1e-940b6f98f3e1', 'Torrier decaf espresso', 'Torrier 低咖啡因浓缩咖啡', 'Torrier 低咖啡因浓缩咖啡。'),
  ('4b629bae-db45-40d2-9830-2ff3e85cd0e2', 'Torrier americano', 'Torrier 美式咖啡', 'Torrier 美式咖啡。'),
  ('9054c02d-405b-4888-badf-57a771980d0d', 'Cappuccino', '卡布奇诺', '卡布奇诺。'),
  ('2bacd602-9bea-4133-aa73-9578252245cd', 'Caffè latte (galão)', '拿铁咖啡', '葡式拿铁（galão）。'),
  ('b938f753-48a3-4095-a52e-bdc6b371ad2d', 'Mochaccino', '摩卡咖啡', '摩卡咖啡（咖啡加巧克力）。'),
  ('f7c51900-b2cc-4771-885a-a4b7e7264d51', 'Hot chocolate', '热巧克力', '热巧克力。'),
  ('d4971243-3272-4372-9469-89fa1900cf7f', 'Iced coffee', '冰咖啡', '冰咖啡。'),
  ('5ffdcfc1-0c39-4dd8-95b9-1c0390242d69', 'Tea (teabag)', '袋泡茶', '袋泡茶：红茶、绿茶、洋甘菊、红莓等。品种请询问服务员。'),
  ('66355202-81d5-477e-b269-a0347800253d', 'Passion fruit tea', '百香果茶', '百香果茶。'),
  ('d4774245-e75e-494f-b335-539fae0f933d', 'Fresh mint tea', '鲜薄荷茶', '鲜薄荷茶。'),
  ('c88d49e2-ec58-4b74-a484-2496521200f8', 'Cappuccino (stock)', '卡布奇诺（库存）', ''),
  ('48092538-874f-4fcb-a12a-f619651c4649', 'Passion fruit caipirinha', '百香果卡琵莉亚', '本店招牌卡琵莉亚，以甘蔗酒（cachaça）和当地新鲜百香果调制。'),
  ('546a1132-d512-4764-9be2-3aa7f2159b56', 'Piña colada', '椰林飘香', '椰林飘香：朗姆酒、椰子朗姆酒、菠萝和炼乳。Requinte 招牌饮品。'),
  ('ebc3db6d-83f3-472d-8125-61ccea05002e', 'Red berry caipirinha', '红莓卡琵莉亚', '红莓卡琵莉亚，以甘蔗酒和糖浆调制。'),
  ('ccd3a841-401c-4db5-afa8-b64400ba3118', 'Lime caipirinha', '青柠卡琵莉亚', '经典卡琵莉亚：甘蔗酒、青柠和糖浆。'),
  ('630b1303-c383-4fe7-ac93-1ffff5f6cea0', 'Strawberry caipirinha', '草莓卡琵莉亚', '草莓卡琵莉亚，以甘蔗酒和糖浆调制。'),
  ('97a4974e-9e23-463c-94ac-138ace598235', 'Beer caipirinha', '啤酒卡琵莉亚', '以啤酒调制的卡琵莉亚。'),
  ('84ef67e1-361d-4d1c-91f0-ec35af5f6500', 'Passion fruit caipiroska', '百香果伏特加卡琵莉亚', '百香果卡琵洛斯卡：以伏特加、百香果和糖浆调制。'),
  ('d32cd64e-103b-4803-b161-ccd0fb117e51', 'Red berry caipiroska', '红莓伏特加卡琵莉亚', '红莓卡琵洛斯卡：以伏特加和糖浆调制。'),
  ('0e78a5c0-f7ab-4b7b-95a4-ebde360580b1', 'Strawberry caipiroska', '草莓伏特加卡琵莉亚', '草莓卡琵洛斯卡：以伏特加、草莓和糖浆调制。'),
  ('6cfdfd71-3534-4800-9499-ecd6bf627196', 'Lime caipiroska', '青柠伏特加卡琵莉亚', '青柠卡琵洛斯卡：以伏特加、青柠和糖浆调制。'),
  ('e39850cd-4694-46a4-9b0d-e05d6fc8bb2e', 'Lime margarita', '青柠玛格丽特', '青柠玛格丽特：龙舌兰、君度和糖浆。'),
  ('0272064c-b4f9-4fea-b955-7ec8f55df846', 'Passion fruit margarita', '百香果玛格丽特', '百香果玛格丽特：龙舌兰、君度和糖浆。'),
  ('70f9fadd-753c-40c8-9365-94d6d2a2e42a', 'Strawberry daiquiri', '草莓代基里', '草莓代基里：朗姆酒、糖和青柠汁。'),
  ('ee42aaec-c6ba-488d-bb69-2904a29b01bd', 'Pineapple daiquiri', '菠萝代基里', '菠萝代基里：朗姆酒、糖浆和青柠汁。'),
  ('9671fc4b-528f-4708-869d-6c31b16dba4a', 'Mojito', '莫吉托', '莫吉托：百加得朗姆酒、薄荷、青柠和糖浆。'),
  ('364210dd-f359-46dd-b38e-d4edc9025e0c', 'Sex on the beach', '激情海滩', '激情海滩：伏特加、糖浆和橙汁。'),
  ('761cf42a-e5a7-4cbf-8fa9-5783f5b45ce4', 'Long Island iced tea', '长岛冰茶', '长岛冰茶：伏特加、金酒、朗姆酒和可口可乐。'),
  ('0979633d-b8ab-4db4-bedb-d31aa3036b4b', 'Blow Job (shot)', 'Blow Job（利口酒短饮）', '利口酒短饮。'),
  ('2fe001ea-dd92-4aaf-b8cb-89fd8318f7b8', 'Amarula 25 ml', 'Amarula 奶油利口酒 25毫升', 'Amarula 奶油利口酒，单杯25毫升。'),
  ('ce282664-9bca-4b47-bd4f-13d5803312fd', 'Martini Rosso 25 ml', '马天尼红威末酒 25毫升', '马天尼红威末酒，单杯25毫升。'),
  ('fe52cdde-71c8-4b09-bc5e-8649c496b817', 'Olmeca Silver tequila 25 ml', 'Olmeca Silver 龙舌兰 25毫升', 'Olmeca Silver 龙舌兰，单杯25毫升。'),
  ('c99e164c-799f-4030-994b-4d84331b49b1', 'Olmeca Edition Black tequila 25 ml', 'Olmeca Edition Black 龙舌兰 25毫升', 'Olmeca Edition Black 龙舌兰，单杯25毫升。'),
  ('2429a806-61f1-4d18-8183-e0f66c5069aa', 'José Cuervo tequila 25 ml', 'José Cuervo 龙舌兰 25毫升', 'José Cuervo 龙舌兰，单杯25毫升。'),
  ('e9ce8081-f376-4f2f-9c36-5e5845f582ac', 'Don Julio Blanco tequila 25 ml', 'Don Julio Blanco 龙舌兰 25毫升', 'Don Julio Blanco 龙舌兰，单杯25毫升。'),
  ('52fead4b-bd68-46c0-9401-537e9b1199d0', 'Don Julio Reposado tequila 25 ml', 'Don Julio Reposado 龙舌兰 25毫升', 'Don Julio Reposado 龙舌兰，单杯25毫升。'),
  ('ced5d236-c32e-40e6-af4b-ced4149447d6', 'Tanqueray gin and tonic', '添加利金汤力', '添加利（Tanqueray）金酒加汤力水。'),
  ('13e33f22-2792-463e-9033-2da68e59ac55', 'Gordon''s gin and tonic', '哥顿金汤力', '哥顿（Gordon''s）金酒加汤力水。'),
  ('74e01873-8b3a-4ead-8e5a-492ba2961edd', 'Beefeater Pink citrus gin and tonic', '必富达粉红柑橘金汤力', '必富达粉红金酒（Beefeater Pink）加汤力水和水果，柑橘风味。'),
  ('fe94d20d-7fc0-43cd-9075-f7ffdfe41f8c', '2M draft beer 250 ml', '2M 生啤 250毫升', '2M 生啤，250毫升。'),
  ('2b0ed85b-03a8-4a12-b89b-1414c435190a', '2M draft beer 350 ml', '2M 生啤 350毫升', '2M 生啤，350毫升。'),
  ('0a43deac-e032-43aa-9030-d440b317990a', '2M draft beer 500 ml', '2M 生啤 500毫升', '2M 生啤，500毫升。'),
  ('29d04b96-792b-4aba-932f-b7d065be6db6', 'Super Bock draft beer 250 ml', 'Super Bock 生啤 250毫升', 'Super Bock 生啤，250毫升。'),
  ('b570769c-0130-444e-9aeb-70943dba7ce0', 'Super Bock draft beer 350 ml', 'Super Bock 生啤 350毫升', 'Super Bock 生啤，350毫升。'),
  ('7d603a45-a759-4620-87f5-f1b1c38558c6', 'Super Bock draft beer 500 ml', 'Super Bock 生啤 500毫升', 'Super Bock 生啤，500毫升。'),
  ('705ea4a2-b299-4653-9ce9-efb2b2f49f47', 'Stella Artois draft beer 330 ml', '时代啤酒 Stella Artois 生啤 330毫升', '时代啤酒（Stella Artois）生啤，330毫升。'),
  ('b6699ebf-c679-42c8-8466-63c83a215eb8', 'Stella Artois draft beer 500 ml', '时代啤酒 Stella Artois 生啤 500毫升', '时代啤酒（Stella Artois）生啤，500毫升。'),
  ('9e655f2f-ff0e-45fd-88ee-057b46e5a854', 'Heineken mini bottle 210 ml', '喜力啤酒 迷你瓶 210毫升', '喜力啤酒，210毫升迷你瓶。'),
  ('c145b74c-ae0f-4139-a044-5a1c99545c95', 'Corona Extra 355 ml', '科罗娜啤酒 355毫升', '科罗娜啤酒，355毫升瓶装。'),
  ('d890c0a6-d3de-41fc-92f7-3608b09d28c3', 'Castle Lite 330 ml (bottle)', 'Castle Lite 啤酒 330毫升（瓶装）', 'Castle Lite 啤酒，330毫升瓶装。'),
  ('2302ec28-4a4b-4b64-ada3-0ea0335d014b', 'Manica beer (can)', 'Manica 啤酒（罐装）', 'Manica 啤酒，330毫升罐装。'),
  ('ca676a33-a225-433f-810b-dfa976c8f299', '2M beer (can)', '2M 啤酒（罐装）', '2M 啤酒，330毫升罐装。'),
  ('fb8ffb02-5089-499a-b92c-8f753703bf79', 'Laurentina Preta dark beer', 'Laurentina Preta 黑啤', 'Laurentina Preta 黑啤，250毫升瓶装。'),
  ('1cb747f4-761b-4e55-b896-b633611c6d34', 'Txilar Suave 330 ml (can)', 'Txilar Suave 啤酒 330毫升（罐装）', 'Txilar Suave 啤酒，330毫升罐装。'),
  ('78645186-834e-477b-80bb-7b4795b9320e', 'Txilar Suave 250 ml (bottle)', 'Txilar Suave 啤酒 250毫升（瓶装）', 'Txilar Suave 啤酒，250毫升瓶装。'),
  ('797a854c-a671-4ef7-a734-95234d0deffc', 'Super Bock (bottle)', 'Super Bock 啤酒（瓶装）', 'Super Bock 啤酒，250毫升瓶装。'),
  ('503ec909-d6f2-415c-a664-6898be2992cf', 'Stella Artois 330 ml (bottle)', '时代啤酒 Stella Artois 330毫升（瓶装）', '时代啤酒（Stella Artois），330毫升瓶装。'),
  ('881f9405-4f7d-4558-bce2-032bc56e6c82', 'Impala maize beer 330 ml (can)', 'Impala 玉米啤酒 330毫升（罐装）', 'Impala 玉米啤酒，330毫升罐装。'),
  ('6330faf9-6078-4152-94ff-b0e81da5de01', 'Impala maize beer 250 ml (bottle)', 'Impala 玉米啤酒 250毫升（瓶装）', 'Impala 玉米啤酒，250毫升迷你瓶。'),
  ('2e4cf244-0f2f-41ab-a545-f05e2eefbd52', 'Bernini Classic', 'Bernini Classic 起泡果酒', 'Bernini Classic，275毫升瓶装。'),
  ('979ff2f3-d26c-4ab9-be32-741038cbdab4', 'Brutal cider (bottle)', 'Brutal 苹果酒（瓶装）', 'Brutal 苹果酒，275毫升瓶装。'),
  ('9a100aa4-7f6d-4de2-b027-30c1e6248627', 'Savanna Angry Lemon cider', 'Savanna Angry Lemon 柠檬苹果酒', 'Savanna Angry Lemon 苹果酒，330毫升瓶装。'),
  ('0cd9ace2-1db7-44bb-a7cc-eea1df946d11', 'Savanna Premium Cider', 'Savanna 苹果酒', 'Savanna 苹果酒，330毫升瓶装。'),
  ('25961149-112d-492a-90e3-26d816c77f2e', 'Hunter''s Gold cider', 'Hunter''s Gold 苹果酒', 'Hunter''s Gold，330毫升瓶装。'),
  ('0466619f-a72c-42b3-ac0e-1d6769e8303d', 'Bucket of Brutal cider (24)', 'Brutal 苹果酒 一桶（24瓶）', ''),
  ('b9b30ae6-6b50-4ca8-a721-fd32dc8b0baa', 'Bucket of Brutal cider (12)', 'Brutal 苹果酒 一桶（12瓶）', ''),
  ('a31ae1b9-72f4-488d-bec7-4dc3003efbad', 'Bucket of Savanna Angry Lemon (24)', 'Savanna Angry Lemon 一桶（24瓶）', ''),
  ('d176d6c2-351b-4106-9980-53914f8158a8', 'Bucket of Savanna Angry Lemon (12)', 'Savanna Angry Lemon 一桶（12瓶）', ''),
  ('aa770627-764a-4752-a7da-549670f79641', 'Bucket of Savanna Premium Cider (24)', 'Savanna 苹果酒 一桶（24瓶）', ''),
  ('26f6833f-2905-4a5f-bf09-abf567eef64d', 'Bucket of Savanna Premium Cider (12)', 'Savanna 苹果酒 一桶（12瓶）', ''),
  ('630f5c31-a93a-4acc-97f4-3d291100dfe9', 'Bucket of Hunter''s Gold (24)', 'Hunter''s Gold 一桶（24瓶）', ''),
  ('a3f2da85-9090-4a0d-840c-c2f887ff0335', 'Bucket of Hunter''s Gold (12)', 'Hunter''s Gold 一桶（12瓶）', ''),
  ('171d54d1-d7b1-4892-9506-4ca3a02de7ae', 'Bucket of Corona Extra 355 ml (24)', '科罗娜啤酒 一桶（24瓶）', ''),
  ('bc295d8d-1d32-4d22-be4c-0ee859fb7819', 'Bucket of Corona Extra 355 ml (12)', '科罗娜啤酒 一桶（12瓶）', ''),
  ('2e2ae1a7-dd2f-4a34-9a2e-df5ed9e1c1ec', 'Jameson Irish Whiskey 25 ml', '尊美醇爱尔兰威士忌 25毫升', '尊美醇（Jameson）爱尔兰威士忌，单杯25毫升。'),
  ('ccb6da9c-8951-4ca4-8551-e732e871eda4', 'Jameson Black Barrel 25 ml', '尊美醇黑桶 25毫升', '尊美醇黑桶（Jameson Black Barrel）威士忌，单杯25毫升。'),
  ('b275a50d-149b-40ce-acc1-fed4268d0331', 'Johnnie Walker Black Label 12 years 25 ml', '尊尼获加黑牌12年 25毫升', '尊尼获加黑牌（12年）威士忌，单杯25毫升。'),
  ('af530790-1647-4785-8d5c-25c5813e878d', 'Johnnie Walker Double Black 25 ml', '尊尼获加醇黑 25毫升', '尊尼获加醇黑（Double Black）威士忌，单杯25毫升。'),
  ('e131ce9b-b4d1-48a6-92f5-d2e648a0c5ab', 'Glenfiddich 12 years 25 ml', '格兰菲迪12年 25毫升', '格兰菲迪12年威士忌，单杯25毫升。'),
  ('1a18caca-d699-4ab0-b597-9d63220e9fdb', 'Glenfiddich 15 years 25 ml', '格兰菲迪15年 25毫升', '格兰菲迪15年威士忌，单杯25毫升。'),
  ('2c483ab3-c44e-487c-a24b-99af4adcfda6', 'Glenfiddich 18 years 25 ml', '格兰菲迪18年 25毫升', '格兰菲迪18年威士忌，单杯25毫升。'),
  ('6b587511-bcf8-4873-9ca7-5d3b193bf1cd', 'Jack Daniel''s 25 ml', '杰克丹尼 25毫升', '杰克丹尼威士忌，单杯25毫升。'),
  ('aa874050-2904-4e89-b7d7-234809d46981', 'Gentleman Jack 25 ml', '杰克丹尼绅士 25毫升', '杰克丹尼绅士（Gentleman Jack）威士忌，单杯25毫升。'),
  ('df29a6e5-7fb3-4b03-862f-9c734efdb8b7', 'Jack Daniel''s Honey 25 ml', '杰克丹尼蜂蜜 25毫升', '杰克丹尼蜂蜜威士忌，单杯25毫升。'),
  ('fc6e4f3d-120b-431e-9b9a-c2d99d2b2d00', 'Chivas Regal 18 years 25 ml', '芝华士18年 25毫升', '芝华士18年威士忌，单杯25毫升。'),
  ('0cfda2e8-e2bd-4d8e-8d1a-c57af981e293', 'Ballantine''s 17 years 25 ml', '百龄坛17年 25毫升', '百龄坛17年威士忌，单杯25毫升。'),
  ('ae7949b8-fe28-428b-8d26-76d8a1b6c0c8', 'Tanqueray gin 25 ml', '添加利金酒 25毫升', '添加利（Tanqueray）金酒，单杯25毫升。'),
  ('82565211-7417-4d5a-82f6-7dd2a7ec2e67', 'Beefeater Pink gin 25 ml', '必富达粉红金酒 25毫升', '必富达粉红（Beefeater Pink）金酒，单杯25毫升。'),
  ('ef9eaee7-ec7c-4e65-a586-dc63c2c204da', 'Beefeater gin 25 ml', '必富达金酒 25毫升', '必富达（Beefeater）金酒，单杯25毫升。'),
  ('990ef425-1f61-4121-85b6-770d6e3167fd', 'Hendrick''s gin 25 ml', '亨利爵士金酒 25毫升', '亨利爵士（Hendrick''s）金酒，单杯25毫升。'),
  ('0f882a11-6dd2-41a3-bcd9-15fcadc846d2', 'Bombay gin 25 ml', '孟买蓝宝石金酒 25毫升', '孟买（Bombay）金酒，单杯25毫升。'),
  ('98a22337-109e-48f1-a67b-d4ff81b8a53f', 'Gordon''s gin 25 ml', '哥顿金酒 25毫升', '哥顿（Gordon''s）金酒，单杯25毫升。'),
  ('5d9ad4a0-6cd1-4403-ba2e-d13de18d92ea', 'Gordon''s Pink gin 25 ml', '哥顿粉红金酒 25毫升', '哥顿粉红（Gordon''s Pink）金酒，单杯25毫升。'),
  ('983a7912-5307-49dd-8e99-1b66cae45f8b', 'Captain Morgan Dark rum 25 ml', '摩根船长黑朗姆酒 25毫升', '摩根船长黑朗姆酒，单杯25毫升。'),
  ('a3b07b45-597e-4643-8758-0a12c02a60f0', 'Bumbu XO rum 25 ml', 'Bumbu XO 朗姆酒 25毫升', 'Bumbu XO 朗姆酒，单杯25毫升。'),
  ('cc0fe8cc-dc03-472c-bf3b-c884609790c1', '1920 brandy 25 ml', '1920 白兰地 25毫升', '1920 白兰地，单杯25毫升。'),
  ('8dd11999-fe83-458d-9e9c-0d5ffaec0008', 'CRF Reserva brandy 25 ml', 'CRF Reserva 白兰地 25毫升', 'CRF Reserva 白兰地，单杯25毫升。'),
  ('79b3795f-5fd8-48a2-b2db-589e8f4de229', 'Richelieu brandy 25 ml', 'Richelieu 白兰地 25毫升', 'Richelieu 白兰地，单杯25毫升。'),
  ('2305a173-99cc-40b8-bc02-e9d2070a0794', 'São Domingos bagaceira 25 ml', 'São Domingos 葡萄渣白兰地 25毫升', 'São Domingos 葡萄渣白兰地（bagaceira），单杯25毫升。'),
  ('b7868563-fba0-49f4-b48a-439d881e275b', 'São Domingos Velhíssima 25 ml', 'São Domingos Velhíssima 陈年白兰地 25毫升', 'São Domingos Velhíssima 陈年白兰地，单杯25毫升。'),
  ('ef49d2bf-f02a-4221-a222-01ca298d6a28', 'Hennessy V.S.O.P 25 ml', '轩尼诗 V.S.O.P 25毫升', '轩尼诗 V.S.O.P 干邑，单杯25毫升。'),
  ('c50f8a61-99f2-4233-9e46-8a620883f70c', 'Glass of white wine (Backsberg Chenin Blanc) 150 ml', '杯装白葡萄酒（Backsberg 白诗南）150毫升', '杯装白葡萄酒（150毫升）。酒款可能更换，请询问服务员。'),
  ('7483941a-4457-44d5-bbd4-02992248c5d4', 'Glass of red wine (Klein Zalze)', '杯装红葡萄酒（Klein Zalze）', '杯装红葡萄酒（150毫升）。酒款每日更换，请询问服务员。'),
  ('f1f8d27b-65ba-4c3a-a005-6d3b07cc270d', 'Glass of red wine (Spyland)', '杯装红葡萄酒（Spyland）', '杯装红葡萄酒（150毫升）。酒款每日更换，请询问服务员。'),
  ('6f904348-29cb-47a3-8979-2b9ca2ebd3dd', 'Casa da Malta red 250 ml', 'Casa da Malta 红葡萄酒 250毫升', 'Casa da Malta 红葡萄酒，250毫升小瓶装，葡萄牙。'),
  ('d15f3d16-27f0-48ef-9245-3d15274444de', 'JC Le Roux Le Domaine', 'JC Le Roux Le Domaine 起泡酒', 'JC Le Roux Le Domaine 起泡酒，甜美轻盈，南非。'),
  ('f74e3732-fb13-4064-a5a2-208b4ec2779e', 'Tosti Moscato', 'Tosti 莫斯卡托起泡酒', 'Tosti 莫斯卡托起泡酒，香甜芬芳，意大利皮埃蒙特。'),
  ('19c9706c-ff11-4761-afa3-5b79685657f6', 'Krone Night Nectar', 'Krone Night Nectar 起泡酒', 'Krone Night Nectar 半甜起泡酒，南非图尔巴。'),
  ('55b93ec8-3550-463b-8f3a-50c1a6133405', 'Biscardo Prosecco', 'Biscardo 普罗塞克', 'Biscardo 普罗塞克 Extra Dry，意大利普罗塞克 DOC。'),
  ('f10157f3-1eb8-43dc-88ca-eb5d0f80776f', 'Krone Night Nectar Rosé', 'Krone Night Nectar 桃红起泡酒', 'Krone Night Nectar 半甜桃红起泡酒，南非图尔巴。'),
  ('05ede2ee-e5bd-4638-87fa-afdcf7a3a072', 'Simonsig Kaapse Vonkel Brut', 'Simonsig Kaapse Vonkel 干型起泡酒', 'Simonsig Kaapse Vonkel 干型起泡酒，开普传统法酿造，南非斯泰伦博斯。'),
  ('376f3736-e394-44d8-a3be-a115fedb448f', 'Nua Moscato', 'Nua 莫斯卡托', ''),
  ('6dede529-12c1-4fc2-9a2a-98726ca602b6', 'Moët & Chandon Brut Impérial', '酩悦香槟 Brut Impérial', '酩悦（Moët & Chandon）Brut Impérial 香槟，法国香槟区埃佩尔奈。'),
  ('825b6459-91a8-4684-a03b-16dfb6e44b8a', 'Moët & Chandon Nectar Impérial', '酩悦香槟 Nectar Impérial', '酩悦（Moët & Chandon）Nectar Impérial 半甜香槟，法国香槟区。'),
  ('b7392246-274c-4812-b991-ba6f8c6e11d5', 'Moët & Chandon Rosé Impérial', '酩悦桃红香槟 Rosé Impérial', '酩悦（Moët & Chandon）Rosé Impérial 桃红香槟，法国香槟区。'),
  ('7e36aea3-26c7-4344-bd19-74a47dd1a2bf', 'Veuve Clicquot Brut', '凯歌香槟 Brut', '凯歌（Veuve Clicquot）黄牌 Brut 香槟，法国香槟区兰斯。'),
  ('3f466304-e6b4-46c7-b3e3-4cea193f1cbd', 'Veuve Clicquot Rich', '凯歌香槟 Rich', '凯歌（Veuve Clicquot）Rich 甜型香槟，加冰饮用，法国香槟区。'),
  ('c8067fae-871f-4d03-b465-f87e562304fa', 'Casal Garcia white vinho verde', 'Casal Garcia 葡萄牙绿酒（白）', 'Casal Garcia 白绿酒，Aveleda 酒庄出品，葡萄牙绿酒 DOC 产区。'),
  ('9e2d985c-4b62-49b4-b41a-9b3e6bbd785f', 'Aveleda Fonte white vinho verde', 'Aveleda Fonte 葡萄牙绿酒（白）', 'Aveleda Fonte 白绿酒，本店人气之选，葡萄牙绿酒 DOC 产区。'),
  ('8c43a7ec-a80d-4db7-b74e-2c691351646f', 'Diemersdal Sauvignon Blanc', 'Diemersdal 长相思白葡萄酒', 'Diemersdal 长相思白葡萄酒，南非德班维尔。'),
  ('17141674-e9ef-4f67-b611-cb9178fbbbfb', 'Paul Cluver Sauvignon Blanc', 'Paul Cluver 长相思白葡萄酒', 'Paul Cluver 长相思白葡萄酒，南非埃尔金。'),
  ('e066d367-6296-489e-a81e-b913a58c2c00', 'Haute Cabrière Chardonnay Pinot Noir', 'Haute Cabrière 霞多丽黑皮诺白葡萄酒', 'Haute Cabrière 白葡萄酒，霞多丽与黑皮诺，南非弗朗斯胡克。'),
  ('ab700867-be67-427a-8772-ad4f9f53c632', 'Dalla Cia Chardonnay', 'Dalla Cia 霞多丽白葡萄酒', 'Dalla Cia 霞多丽白葡萄酒，南非斯泰伦博斯。'),
  ('e2b8c0bf-1cd0-4db9-96e8-0b2568261b29', 'Mucho Más white', 'Mucho Más 白葡萄酒', 'Mucho Más 白葡萄酒，Félix Solís 酒庄出品，西班牙。'),
  ('c1e5b867-b3c2-4892-8d6e-47a6b168c13a', 'Terra Linda Viura Chardonnay', 'Terra Linda 维乌拉霞多丽白葡萄酒', 'Terra Linda 白葡萄酒，维乌拉与霞多丽，西班牙。'),
  ('4262e091-b420-4831-8254-1bf67d4334d8', 'Jakkalsvlei Pink Moscato', 'Jakkalsvlei 粉红莫斯卡托', 'Jakkalsvlei 粉红莫斯卡托，半甜桃红葡萄酒，南非赫伯茨代尔。'),
  ('a6d0f95f-bd4d-45f2-9c08-afce1cdea492', 'Pé Tinto red', 'Pé Tinto 红葡萄酒', 'Pé Tinto 红葡萄酒，Esporão 酒庄出品，葡萄牙阿连特茹。'),
  ('6d71f8ae-be14-462c-8905-02501654a7ff', 'Portada red', 'Portada 红葡萄酒', 'Portada Winemaker''s Selection 红葡萄酒，葡萄牙里斯本产区。'),
  ('1543dbe3-ac7d-4f2b-91e2-240388787c9c', 'Cabriz Colheita Seleccionada red', 'Cabriz 精选红葡萄酒', 'Cabriz Colheita Seleccionada 红葡萄酒，葡萄牙杜奥产区。'),
  ('ca4b2a2c-cdc5-4081-935f-7ee482147699', 'Segredos de São Miguel red', 'Segredos de São Miguel 红葡萄酒', 'Segredos de São Miguel 红葡萄酒，Herdade de São Miguel 酒庄出品，葡萄牙阿连特茹。'),
  ('0b3263fb-b812-42fe-b20a-0fd1b97725cb', 'Vinha Maria Reserva red', 'Vinha Maria 珍藏红葡萄酒', 'Vinha Maria Reserva 红葡萄酒，葡萄牙杜奥产区。'),
  ('eca5abce-6771-4225-8203-959a9d952b13', 'Spyland red', 'Spyland 红葡萄酒', 'Spyland 混酿红葡萄酒，Consulvinus 酒庄出品，葡萄牙。'),
  ('bac541e0-ea19-4443-a4ca-5d92d84eb0de', 'Berço do Infante red', 'Berço do Infante 红葡萄酒', 'Berço do Infante 红葡萄酒，葡萄牙。'),
  ('efd308a0-d862-464a-b697-ee0924e67182', 'Silk & Spice red', 'Silk & Spice 红葡萄酒', 'Silk & Spice 混酿红葡萄酒，Sogrape 酒庄出品，顺滑带香料风味，葡萄牙。'),
  ('26f32f3d-6362-4dde-b3bd-95c04f5f0e7c', 'Papa Figos red', 'Papa Figos 红葡萄酒', 'Papa Figos 红葡萄酒，Casa Ferreirinha 酒庄出品，葡萄牙杜罗河谷。'),
  ('40b94cbf-a7b7-4990-9751-3dc982da0e25', 'Cabriz Reserva red', 'Cabriz 珍藏红葡萄酒', 'Cabriz Reserva 红葡萄酒，葡萄牙杜奥产区。'),
  ('29c0a5ae-39c4-4825-96cf-114d338d23f4', 'Terra Linda Garnacha', 'Terra Linda 歌海娜红葡萄酒', 'Terra Linda 歌海娜红葡萄酒，西班牙。'),
  ('ca3a13e5-eade-4330-9fc6-60d27dd35ada', 'Mucho Más red', 'Mucho Más 红葡萄酒', 'Mucho Más 红葡萄酒，Félix Solís 酒庄出品，西班牙。'),
  ('eb676b6a-ca54-48fc-a6f0-c7cff7de1a29', 'Kleine Zalze Cellar Selection Cabernet Sauvignon', 'Kleine Zalze 酒窖精选赤霞珠', 'Kleine Zalze Cellar Selection 赤霞珠红葡萄酒，南非斯泰伦博斯。'),
  ('e469faf2-2bbc-41cc-bf61-3d51d084e8da', 'Fat Bastard The Golden Reserve', 'Fat Bastard 金色珍藏红葡萄酒', 'Fat Bastard The Golden Reserve 混酿红葡萄酒，南非罗伯逊。'),
  ('be503c6b-fed9-449c-a590-6ef622c785d9', 'Groot Constantia Lady of Abundance', 'Groot Constantia Lady of Abundance 红葡萄酒', 'Groot Constantia Lady of Abundance 混酿红葡萄酒，南非康斯坦提亚。'),
  ('ad2b279a-f3c6-47e4-8503-5a4c970b194c', 'Glen Carlou Cabernet Sauvignon', 'Glen Carlou 赤霞珠红葡萄酒', 'Glen Carlou 赤霞珠红葡萄酒，南非帕尔。'),
  ('286aa508-6194-492b-bee0-db814a6ae4e9', 'Rupert & Rothschild Classique', 'Rupert & Rothschild Classique 红葡萄酒', 'Rupert & Rothschild Classique 波尔多式混酿，南非弗朗斯胡克。'),
  ('41319291-aca2-4cf1-8173-12fa911248e7', 'The Chocolate Block', 'The Chocolate Block 红葡萄酒', 'The Chocolate Block 红葡萄酒，Boekenhoutskloof 酒庄出品，南非斯瓦特兰。'),
  ('dad9d2d6-7864-44bf-9062-c27c589c7edc', 'Izak''s Reserve red', 'Izak''s Reserve 红葡萄酒', 'Izak''s Reserve 混酿红葡萄酒，Jason''s Hill 酒庄出品，南非斯朗胡克。'),
  ('0bffa83b-5fbd-4ca5-adaf-a969efa8c086', 'Meerlust Rubicon', 'Meerlust Rubicon 红葡萄酒', 'Meerlust Rubicon 波尔多式混酿，南非斯泰伦博斯。'),
  ('701bb140-61a7-46b0-8d19-35250e693fae', 'Doppio Passo Primitivo', 'Doppio Passo 普里米蒂沃红葡萄酒', 'Doppio Passo 普里米蒂沃红葡萄酒，意大利普利亚萨伦托 IGT。'),
  ('405d983a-b4bd-41c4-9548-1fd8bf3585b7', 'Grande Alberone Zinfandel', 'Grande Alberone 仙粉黛红葡萄酒', 'Grande Alberone 仙粉黛红葡萄酒，意大利普利亚。'),
  ('bd9d4e13-a611-4bf4-abd8-a9c46c6c5582', 'Mandus Primitivo di Manduria', 'Mandus 曼杜里亚普里米蒂沃', 'Mandus 红葡萄酒，意大利普利亚曼杜里亚普里米蒂沃 DOC。'),
  ('3a5b16b4-f59e-4a9d-90a1-0a309befbe8d', 'B. di Men Primitivo di Manduria', 'B. di Men 曼杜里亚普里米蒂沃', 'B. di Men 曼杜里亚普里米蒂沃红葡萄酒，意大利普利亚 DOC。'),
  ('c6f4cfe8-83c2-47b7-8c8f-287f7b9c16a5', 'Ronco di Sassi Primitivo Malbec', 'Ronco di Sassi 普里米蒂沃马尔贝克', 'Ronco di Sassi 红葡萄酒，普里米蒂沃与马尔贝克，意大利普利亚 IGT。'),
  ('659ff6d7-f3ec-419e-a62d-4743255338af', 'Cartuxa red', 'Cartuxa 红葡萄酒', 'Cartuxa 红葡萄酒，Fundação Eugénio de Almeida 出品，葡萄牙阿连特茹埃武拉。'),
  ('2d6527b9-b808-4525-a35a-7ad8fb2a94a0', 'Pêra-Grave Reserva red', 'Pêra-Grave 珍藏红葡萄酒', 'Pêra-Grave Reserva 红葡萄酒，葡萄牙阿连特茹。'),
  ('e1376eca-80c0-434d-932a-89685d925e08', 'Mea Culpa red', 'Mea Culpa 红葡萄酒', 'Mea Culpa 红葡萄酒，Cantine Minini 酒庄出品，风干葡萄酿造，意大利。'),
  ('0fe0b4fa-d071-462f-b90e-1b909ccdba26', 'Rupert & Rothschild Baron Edmond', 'Rupert & Rothschild Baron Edmond 红葡萄酒', 'Rupert & Rothschild Baron Edmond 波尔多式混酿，南非弗朗斯胡克。'),
  ('c120e46b-f54b-4e96-bfd3-2d772c177898', 'Kanonkop Paul Sauer', 'Kanonkop Paul Sauer 红葡萄酒', 'Kanonkop Paul Sauer 波尔多式混酿，南非斯泰伦博斯。'),
  ('b2af138f-1b6f-4f5c-9c72-acae97b82285', 'Beyerskloof Diesel Pinotage', 'Beyerskloof Diesel 皮诺塔吉红葡萄酒', 'Beyerskloof Diesel 皮诺塔吉红葡萄酒，南非斯泰伦博斯。'),
  ('b1436628-8356-4768-9bbb-4907b9a9bdb9', 'Spier Frans K. Smit', 'Spier Frans K. Smit 红葡萄酒', 'Spier Frans K. Smit 波尔多式混酿，南非斯泰伦博斯。'),
  ('9044adfe-d2c4-496f-9676-6305a3dc9b93', 'Ferreira Ruby port 25 ml', 'Ferreira 宝石红波特酒 25毫升', 'Ferreira 宝石红波特酒，单杯25毫升。适合搭配巧克力甜点。'),
  ('82c90cdd-0490-49fc-b844-e9fac106470b', 'Ferreira Tawny port 25 ml', 'Ferreira 茶色波特酒 25毫升', 'Ferreira 茶色波特酒，单杯25毫升。适合搭配奶酪或焦糖布丁。'),
  ('be31fa67-cb34-42ab-8cb9-2601e6425826', 'Pacheca Tawny port 25 ml', 'Pacheca 茶色波特酒 25毫升', 'Pacheca 茶色波特酒，单杯25毫升。适合搭配奶酪或焦糖布丁。'),
  ('1588e5c2-04c6-4a9b-9d4d-000c22e495cc', 'Ferreira White port 25 ml', 'Ferreira 白波特酒 25毫升', 'Ferreira 白波特酒，单杯25毫升。可作开胃酒，也可加汤力水饮用。')
) v(item_id, nome_en, nome_zh, descricao_zh)
where e.item_id = v.item_id;

-- secções
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Starters'), seccao_zh = '开胃菜' where btrim(seccao) = 'Para começar';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Sharing plates'), seccao_zh = '下酒小吃' where btrim(seccao) = 'Petiscos';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'From the sea'), seccao_zh = '海鲜' where btrim(seccao) = 'Do mar';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Seafood platters'), seccao_zh = '海鲜拼盘' where btrim(seccao) = 'Combos de marisco';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Meat and poultry'), seccao_zh = '肉类与禽类' where btrim(seccao) = 'Carnes e aves';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Light meals'), seccao_zh = '简餐' where btrim(seccao) = 'Refeições leves';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Burger combos'), seccao_zh = '汉堡套餐' where btrim(seccao) = 'Combo hambúrguer';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Pizzas'), seccao_zh = '披萨' where btrim(seccao) = 'Pizzas';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Sides and extras'), seccao_zh = '配菜与加料' where btrim(seccao) = 'Acompanhamentos e extras';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Desserts'), seccao_zh = '甜点' where btrim(seccao) = 'Para terminar';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Juices and fresh drinks'), seccao_zh = '果汁与鲜饮' where btrim(seccao) = 'Sumos e bebidas naturais';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Mocktails'), seccao_zh = '无酒精鸡尾酒' where btrim(seccao) = 'Mocktails';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Soft drinks and water'), seccao_zh = '汽水与饮用水' where btrim(seccao) = 'Refrescos e águas';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Milkshakes, slush and frappés'), seccao_zh = '奶昔与冰沙' where btrim(seccao) = 'Batidos, slush e frappés';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Coffee and tea'), seccao_zh = '咖啡与茶' where btrim(seccao) = 'Cafés e chás';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Cocktails'), seccao_zh = '鸡尾酒' where btrim(seccao) = 'Cocktails';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Liqueurs and aperitifs'), seccao_zh = '利口酒与开胃酒' where btrim(seccao) = 'Licores e aperitivos';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Tequila by the glass'), seccao_zh = '龙舌兰（单杯）' where btrim(seccao) = 'Tequila ao cálice';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Gin and tonic'), seccao_zh = '金汤力' where btrim(seccao) = 'Gin tónico';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Beers and ciders'), seccao_zh = '啤酒与苹果酒' where btrim(seccao) = 'Cervejas e cidras';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Whisky by the glass'), seccao_zh = '威士忌（单杯）' where btrim(seccao) = 'Whisky ao cálice';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Gin by the glass'), seccao_zh = '金酒（单杯）' where btrim(seccao) = 'Gin ao cálice';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Cognac, brandy and rum by the glass'), seccao_zh = '干邑、白兰地与朗姆酒（单杯）' where btrim(seccao) = 'Conhaque, brandy e rum ao cálice';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Wine by the glass'), seccao_zh = '杯装葡萄酒' where btrim(seccao) = 'Vinhos a copo';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Sparkling wines'), seccao_zh = '起泡酒' where btrim(seccao) = 'Espumantes';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Champagne'), seccao_zh = '香槟' where btrim(seccao) = 'Champanhe';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'White wines'), seccao_zh = '白葡萄酒' where btrim(seccao) = 'Vinhos brancos';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Rosé wines'), seccao_zh = '桃红葡萄酒' where btrim(seccao) = 'Vinhos rosés';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Red wines'), seccao_zh = '红葡萄酒' where btrim(seccao) = 'Vinhos tintos';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Fine wines'), seccao_zh = '珍藏葡萄酒' where btrim(seccao) = 'Grandes garrafas de vinho';
update menu_extra set seccao_en = coalesce(nullif(btrim(seccao_en), ''), 'Port wine'), seccao_zh = '波特酒' where btrim(seccao) = 'Vinho do Porto';

-- Vivino (30 vinhos)
update menu_extra set vivino = vivino || '{"regiao_zh": "南非西开普", "estilo_zh": "南非起泡酒", "notas_zh": ["苹果、梨、青苹果", "菠萝、热带水果", "草莓"], "harmoniza_zh": ["贝类海鲜", "开胃菜与小吃", "餐前酒"]}'::jsonb where item_id = 'd15f3d16-27f0-48ef-9245-3d15274444de' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "南非西开普", "estilo_zh": "南非起泡酒", "notas_zh": ["苹果、杏、梨", "蜂蜜、蜂巢、姜", "杏仁、杏仁糖、坚果"], "harmoniza_zh": ["贝类海鲜", "开胃菜与小吃", "餐前酒"]}'::jsonb where item_id = '19c9706c-ff11-4761-afa3-5b79685657f6' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "南非图尔巴", "estilo_zh": "南非起泡酒", "notas_zh": ["草莓、覆盆子", "奶油", "苹果、桃子"], "harmoniza_zh": ["贝类海鲜", "开胃菜与小吃", "餐前酒"]}'::jsonb where item_id = 'f10157f3-1eb8-43dc-88ca-eb5d0f80776f' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "南非西开普", "estilo_zh": "南非起泡酒", "notas_zh": ["苹果、青苹果、梨", "柑橘、柠檬、青柠", "布里欧修面包、饼干、烤面包"], "harmoniza_zh": ["贝类海鲜", "开胃菜与小吃", "餐前酒"]}'::jsonb where item_id = '05ede2ee-e5bd-4638-87fa-afdcf7a3a072' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "法国香槟区", "estilo_zh": "法国香槟", "notas_zh": ["青苹果、梨、苹果", "柑橘、柠檬、青柠", "烤面包、布里欧修面包、饼干"], "harmoniza_zh": ["猪肉", "贝类海鲜", "油脂丰富的鱼（三文鱼、金枪鱼等）", "温和软质奶酪"]}'::jsonb where item_id = '6dede529-12c1-4fc2-9a2a-98726ca602b6' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "法国香槟区", "estilo_zh": "法国香槟", "notas_zh": ["柠檬、柑橘、西柚", "桃子、梨、苹果", "蜂蜜、姜、矿物"], "harmoniza_zh": ["猪肉", "贝类海鲜", "油脂丰富的鱼（三文鱼、金枪鱼等）", "温和软质奶酪"]}'::jsonb where item_id = '3f466304-e6b4-46c7-b3e3-4cea193f1cbd' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "葡萄牙绿酒产区", "estilo_zh": "葡萄牙绿酒（白）", "notas_zh": ["青苹果、梨、苹果", "柑橘、青柠、柠檬", "矿物、蜂蜜、石头"], "harmoniza_zh": ["贝类海鲜", "素食", "开胃菜与小吃"]}'::jsonb where item_id = '9e2d985c-4b62-49b4-b41a-9b3e6bbd785f' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "南非埃尔金", "estilo_zh": "南非长相思", "notas_zh": ["醋栗、青草", "热带水果、百香果", "柑橘、西柚"], "harmoniza_zh": ["贝类海鲜", "素食", "山羊奶酪"]}'::jsonb where item_id = '17141674-e9ef-4f67-b611-cb9178fbbbfb' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "南非弗朗斯胡克", "notas_zh": ["桃子、梨、甜瓜", "柑橘、柠檬、青柠", "黄油、橡木、香草"]}'::jsonb where item_id = 'e066d367-6296-489e-a81e-b913a58c2c00' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "南非斯泰伦博斯", "estilo_zh": "南非霞多丽", "notas_zh": ["黄油、橡木、香草", "柑橘、青柠、柠檬", "蜂蜜、矿物、咸鲜"], "harmoniza_zh": ["猪肉", "素食", "禽肉", "油脂丰富的鱼（三文鱼、金枪鱼等）"]}'::jsonb where item_id = 'ab700867-be67-427a-8772-ad4f9f53c632' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "葡萄牙阿连特茹", "estilo_zh": "葡萄牙阿连特茹红葡萄酒", "notas_zh": ["樱桃、红色水果", "黑莓、蓝莓", "橡木、巧克力、香草"], "harmoniza_zh": ["牛肉", "羊肉", "小牛肉", "禽肉"]}'::jsonb where item_id = 'a6d0f95f-bd4d-45f2-9c08-afce1cdea492' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "葡萄牙杜奥产区（Terras de Senhorim）", "estilo_zh": "葡萄牙杜奥红葡萄酒", "notas_zh": ["樱桃、红色水果", "橡木、香草、巧克力", "李子、黑莓"], "harmoniza_zh": ["牛肉", "羊肉", "禽肉", "野味（鹿肉等）"]}'::jsonb where item_id = '1543dbe3-ac7d-4f2b-91e2-240388787c9c' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "葡萄牙里斯本", "estilo_zh": "葡萄牙南部红葡萄酒", "notas_zh": ["浆果果酱、黑色水果", "雪茄、丁香、可可碎", "杏干"], "harmoniza_zh": ["牛肉", "小牛肉", "禽肉", "意大利面"]}'::jsonb where item_id = 'bac541e0-ea19-4443-a4ca-5d92d84eb0de' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "葡萄牙", "estilo_zh": "葡萄牙红葡萄酒", "notas_zh": ["香草、橡木、巧克力", "李子、黑莓", "肉桂、胡椒"], "harmoniza_zh": ["牛肉", "羊肉", "野味（鹿肉等）"]}'::jsonb where item_id = 'efd308a0-d862-464a-b697-ee0924e67182' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "葡萄牙杜罗河谷", "estilo_zh": "葡萄牙杜罗红葡萄酒", "notas_zh": ["李子、黑莓", "橡木、香草、巧克力", "樱桃、红色水果"], "harmoniza_zh": ["牛肉", "羊肉", "意大利面", "野味（鹿肉等）"]}'::jsonb where item_id = '26f32f3d-6362-4dde-b3bd-95c04f5f0e7c' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "南非斯泰伦博斯", "estilo_zh": "南非赤霞珠", "notas_zh": ["黑醋栗、李子", "橡木、烟草、香草", "皮革、泥土、烟熏"], "harmoniza_zh": ["牛肉", "羊肉", "禽肉"]}'::jsonb where item_id = 'eb676b6a-ca54-48fc-a6f0-c7cff7de1a29' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "南非罗伯逊", "estilo_zh": "南非波尔多式混酿", "notas_zh": ["李子、黑莓", "香草、橡木、巧克力", "樱桃、红色水果"], "harmoniza_zh": ["牛肉", "羊肉", "禽肉", "野味（鹿肉等）"]}'::jsonb where item_id = 'e469faf2-2bbc-41cc-bf61-3d51d084e8da' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "南非康斯坦提亚", "estilo_zh": "南非红葡萄酒", "notas_zh": ["李子、深色水果", "橡木、巧克力、香草", "樱桃、红樱桃"], "harmoniza_zh": ["牛肉", "羊肉", "野味（鹿肉等）", "蘑菇"]}'::jsonb where item_id = 'be503c6b-fed9-449c-a590-6ef622c785d9' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "南非帕尔", "estilo_zh": "南非赤霞珠", "notas_zh": ["李子、黑莓", "橡木、香草、巧克力", "桉树、薄荷"], "harmoniza_zh": ["牛肉", "羊肉", "禽肉"]}'::jsonb where item_id = 'ad2b279a-f3c6-47e4-8503-5a4c970b194c' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "南非西开普", "estilo_zh": "南非波尔多式混酿", "notas_zh": ["橡木、巧克力、香草", "李子、黑醋栗", "樱桃、红色水果"], "harmoniza_zh": ["牛肉", "羊肉", "禽肉", "野味（鹿肉等）"]}'::jsonb where item_id = '286aa508-6194-492b-bee0-db814a6ae4e9' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "南非弗朗斯胡克", "estilo_zh": "南非红葡萄酒", "notas_zh": ["巧克力、橡木", "黑莓、李子", "皮革、泥土、可可"], "harmoniza_zh": ["牛肉", "羊肉", "野味（鹿肉等）", "蘑菇"]}'::jsonb where item_id = '41319291-aca2-4cf1-8173-12fa911248e7' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "南非斯泰伦博斯", "estilo_zh": "南非波尔多式混酿", "notas_zh": ["李子、黑莓", "橡木、烟草、雪松", "皮革、烟熏、泥土"], "harmoniza_zh": ["牛肉", "羊肉", "禽肉", "野味（鹿肉等）"]}'::jsonb where item_id = '0bffa83b-5fbd-4ca5-adaf-a969efa8c086' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "意大利普利亚", "estilo_zh": "意大利南部普里米蒂沃", "notas_zh": ["黑莓、李子", "樱桃、草莓", "香草、橡木、巧克力"], "harmoniza_zh": ["牛肉", "羊肉", "禽肉", "意大利面"]}'::jsonb where item_id = '701bb140-61a7-46b0-8d19-35250e693fae' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "意大利曼杜里亚", "estilo_zh": "意大利南部普里米蒂沃", "notas_zh": ["香草、橡木、巧克力", "李子、黑莓", "樱桃、红色水果"], "harmoniza_zh": ["牛肉", "羊肉", "禽肉", "意大利面"]}'::jsonb where item_id = 'bd9d4e13-a611-4bf4-abd8-a9c46c6c5582' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "葡萄牙埃武拉", "estilo_zh": "葡萄牙阿连特茹红葡萄酒", "notas_zh": ["橡木、香草、巧克力", "李子、黑莓", "皮革、烟熏、泥土"], "harmoniza_zh": ["牛肉", "羊肉", "小牛肉", "禽肉"]}'::jsonb where item_id = '659ff6d7-f3ec-419e-a62d-4743255338af' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "葡萄牙阿连特茹", "estilo_zh": "葡萄牙南部红葡萄酒", "notas_zh": ["橡木、香草、烟草", "黑色水果、黑莓", "皮革、可可、烟熏"], "harmoniza_zh": ["牛肉", "小牛肉", "禽肉", "意大利面"]}'::jsonb where item_id = '2d6527b9-b808-4525-a35a-7ad8fb2a94a0' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "意大利西西里", "estilo_zh": "意大利南部红葡萄酒", "notas_zh": ["巧克力、香草、橡木", "李子、蓝莓", "樱桃、覆盆子"], "harmoniza_zh": ["牛肉", "羊肉", "意大利面"]}'::jsonb where item_id = 'e1376eca-80c0-434d-932a-89685d925e08' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "南非帕尔", "estilo_zh": "南非波尔多式混酿", "notas_zh": ["橡木、香草、巧克力", "李子、黑醋栗", "皮革、泥土、烟熏"], "harmoniza_zh": ["牛肉", "羊肉", "禽肉", "野味（鹿肉等）"]}'::jsonb where item_id = '0fe0b4fa-d071-462f-b90e-1b909ccdba26' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "南非斯泰伦博斯", "estilo_zh": "南非波尔多式混酿", "notas_zh": ["橡木、香草、烟草", "黑醋栗、黑加仑", "皮革、泥土、烟熏"], "harmoniza_zh": ["牛肉", "羊肉", "禽肉", "野味（鹿肉等）"]}'::jsonb where item_id = 'c120e46b-f54b-4e96-bfd3-2d772c177898' and vivino is not null;
update menu_extra set vivino = vivino || '{"regiao_zh": "南非斯泰伦博斯", "estilo_zh": "南非皮诺塔吉", "notas_zh": ["橡木、巧克力、雪松", "深色水果、黑醋栗", "皮革、烟熏"], "harmoniza_zh": ["牛肉", "禽肉", "野味（鹿肉等）"]}'::jsonb where item_id = 'b2af138f-1b6f-4f5c-9c72-acae97b82285' and vivino is not null;

-- destaques activos
update menu_destaques set titulo_en = coalesce(nullif(btrim(titulo_en), ''), 'Brazilian-style picanha'), texto_en = coalesce(nullif(btrim(texto_en), ''), 'Best paired with Terra Linda Syrah.'), titulo_zh = '巴西式烤牛臀肉', texto_zh = '推荐搭配 Terra Linda 西拉红葡萄酒。' where id = 'd02';
update menu_destaques set titulo_en = coalesce(nullif(btrim(titulo_en), ''), 'Happy hour 5 to 7 pm'), texto_en = coalesce(nullif(btrim(texto_en), ''), '2M draft 500 ml for 150 MT on the terrace.'), titulo_zh = '欢乐时光 17:00 至 19:00', texto_zh = '露台 2M 生啤 500毫升，只需 150 MT。' where id = 'd03';
update menu_destaques set titulo_en = coalesce(nullif(btrim(titulo_en), ''), 'Live music'), texto_en = coalesce(nullif(btrim(texto_en), ''), 'Sunday on the terrace, from 2 pm.'), titulo_zh = '现场音乐', texto_zh = '周日露台，下午2点开始。' where id = 'd04';

-- eventos do menu
update menu_eventos set titulo_zh = 'Shakil Faquir 现场音乐', texto_zh = '在海边轻松惬意的氛围中享受现场音乐的特别时刻，尽显 Requinte Wine Restaurante 的独特魅力。', quando_zh = '每周五 18:00 和每周日 14:30，Clube Náutico 餐厅', link_texto_zh = '在 Instagram 查看' where id = 'shakil-ao-vivo';
update menu_eventos set titulo_zh = '贝拉航海俱乐部跨年夜', texto_zh = '自助晚餐、巴西烤肉、现场音乐和烟花。', quando_zh = '12月31日（星期四）19:30' where id = 'reveillon-cnb-2026';

-- textos da Config
insert into menu_config (chave, valor, nota) select 'texto_boas_vindas_zh', '欢迎光临。您可以在这里直接点餐，也可以随时呼叫服务员。', 'Chinês/inglês do menu digital (0070)' where not exists (select 1 from menu_config where chave = 'texto_boas_vindas_zh');
update menu_config set valor = '欢迎光临。您可以在这里直接点餐，也可以随时呼叫服务员。' where chave = 'texto_boas_vindas_zh' and btrim(coalesce(valor, '')) = '';
insert into menu_config (chave, valor, nota) select 'texto_garcom_vem_zh', '服务员马上就来。', 'Chinês/inglês do menu digital (0070)' where not exists (select 1 from menu_config where chave = 'texto_garcom_vem_zh');
update menu_config set valor = '服务员马上就来。' where chave = 'texto_garcom_vem_zh' and btrim(coalesce(valor, '')) = '';
insert into menu_config (chave, valor, nota) select 'texto_indisponivel_zh', '抱歉，此菜品已售罄。服务员会为您推荐其他选择。', 'Chinês/inglês do menu digital (0070)' where not exists (select 1 from menu_config where chave = 'texto_indisponivel_zh');
update menu_config set valor = '抱歉，此菜品已售罄。服务员会为您推荐其他选择。' where chave = 'texto_indisponivel_zh' and btrim(coalesce(valor, '')) = '';
insert into menu_config (chave, valor, nota) select 'texto_agradecimento_zh', '很高兴在 Requinte 接待您，欢迎再次光临！', 'Chinês/inglês do menu digital (0070)' where not exists (select 1 from menu_config where chave = 'texto_agradecimento_zh');
update menu_config set valor = '很高兴在 Requinte 接待您，欢迎再次光临！' where chave = 'texto_agradecimento_zh' and btrim(coalesce(valor, '')) = '';
insert into menu_config (chave, valor, nota) select 'texto_garcom_vem_en', 'Your waiter is on the way.', 'Chinês/inglês do menu digital (0070)' where not exists (select 1 from menu_config where chave = 'texto_garcom_vem_en');
update menu_config set valor = 'Your waiter is on the way.' where chave = 'texto_garcom_vem_en' and btrim(coalesce(valor, '')) = '';
insert into menu_config (chave, valor, nota) select 'texto_indisponivel_en', 'Sorry, this item is sold out. Your waiter will suggest an alternative.', 'Chinês/inglês do menu digital (0070)' where not exists (select 1 from menu_config where chave = 'texto_indisponivel_en');
update menu_config set valor = 'Sorry, this item is sold out. Your waiter will suggest an alternative.' where chave = 'texto_indisponivel_en' and btrim(coalesce(valor, '')) = '';
insert into menu_config (chave, valor, nota) select 'texto_agradecimento_en', 'It was a pleasure to welcome you to Requinte. Come back soon!', 'Chinês/inglês do menu digital (0070)' where not exists (select 1 from menu_config where chave = 'texto_agradecimento_en');
update menu_config set valor = 'It was a pleasure to welcome you to Requinte. Come back soon!' where chave = 'texto_agradecimento_en' and btrim(coalesce(valor, '')) = '';
