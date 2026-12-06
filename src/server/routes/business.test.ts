import { inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '@server/app';
import { env } from '@server/config/env';
import { closeDb, getDb } from '@server/db';
import { auditLogs, users, workspaceMembers, workspaces } from '@server/db/schema';
import { SESSION_COOKIE_NAME } from '@server/lib/security';
import { createSessionForUser, createUserWithDefaultWorkspace } from '@server/services/auth-service';
import type {
  ApiError,
  AuditLogPage,
  ClientItem,
  InvoiceItem,
  ProjectAllocationSummary,
  ProjectItem,
  TransactionDetail,
  TransactionPage,
  WorkspaceSummary,
  WorkspaceWallet,
} from '@shared/types/domain';
import { toDateKey } from '@shared/utils/schedule';

const app = createApp({ serveStaticClient: false });

type Json<T> = { ok: boolean; data: T; error: ApiError['error'] };
type Who = 'owner' | 'member';

describe.skipIf(!env.DATABASE_URL)('business routes (klien, project, invoice)', () => {
  const stamp = Date.now();
  const ids = {} as Record<Who, number>;
  const cookies = {} as Record<Who, string>;
  let ws = 0;
  let wallet = 0;
  let usdWallet = 0;

  async function send<T>(who: Who, method: string, url: string, body?: unknown) {
    const res = await app.request(url, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { Cookie: cookies[who], ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    });
    return { status: res.status, body: (await res.json()) as Json<T> };
  }
  const base = () => `/api/workspaces/${ws}`;
  const today = toDateKey(new Date());

  beforeAll(async () => {
    const db = getDb()!;
    for (const who of ['owner', 'member'] as Who[]) {
      const created = await createUserWithDefaultWorkspace(db, {
        name: `Uji ${who}`,
        email: `vitest-biz-${who}-${stamp}@example.test`,
        passwordHash: null,
      });
      ids[who] = created.user.id;
      cookies[who] = `${SESSION_COOKIE_NAME}=${await createSessionForUser(db, created.user.id)}`;
    }
    ws = (await send<WorkspaceSummary>('owner', 'POST', '/api/workspaces', { name: 'Studio Uji', type: 'business', primaryCurrency: 'IDR' }))
      .body.data.id;
    await db.insert(workspaceMembers).values({ workspaceId: ws, userId: ids.member, role: 'member' });
    wallet = (
      await send<WorkspaceWallet>('owner', 'POST', `${base()}/wallets`, {
        name: 'Rekening Usaha',
        kind: 'bank',
        currency: 'IDR',
        visibilityMode: 'workspace_only',
      })
    ).body.data.id;
    usdWallet = (
      await send<WorkspaceWallet>('owner', 'POST', `${base()}/wallets`, {
        name: 'PayPal',
        kind: 'ewallet',
        currency: 'USD',
        visibilityMode: 'workspace_only',
      })
    ).body.data.id;
  });

  afterAll(async () => {
    const db = getDb();
    const userIds = Object.values(ids);
    if (db && userIds.length > 0) {
      await db.delete(workspaces).where(inArray(workspaces.createdByUserId, userIds));
      await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, userIds));
      await db.delete(users).where(inArray(users.id, userIds));
    }
    await closeDb();
  });

  it('tracks invoice payments via linked income and computes project & client profit', async () => {
    const client = await send<ClientItem>('owner', 'POST', `${base()}/clients`, {
      name: 'PT Maju Jaya',
      email: 'Finance@MajuJaya.test',
      company: 'PT Maju Jaya',
    });
    expect(client.status).toBe(201);
    expect(client.body.data.email).toBe('finance@majujaya.test');
    expect((await send('member', 'POST', `${base()}/clients`, { name: 'Coba' })).status).toBe(403);

    const project = await send<ProjectItem>('owner', 'POST', `${base()}/projects`, {
      name: 'Website Company Profile',
      clientId: client.body.data.id,
      budgetMinor: 2_000_000,
    });
    expect(project.status).toBe(201);
    const projectId = project.body.data.id;

    const invoice = await send<InvoiceItem>('owner', 'POST', `${base()}/invoices`, {
      title: 'DP 50% Website',
      amountMinor: 5_000_000,
      clientId: client.body.data.id,
      projectId,
      issuedAt: today,
      dueDate: today,
      status: 'sent',
    });
    expect(invoice.status).toBe(201);
    expect(invoice.body.data.number).toBe(`INV-${today.slice(0, 7).replace('-', '')}-001`);
    expect(invoice.body.data.status).toBe('sent');
    const invoiceId = invoice.body.data.id;

    // Pembayaran sebagian oleh member (mencatat transaksi). Project diwarisi dari invoice.
    const pay1 = await send<TransactionDetail>('member', 'POST', `${base()}/transactions`, {
      type: 'income',
      walletId: wallet,
      amountMinor: 2_000_000,
      title: 'Pembayaran DP',
      invoiceId,
    });
    expect(pay1.status).toBe(201);
    expect(pay1.body.data).toMatchObject({ project: { id: projectId }, invoice: { id: invoiceId } });

    let inv = (await send<InvoiceItem[]>('owner', 'GET', `${base()}/invoices`)).body.data.find((i) => i.id === invoiceId)!;
    expect(inv).toMatchObject({ paidMinor: 2_000_000, status: 'partial', paymentCount: 1 });

    // Pelunasan dari dompet USD (dikonversi ke IDR) → lunas.
    const pay2 = await send<TransactionDetail>('owner', 'POST', `${base()}/transactions`, {
      type: 'income',
      walletId: usdWallet,
      amountMinor: 20_000, // $200
      exchangeRate: '15000',
      title: 'Pelunasan',
      invoiceId,
    });
    expect(pay2.status).toBe(201);
    inv = (await send<InvoiceItem[]>('owner', 'GET', `${base()}/invoices`)).body.data.find((i) => i.id === invoiceId)!;
    expect(inv).toMatchObject({ paidMinor: 5_000_000, status: 'paid' });

    // Hapus pembayaran → kembali sebagian.
    expect((await send('owner', 'DELETE', `${base()}/transactions/${pay2.body.data.id}`)).status).toBe(200);
    inv = (await send<InvoiceItem[]>('owner', 'GET', `${base()}/invoices`)).body.data.find((i) => i.id === invoiceId)!;
    expect(inv).toMatchObject({ paidMinor: 2_000_000, status: 'partial' });

    // Edit pembayaran ke nominal penuh → lunas.
    await send('member', 'PATCH', `${base()}/transactions/${pay1.body.data.id}`, {
      type: 'income',
      walletId: wallet,
      amountMinor: 5_000_000,
      title: 'Pembayaran penuh',
      invoiceId,
    });
    inv = (await send<InvoiceItem[]>('owner', 'GET', `${base()}/invoices`)).body.data.find((i) => i.id === invoiceId)!;
    expect(inv.status).toBe('paid');

    // Biaya project.
    await send('owner', 'POST', `${base()}/transactions`, {
      type: 'expense',
      walletId: wallet,
      amountMinor: 750_000,
      title: 'Hosting & domain',
      projectId,
    });

    const projects = (await send<ProjectItem[]>('member', 'GET', `${base()}/projects`)).body.data;
    expect(projects.find((p) => p.id === projectId)).toMatchObject({
      incomeMinor: 5_000_000,
      expenseMinor: 750_000,
      profitMinor: 4_250_000,
      client: { name: 'PT Maju Jaya' },
    });

    const clients = (await send<ClientItem[]>('member', 'GET', `${base()}/clients`)).body.data;
    expect(clients.find((c) => c.id === client.body.data.id)).toMatchObject({
      projectCount: 1,
      invoicedMinor: 5_000_000,
      paidMinor: 5_000_000,
      outstandingMinor: 0,
      profitMinor: 4_250_000,
    });

    const list = (await send<TransactionPage>('owner', 'GET', `${base()}/transactions`)).body.data;
    expect(list.items.find((t) => t.title === 'Hosting & domain')?.project?.name).toBe('Website Company Profile');
  });

  it('allocates project funds into pos, tracks spending/payout, and links a dedicated project wallet', async () => {
    const eventWallet = (
      await send<WorkspaceWallet>('owner', 'POST', `${base()}/wallets`, {
        name: 'Kas Event',
        kind: 'cash',
        currency: 'IDR',
        visibilityMode: 'workspace_only',
      })
    ).body.data.id;

    const project = await send<ProjectItem>('owner', 'POST', `${base()}/projects`, { name: 'Event Gathering', walletId: eventWallet });
    expect(project.status).toBe(201);
    expect(project.body.data.wallet).toEqual({ id: eventWallet, name: 'Kas Event' });
    const projectId = project.body.data.id;
    const other = await send<ProjectItem>('owner', 'POST', `${base()}/projects`, { name: 'Lain', walletId: eventWallet });
    expect(other.status).toBe(409);
    expect(other.body.error.code).toBe('WALLET_IN_USE');

    // Dana masuk ke dompet project tanpa memilih project → otomatis dihitung ke project.
    const income = await send<TransactionDetail>('owner', 'POST', `${base()}/transactions`, {
      type: 'income',
      walletId: eventWallet,
      amountMinor: 10_000_000,
      title: 'Pembayaran event',
    });
    expect(income.status).toBe(201);
    expect(income.body.data.project?.id).toBe(projectId);

    const pos = async (kind: 'expense' | 'payout', name: string, plannedMinor: number) => {
      const res = await send<{ id: number }>('owner', 'POST', `${base()}/projects/${projectId}/allocations`, { kind, name, plannedMinor });
      expect(res.status).toBe(201);
      return res.body.data.id;
    };
    const transport = await pos('expense', 'Transportasi', 2_000_000);
    await pos('payout', 'Budi', 2_000_000);
    const sari = await pos('payout', 'Sari', 2_000_000);
    expect((await send('member', 'POST', `${base()}/projects/${projectId}/allocations`, { kind: 'expense', name: 'X', plannedMinor: 1 })).status).toBe(403);

    // Pos tanpa project eksplisit → project diwarisi dari pos.
    const spent = await send<TransactionDetail>('owner', 'POST', `${base()}/transactions`, {
      type: 'expense',
      walletId: wallet,
      amountMinor: 2_350_000,
      title: 'Sewa bus',
      allocationId: transport,
    });
    expect(spent.status).toBe(201);
    expect(spent.body.data.project?.id).toBe(projectId);
    expect(spent.body.data.allocation).toEqual({ id: transport, name: 'Transportasi', kind: 'expense' });

    await send('owner', 'POST', `${base()}/transactions`, {
      type: 'expense',
      walletId: eventWallet,
      amountMinor: 1_000_000,
      title: 'Bayar Sari (sebagian)',
      allocationId: sari,
    });
    await send('owner', 'POST', `${base()}/transactions`, { type: 'expense', walletId: eventWallet, amountMinor: 250_000, title: 'Parkir' });

    // Validasi: pos hanya untuk pengeluaran, dan harus milik project yang dipilih.
    const onIncome = await send('owner', 'POST', `${base()}/transactions`, {
      type: 'income',
      walletId: wallet,
      amountMinor: 1,
      title: 'x',
      allocationId: transport,
    });
    expect(onIncome.body.error.code).toBe('VALIDATION_ERROR');
    const mismatch = await send('owner', 'POST', `${base()}/transactions`, {
      type: 'expense',
      walletId: wallet,
      amountMinor: 1,
      title: 'x',
      projectId: (await send<ProjectItem>('owner', 'POST', `${base()}/projects`, { name: 'Project B' })).body.data.id,
      allocationId: transport,
    });
    expect(mismatch.body.error.code).toBe('ALLOCATION_PROJECT_MISMATCH');

    const summary = await send<ProjectAllocationSummary>('member', 'GET', `${base()}/projects/${projectId}/allocations`);
    expect(summary.status).toBe(200);
    expect(summary.body.data).toMatchObject({
      incomeMinor: 10_000_000,
      expenseMinor: 3_600_000,
      allocatedMinor: 6_000_000,
      unallocatedMinor: 4_000_000,
      usedMinor: 3_350_000,
      unassignedExpenseMinor: 250_000,
      unassignedCount: 1,
      cashMinor: 6_400_000,
    });
    expect(summary.body.data.allocations.map((a) => [a.name, a.usedMinor])).toEqual([
      ['Transportasi', 2_350_000],
      ['Budi', 0],
      ['Sari', 1_000_000],
    ]);

    const unassigned = await send<TransactionPage>('owner', 'GET', `${base()}/transactions?projectId=${projectId}&unallocated=1`);
    expect(unassigned.body.data.items.map((t) => t.title)).toEqual(['Parkir']);

    // Hapus pos → transaksinya tetap ada, kembali ke "belum masuk pos".
    expect((await send('owner', 'DELETE', `${base()}/projects/${projectId}/allocations/${sari}`)).status).toBe(200);
    const after = await send<ProjectAllocationSummary>('owner', 'GET', `${base()}/projects/${projectId}/allocations`);
    expect(after.body.data.unassignedCount).toBe(2);
    expect(after.body.data.expenseMinor).toBe(3_600_000);

    const audit = await send<AuditLogPage>('owner', 'GET', `${base()}/audit-logs?entityType=project_allocation`);
    const summaries = audit.body.data.items.map((i) => i.summary.replace(/\s/g, ' '));
    expect(summaries).toContain('menambah bagian "Budi" Rp 2.000.000 di project "Event Gathering"');
    expect(summaries).toContain('menghapus bagian "Sari" dari project "Event Gathering"');
  });

  it('validates links, numbers and roles', async () => {
    const foreign = await send('owner', 'POST', `${base()}/transactions`, {
      type: 'income',
      walletId: wallet,
      amountMinor: 1,
      title: 'x',
      invoiceId: 999_999_999,
    });
    expect(foreign.body.error.code).toBe('INVOICE_NOT_FOUND');
    expect(
      (await send('owner', 'POST', `${base()}/transactions`, { type: 'expense', walletId: wallet, amountMinor: 1, title: 'x', projectId: 999_999_999 }))
        .body.error.code
    ).toBe('PROJECT_NOT_FOUND');

    const custom = await send<InvoiceItem>('owner', 'POST', `${base()}/invoices`, {
      number: 'MJ-2026-01',
      title: 'Maintenance',
      amountMinor: 500_000,
      issuedAt: today,
    });
    expect(custom.body.data).toMatchObject({ number: 'MJ-2026-01', status: 'draft' });
    const dup = await send('owner', 'POST', `${base()}/invoices`, { number: 'MJ-2026-01', title: 'Lagi', amountMinor: 1, issuedAt: today });
    expect(dup.body.error.code).toBe('INVOICE_NUMBER_TAKEN');
    expect((await send('member', 'DELETE', `${base()}/invoices/${custom.body.data.id}`)).status).toBe(403);

    // Hapus invoice yang sudah dibayar: transaksi pembayaran tetap ada, hanya dilepas.
    const pay = await send<TransactionDetail>('owner', 'POST', `${base()}/transactions`, {
      type: 'income',
      walletId: wallet,
      amountMinor: 500_000,
      title: 'Bayar maintenance',
      invoiceId: custom.body.data.id,
    });
    expect((await send('owner', 'DELETE', `${base()}/invoices/${custom.body.data.id}`)).status).toBe(200);
    const after = await send<TransactionDetail>('owner', 'GET', `${base()}/transactions/${pay.body.data.id}`);
    expect(after.body.data.invoice).toBeNull();

    // Mata uang utama terkunci setelah ada data bisnis.
    expect((await send('owner', 'PATCH', base(), { primaryCurrency: 'USD' })).body.error.code).toBe('CURRENCY_LOCKED');
  });
});
