::: details Get a hint
Add a service with the key `payments` and name `Payments`. Then add
an entry to `dependencies` with `from` set to `orders` and `to` set to
`payments`. Keep the existing records.
:::

::: details See the complete JSON solution
Replace the records in the preview with this JSON, then choose **Load records**.

```json
{
  "services": [
    { "key": "gateway", "name": "Gateway" },
    { "key": "orders", "name": "Orders" },
    { "key": "database", "name": "Database" },
    { "key": "payments", "name": "Payments" }
  ],
  "dependencies": [
    { "from": "gateway", "to": "orders" },
    { "from": "orders", "to": "database" },
    { "from": "orders", "to": "payments" }
  ]
}
```

:::
