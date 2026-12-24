/** What dbt does not know. Load this from your own service. */
export const portalData: Record<string, { owner: string; cost: string }> = {
  'model.jaffle_shop.orders': { owner: 'Shop team', cost: '$40' },
  'model.jaffle_shop.daily_revenue': { owner: 'Finance', cost: '$15' },
  'model.jaffle_shop.channel_attribution': { owner: 'Marketing', cost: '$180' },
  'exposure.jaffle_shop.revenue_dashboard': { owner: 'Finance', cost: '$60' },
  'exposure.jaffle_shop.campaign_report': { owner: 'Marketing', cost: '$20' },
  'exposure.jaffle_shop.churn_model': { owner: 'Data science', cost: '$90' }
}
