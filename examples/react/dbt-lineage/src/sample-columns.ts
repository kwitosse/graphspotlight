/**
 * Columns of the sample project. dbt writes them to manifest.json only when they
 * are described in a YAML file, which this sample does not do.
 */
const columns: Record<string, string> = {
  'seed.jaffle_shop.raw_customers': 'id first_name last_name',
  'seed.jaffle_shop.raw_orders': 'id user_id order_date status',
  'seed.jaffle_shop.raw_payments': 'id order_id payment_method amount',
  'source.jaffle_shop.app.support_tickets':
    'ticket_id customer_id opened_at closed_at topic',
  'source.jaffle_shop.app.web_sessions':
    'session_id customer_id started_at channel',
  'model.jaffle_shop.stg_customers': 'customer_id first_name last_name',
  'model.jaffle_shop.stg_orders': 'order_id customer_id order_date status',
  'model.jaffle_shop.stg_payments': 'payment_id order_id payment_method amount',
  'model.jaffle_shop.stg_support_tickets':
    'ticket_id customer_id opened_at closed_at topic',
  'model.jaffle_shop.stg_web_sessions':
    'session_id customer_id started_at channel',
  'model.jaffle_shop.orders': 'order_id customer_id order_date status amount',
  'model.jaffle_shop.customers':
    'customer_id first_name last_name first_order number_of_orders customer_lifetime_value',
  'model.jaffle_shop.order_status_history': 'order_id status valid_from',
  'model.jaffle_shop.customer_health':
    'customer_id customer_lifetime_value open_tickets',
  'model.jaffle_shop.channel_attribution': 'channel customer_id amount',
  'model.jaffle_shop.daily_revenue': 'order_date amount',
  'snapshot.jaffle_shop.orders_snapshot':
    'order_id status dbt_valid_from dbt_valid_to'
}

export const sampleColumns = new Map(
  Object.entries(columns).map(([id, names]) => [id, names.split(' ')])
)
