import { bigint, datetime, index, mysqlEnum, mysqlTable, text, uniqueIndex, varchar } from 'drizzle-orm/mysql-core';
import { createdAtColumn, defaultNowDatetime } from '@server/db/schema/helpers';
import { wallets } from '@server/db/schema/finance';
import { workspaces } from '@server/db/schema/workspaces';

export const clients = mysqlTable('clients', {
  id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
  workspaceId: bigint('workspace_id', { mode: 'number', unsigned: true })
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 140 }).notNull(),
  email: varchar('email', { length: 191 }),
  phone: varchar('phone', { length: 40 }),
  company: varchar('company', { length: 140 }),
  notes: text('notes'),
  createdAt: createdAtColumn(),
});

export const projects = mysqlTable(
  'projects',
  {
  id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
  workspaceId: bigint('workspace_id', { mode: 'number', unsigned: true })
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  clientId: bigint('client_id', { mode: 'number', unsigned: true }).references(() => clients.id, {
    onDelete: 'set null',
  }),
  name: varchar('name', { length: 160 }).notNull(),
  status: mysqlEnum('status', ['active', 'completed', 'paused']).notNull().default('active'),
  budgetMinor: bigint('budget_minor', { mode: 'number' }).default(0).notNull(),
  /** Dompet khusus project (opsional): transaksi dompet ini otomatis dihitung ke project. Satu dompet maks. satu project. */
  walletId: bigint('wallet_id', { mode: 'number', unsigned: true }).references(() => wallets.id, {
    onDelete: 'set null',
  }),
  createdAt: createdAtColumn(),
  },
  (table) => [uniqueIndex('uq_project_wallet').on(table.walletId)]
);

/**
 * Pos alokasi dana project: `expense` = pos biaya (transportasi, konsumsi, …),
 * `payout` = bagian untuk orang (nama bebas) dengan status dibayar.
 * Realisasi dihitung dari transaksi pengeluaran yang `allocation_id`-nya menunjuk ke pos ini.
 */
export const projectAllocations = mysqlTable(
  'project_allocations',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    workspaceId: bigint('workspace_id', { mode: 'number', unsigned: true })
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: bigint('project_id', { mode: 'number', unsigned: true })
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    kind: mysqlEnum('kind', ['expense', 'payout']).notNull().default('expense'),
    name: varchar('name', { length: 140 }).notNull(),
    plannedMinor: bigint('planned_minor', { mode: 'number' }).notNull().default(0),
    notes: text('notes'),
    createdAt: createdAtColumn(),
  },
  (table) => [index('idx_allocation_project').on(table.projectId)]
);

export const invoices = mysqlTable(
  'invoices',
  {
  id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
  workspaceId: bigint('workspace_id', { mode: 'number', unsigned: true })
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  clientId: bigint('client_id', { mode: 'number', unsigned: true }).references(() => clients.id, {
    onDelete: 'set null',
  }),
  projectId: bigint('project_id', { mode: 'number', unsigned: true }).references(() => projects.id, {
    onDelete: 'set null',
  }),
  invoiceNumber: varchar('invoice_number', { length: 60 }).notNull(),
  title: varchar('title', { length: 160 }).notNull(),
  amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
  paidMinor: bigint('paid_minor', { mode: 'number' }).notNull().default(0),
  currencyCode: varchar('currency_code', { length: 10 }).notNull().default('IDR'),
  status: mysqlEnum('status', ['draft', 'sent', 'partial', 'paid', 'overdue'])
    .notNull()
    .default('draft'),
  dueDate: datetime('due_date', { mode: 'date' }),
  issuedAt: defaultNowDatetime('issued_at'),
  createdAt: createdAtColumn(),
  },
  // Nomor invoice unik per Workspace.
  (table) => [uniqueIndex('uq_invoice_number').on(table.workspaceId, table.invoiceNumber)]
);
