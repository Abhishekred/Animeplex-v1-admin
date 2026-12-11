-- Applied to the AnimePlex project; defaults preserve the original UI.
alter table public.animeplex_update_config add column if not exists catalogue_ui jsonb not null default '{"version":1,"enabled":false,"series_see_all":false,"series_count":false,"glass_bottom":false,"movie_columns":3,"show_trending":true}'::jsonb;
alter table public.animeplex_update_config add constraint catalogue_ui_v1_shape check (
jsonb_typeof(catalogue_ui)='object' and catalogue_ui->'version'='1'::jsonb
and catalogue_ui ?& array['version','enabled','series_see_all','series_count','glass_bottom','movie_columns','show_trending']
and jsonb_typeof(catalogue_ui->'enabled')='boolean'
and jsonb_typeof(catalogue_ui->'series_see_all')='boolean'
and jsonb_typeof(catalogue_ui->'series_count')='boolean'
and jsonb_typeof(catalogue_ui->'glass_bottom')='boolean'
and jsonb_typeof(catalogue_ui->'show_trending')='boolean'
and catalogue_ui->'movie_columns' in ('2'::jsonb,'3'::jsonb,'4'::jsonb)
);