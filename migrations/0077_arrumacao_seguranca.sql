-- 0077_arrumacao_seguranca (2/12/2026, a pedido do Carlos): arrumação apontada pelo relatório de segurança do Supabase.
-- 1. search_path fixo nas 26 funções auxiliares que ainda não o tinham (evita que uma função use, por engano
--    ou de propósito, objectos de outro esquema com o mesmo nome).
-- 2. As funções de gatilho do módulo das mesas deixam de poder ser chamadas pela API (anon e authenticated).
--    Os gatilhos continuam a funcionar: o PostgreSQL só verifica a permissão quando o gatilho é criado.
-- Não incluído, de propósito: a lista pública de nomes da entrada da equipa (fn_entrada_nomes), por decisão do
-- Carlos; a extensão citext no esquema public (mudá-la de esquema pode partir colunas e funções que a usam).
alter function public.fn_auditar() set search_path = public, extensions;
alter function public.fn_bloquear() set search_path = public, extensions;
alter function public.fn_gerar_codigo_curto(p_evento uuid, p_tipo tipo_bilhete_kind) set search_path = public, extensions;
alter function public.fn_norm_telemovel(p text) set search_path = public, extensions;
alter function public.fn_qtds_texto(a integer[]) set search_path = public, extensions;
alter function public.fn_touch_actualizado() set search_path = public, extensions;
alter function public.menu_aniv(s text) set search_path = public, extensions;
alter function public.menu_aniv_txt(a integer[]) set search_path = public, extensions;
alter function public.menu_bool(v jsonb) set search_path = public, extensions;
alter function public.menu_linha_obs(l menu_linhas) set search_path = public, extensions;
alter function public.menu_lista(s text) set search_path = public, extensions;
alter function public.menu_local() set search_path = public, extensions;
alter function public.menu_mediana(a numeric[]) set search_path = public, extensions;
alter function public.menu_mins(t timestamp with time zone) set search_path = public, extensions;
alter function public.menu_norm(s text) set search_path = public, extensions;
alter function public.menu_novo_id(p text) set search_path = public, extensions;
alter function public.menu_perfil_nome(p text) set search_path = public, extensions;
alter function public.menu_primeiro(s text) set search_path = public, extensions;
alter function public.menu_sim(b boolean) set search_path = public, extensions;
alter function public.menu_txt(s text, n integer) set search_path = public, extensions;
alter function public.menu_user_json(s staff) set search_path = public, extensions;
alter function public.mesas_historico_imutavel() set search_path = public, extensions;
alter function public.mesas_nivel_de_staff(s staff) set search_path = public, extensions;
alter function public.mesas_utilizador_sistema(p_nome text) set search_path = public, extensions;
alter function public.painel_mt(v numeric) set search_path = public, extensions;
alter function public.painel_pct(a numeric, b numeric) set search_path = public, extensions;

revoke execute on function public.mesas_tg_aviso_mesa() from public, anon, authenticated;
revoke execute on function public.mesas_tg_bilhete() from public, anon, authenticated;
revoke execute on function public.mesas_tg_encomenda() from public, anon, authenticated;
revoke execute on function public.mesas_tg_staff() from public, anon, authenticated;
revoke execute on function public.mesas_tg_utilizador_ligar_staff() from public, anon, authenticated;
