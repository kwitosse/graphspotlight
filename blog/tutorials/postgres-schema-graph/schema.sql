with tables as (
  select c.oid, n.nspname as schema, c.relname as name,
    format('%I.%I', n.nspname, c.relname) as id
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p') and not c.relispartition
    and n.nspname <> 'information_schema' and n.nspname !~ '^pg_'
), table_list as (
  select t.id, json_build_object(
    'id', t.id, 'schema', t.schema, 'name', t.name,
    'columns', (
      select coalesce(json_agg(json_build_object(
        'name', a.attname,
        'type', format_type(a.atttypid, a.atttypmod),
        'notNull', a.attnotnull
      ) order by a.attnum), '[]')
      from pg_attribute a
      where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
    ),
    'primaryKey', (
      select coalesce(json_agg(a.attname order by k.position), '[]')
      from pg_constraint p
      cross join unnest(p.conkey) with ordinality as k(attnum, position)
      join pg_attribute a on a.attrelid = t.oid and a.attnum = k.attnum
      where p.conrelid = t.oid and p.contype = 'p'
    )
  ) as item
  from tables t
), key_list as (
  select source.id, f.conname, json_build_object(
    'name', f.conname, 'from', source.id, 'to', target.id,
    'columns', (
      select json_agg(json_build_object('from', a.attname, 'to', b.attname)
        order by k.position)
      from unnest(f.conkey, f.confkey)
        with ordinality as k(from_column, to_column, position)
      join pg_attribute a on a.attrelid = f.conrelid and a.attnum = k.from_column
      join pg_attribute b on b.attrelid = f.confrelid and b.attnum = k.to_column
    )
  ) as item
  from pg_constraint f
  join tables source on source.oid = f.conrelid
  join tables target on target.oid = f.confrelid
  where f.contype = 'f' and f.conparentid = 0
)
select json_build_object(
  'tables', (select coalesce(json_agg(item order by id), '[]') from table_list),
  'foreignKeys', (
    select coalesce(json_agg(item order by id, conname), '[]') from key_list
  )
);
