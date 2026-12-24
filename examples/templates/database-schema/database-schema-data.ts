import type { Table } from './database-schema'

/** Sample data of an online shop. Replace it with the tables of your database. */
export const tables: Table[] = [
  {
    name: 'customers',
    columns: [
      { name: 'id', type: 'uuid', primaryKey: true },
      { name: 'email', type: 'text' },
      { name: 'name', type: 'text' },
      { name: 'phone', type: 'text', nullable: true },
      { name: 'created_at', type: 'timestamp' }
    ]
  },
  {
    name: 'categories',
    columns: [
      { name: 'id', type: 'int', primaryKey: true },
      {
        name: 'parent_id',
        type: 'int',
        nullable: true,
        references: { table: 'categories', column: 'id' }
      },
      { name: 'name', type: 'text' }
    ]
  },
  {
    name: 'addresses',
    columns: [
      { name: 'id', type: 'uuid', primaryKey: true },
      {
        name: 'customer_id',
        type: 'uuid',
        references: { table: 'customers', column: 'id' }
      },
      { name: 'street', type: 'text' },
      { name: 'city', type: 'text' },
      { name: 'postcode', type: 'text' },
      { name: 'country', type: 'char(2)' }
    ]
  },
  {
    name: 'products',
    columns: [
      { name: 'id', type: 'uuid', primaryKey: true },
      {
        name: 'category_id',
        type: 'int',
        references: { table: 'categories', column: 'id' }
      },
      { name: 'name', type: 'text' },
      { name: 'price', type: 'decimal' },
      { name: 'stock', type: 'int' }
    ]
  },
  {
    name: 'orders',
    columns: [
      { name: 'id', type: 'uuid', primaryKey: true },
      {
        name: 'customer_id',
        type: 'uuid',
        references: { table: 'customers', column: 'id' }
      },
      {
        name: 'address_id',
        type: 'uuid',
        references: { table: 'addresses', column: 'id' }
      },
      { name: 'status', type: 'text' },
      { name: 'total', type: 'decimal' },
      { name: 'created_at', type: 'timestamp' }
    ]
  },
  {
    name: 'reviews',
    columns: [
      { name: 'id', type: 'uuid', primaryKey: true },
      {
        name: 'product_id',
        type: 'uuid',
        references: { table: 'products', column: 'id' }
      },
      {
        name: 'customer_id',
        type: 'uuid',
        references: { table: 'customers', column: 'id' }
      },
      { name: 'rating', type: 'int' },
      { name: 'comment', type: 'text', nullable: true }
    ]
  },
  {
    name: 'shipments',
    columns: [
      { name: 'id', type: 'uuid', primaryKey: true },
      {
        name: 'order_id',
        type: 'uuid',
        references: { table: 'orders', column: 'id' }
      },
      { name: 'carrier', type: 'text' },
      { name: 'tracking_code', type: 'text', nullable: true },
      { name: 'sent_at', type: 'timestamp', nullable: true }
    ]
  },
  {
    name: 'payments',
    columns: [
      { name: 'id', type: 'uuid', primaryKey: true },
      {
        name: 'order_id',
        type: 'uuid',
        references: { table: 'orders', column: 'id' }
      },
      { name: 'method', type: 'text' },
      { name: 'amount', type: 'decimal' },
      { name: 'paid_at', type: 'timestamp', nullable: true }
    ]
  },
  {
    name: 'order_items',
    columns: [
      { name: 'id', type: 'uuid', primaryKey: true },
      {
        name: 'order_id',
        type: 'uuid',
        references: { table: 'orders', column: 'id' }
      },
      {
        name: 'product_id',
        type: 'uuid',
        references: { table: 'products', column: 'id' }
      },
      { name: 'quantity', type: 'int' },
      { name: 'unit_price', type: 'decimal' }
    ]
  }
]
