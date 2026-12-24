# Sample data

Trimmed `manifest.json` (schema v12) and `run_results.json` (schema v6) from a
real `dbt build` with dbt Core 1.12.8 and dbt-duckdb 1.12.0, written by
`scripts/trim-artifacts.mjs`.

The dbt project is
[jaffle_shop_duckdb](https://github.com/dbt-labs/jaffle_shop_duckdb) by dbt Labs
(Apache License 2.0, commit 20cc904). We added the source `app`, the snapshot,
the exposures, and the models `stg_support_tickets`, `stg_web_sessions`,
`daily_revenue`, `order_status_history`, `customer_health` and
`channel_attribution`. One test fails on purpose, and `channel_attribution`
contains extra work so that it runs slowly.
