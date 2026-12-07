import { ArrowLeft, CircleAlert, Inbox, Pencil, Plus, Receipt, UserRound, Wallet } from 'lucide-react';
import { type FormEvent, useRef, useState } from 'react';
import { FormField, getInputClassName } from '@client/components/FormField';
import { Modal, ModalBody, ModalFooter, ModalHeader } from '@client/components/Modal';
import { SegmentThumb } from '@client/components/SegmentThumb';
import type { TransactionPrefill } from '@client/components/TransactionDialog';
import { TransactionList } from '@client/components/TransactionList';
import { AmountInput, EmptyState, ErrorBox, LoadingSkeleton, PrimaryButton, ProgressBar, SecondaryButton } from '@client/components/ui';
import { apiFetch } from '@client/lib/api';
import { PROJECT_STATUS } from '@client/lib/labels';
import { formatMoney } from '@client/lib/privacy';
import { useApi } from '@client/lib/useApi';
import { DeleteRow, Stat, useAction } from '@client/pages/projectUi';
import type {
  AllocationKind,
  ProjectAllocationItem,
  ProjectAllocationSummary,
  ProjectItem,
  TransactionItem,
  TransactionPage,
  WorkspaceSummary,
} from '@shared/types/domain';
import { type PayoutStatus, expenseAllocationStatus, payoutStatus } from '@shared/utils/allocation';
import { budgetPercent } from '@shared/utils/budget';
import { formatAmountInput, parseAmountInput } from '@shared/utils/money';
import { canManagePlanning, canRecordTransactions } from '@shared/utils/permissions';

const PAYOUT_STATUS: Record<PayoutStatus, { label: string; tone: string }> = {
  unpaid: { label: 'Belum dibayar', tone: 'bg-amber-50 text-amber-800' },
  partial: { label: 'Sebagian', tone: 'bg-sky-50 text-sky-700' },
  paid: { label: 'Lunas', tone: 'bg-emerald-50 text-emerald-700' },
  overpaid: { label: 'Lebih bayar', tone: 'bg-rose-50 text-rose-700' },
};

interface ProjectDetailProps {
  workspace: WorkspaceSummary;
  project: ProjectItem;
  dataVersion: number;
  onBack: () => void;
  onEdit: () => void;
  onChanged: () => void;
  onOpenTransaction: (item: TransactionItem) => void;
  onRecord: (prefill: TransactionPrefill) => void;
}

type PosDialog = { item: ProjectAllocationItem | null; kind: AllocationKind };

/** Detail project: ringkasan dana & alokasi per pos (biaya / bagian orang) beserta realisasinya. */
export function ProjectDetail({
  workspace,
  project: initialProject,
  dataVersion,
  onBack,
  onEdit,
  onChanged,
  onOpenTransaction,
  onRecord,
}: ProjectDetailProps) {
  const base = `/api/workspaces/${workspace.id}/projects/${initialProject.id}`;
  const summary = useApi<ProjectAllocationSummary>(`${base}/allocations`, dataVersion);
  const unassigned = useApi<TransactionPage>(
    summary.data && summary.data.unassignedCount > 0
      ? `/api/workspaces/${workspace.id}/transactions?projectId=${initialProject.id}&unallocated=1&limit=20`
      : null,
    dataVersion
  );
  const [dialog, setDialog] = useState<PosDialog | null>(null);
  const [open, setOpen] = useState(false);
  /** Aksi yang dijalankan setelah dialog pos selesai menutup (agar dua modal tidak bertumpuk). */
  const afterClose = useRef<(() => void) | null>(null);
  const canManage = canManagePlanning(workspace.role);
  const canRecord = canRecordTransactions(workspace.role);
  const currency = workspace.primaryCurrency;
  const data = summary.data;
  const project = data?.project ?? initialProject;
  const status = PROJECT_STATUS[project.status];

  /** Pos yang ada dibuka sebagai detail (semua role); pos baru hanya untuk pengelola. */
  function showPos(state: PosDialog) {
    if (!state.item && !canManage) return;
    setDialog(state);
    setOpen(true);
  }

  function record(allocation: ProjectAllocationItem) {
    const remaining = Math.max(0, allocation.plannedMinor - allocation.usedMinor);
    onRecord({
      type: 'expense',
      projectId: project.id,
      allocationId: allocation.id,
      walletId: project.wallet?.id ?? null,
      amountMinor: allocation.kind === 'payout' && remaining > 0 ? remaining : null,
      title: allocation.kind === 'payout' ? `Bayar ${allocation.name} – ${project.name}` : `${allocation.name} – ${project.name}`,
    });
  }

  const expenses = data?.allocations.filter((a) => a.kind === 'expense') ?? [];
  const payouts = data?.allocations.filter((a) => a.kind === 'payout') ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <button
            type="button"
            onClick={onBack}
            className="-ml-1 inline-flex items-center gap-1 rounded-lg px-1 py-0.5 text-xs font-medium text-slate-500 transition hover:text-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Semua project
          </button>
          <h2 className="truncate text-lg font-bold tracking-tight text-slate-900">{project.name}</h2>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
            <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${status.tone}`}>{status.label}</span>
            <span>{project.client?.name ?? 'Tanpa klien'}</span>
            {project.wallet ? (
              <span className="inline-flex items-center gap-1">
                <Wallet className="h-3.5 w-3.5" /> Dompet {project.wallet.name}
              </span>
            ) : null}
          </p>
        </div>
        {canManage ? (
          <SecondaryButton onClick={onEdit}>
            <Pencil className="h-4 w-4" /> Ubah project
          </SecondaryButton>
        ) : null}
      </div>

      {summary.error ? <ErrorBox>{summary.error}</ErrorBox> : null}

      {!data ? (
        summary.loading ? <LoadingSkeleton label="Memuat alokasi..." /> : null
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Stat label="Dana masuk" value={formatMoney(data.incomeMinor, currency)} tone="text-emerald-700" hint="Dari pemasukan project" />
            <Stat label="Teralokasi" value={formatMoney(data.allocatedMinor, currency)} hint={`${data.allocations.length} pos`} />
            <Stat
              label={data.unallocatedMinor < 0 ? 'Alokasi melebihi dana' : 'Belum dialokasikan'}
              value={formatMoney(Math.abs(data.unallocatedMinor), currency)}
              tone={data.unallocatedMinor < 0 ? 'text-rose-700' : data.unallocatedMinor > 0 ? 'text-amber-700' : 'text-slate-900'}
              hint={data.unallocatedMinor < 0 ? 'Tunggu dana masuk / kurangi pos' : 'Sisa dana yang belum dibagi'}
            />
            <Stat
              label="Sisa kas project"
              value={formatMoney(data.cashMinor, currency)}
              tone={data.cashMinor < 0 ? 'text-rose-700' : 'text-slate-900'}
              hint={`Keluar ${formatMoney(data.expenseMinor, currency)}`}
            />
          </section>

          {data.allocations.length > 0 ? (
            <section className="grid grid-cols-2 gap-3 xl:grid-cols-3">
              <Stat
                label="Total over"
                value={formatMoney(data.overMinor, currency)}
                tone={data.overMinor > 0 ? 'text-rose-700' : 'text-slate-900'}
                hint={data.overCount > 0 ? `${data.overCount} pos melebihi rencana` : 'Semua pos sesuai rencana'}
              />
              <Stat
                label="Belum terbayar"
                value={formatMoney(data.unpaidPayoutMinor, currency)}
                tone={data.unpaidPayoutMinor > 0 ? 'text-amber-700' : 'text-slate-900'}
                hint={data.unpaidPayoutCount > 0 ? `${data.unpaidPayoutCount} orang belum lunas` : 'Semua bagian sudah lunas'}
              />
              <Stat
                label="Perkiraan sisa akhir"
                value={`${data.projectedMinor < 0 ? '−' : ''}${formatMoney(Math.abs(data.projectedMinor), currency)}`}
                tone={data.projectedMinor < 0 ? 'text-rose-700' : 'text-emerald-700'}
                hint={data.projectedMinor < 0 ? 'Dana kurang bila semua dibayar' : 'Sisa kas setelah semua dibayar'}
                className="col-span-2 xl:col-span-1"
              />
            </section>
          ) : null}

          {data.allocations.length === 0 ? (
            <EmptyState>
              <Receipt className="mx-auto mb-2 h-8 w-8 text-slate-300" />
              Belum ada pos alokasi. Bagi dana project ke pos biaya (transportasi, konsumsi, …) atau ke bagian orang, lalu
              catat pengeluaran ke pos tersebut untuk memantau sisa & status bayarnya.
              {canManage ? (
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  <SecondaryButton onClick={() => showPos({ item: null, kind: 'expense' })}>
                    <Plus className="h-4 w-4" /> Pos biaya
                  </SecondaryButton>
                  <SecondaryButton onClick={() => showPos({ item: null, kind: 'payout' })}>
                    <Plus className="h-4 w-4" /> Bagian orang
                  </SecondaryButton>
                </div>
              ) : null}
            </EmptyState>
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              <PosSection
                title="Pos biaya"
                kind="expense"
                items={expenses}
                currency={currency}
                canManage={canManage}
                canRecord={canRecord}
                onAdd={() => showPos({ item: null, kind: 'expense' })}
                onOpen={(item) => showPos({ item, kind: item.kind })}
                onRecord={record}
              />
              <PosSection
                title="Bagian orang"
                kind="payout"
                items={payouts}
                currency={currency}
                canManage={canManage}
                canRecord={canRecord}
                onAdd={() => showPos({ item: null, kind: 'payout' })}
                onOpen={(item) => showPos({ item, kind: item.kind })}
                onRecord={record}
              />
            </div>
          )}

          {data.unassignedCount > 0 ? (
            <section className="space-y-2">
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-relaxed text-amber-900">
                <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  <strong>{data.unassignedCount} pengeluaran</strong> ({formatMoney(data.unassignedExpenseMinor, currency)}) belum
                  dimasukkan ke pos. Buka transaksinya, pilih <strong>Ubah</strong>, lalu isi <strong>Pos alokasi</strong>.
                </span>
              </div>
              {unassigned.data && unassigned.data.items.length > 0 ? (
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                  <TransactionList items={unassigned.data.items} onSelect={onOpenTransaction} />
                </div>
              ) : null}
            </section>
          ) : null}
        </>
      )}

      {dialog ? (
        <AllocationDialog
          key={dialog.item?.id ?? `new-${dialog.kind}`}
          open={open}
          onClose={() => setOpen(false)}
          onExited={() => {
            setDialog(null);
            const action = afterClose.current;
            afterClose.current = null;
            action?.();
          }}
          workspace={workspace}
          url={`${base}/allocations`}
          allocation={dialog.item}
          kind={dialog.kind}
          dataVersion={dataVersion}
          onChanged={onChanged}
          onLeave={(action) => {
            afterClose.current = action;
            setOpen(false);
          }}
          onOpenTransaction={onOpenTransaction}
          onRecord={record}
        />
      ) : null}
    </div>
  );
}

function PosSection({
  title,
  kind,
  items,
  currency,
  canManage,
  canRecord,
  onAdd,
  onOpen,
  onRecord,
}: {
  title: string;
  kind: AllocationKind;
  items: ProjectAllocationItem[];
  currency: WorkspaceSummary['primaryCurrency'];
  canManage: boolean;
  canRecord: boolean;
  onAdd: () => void;
  onOpen: (item: ProjectAllocationItem) => void;
  onRecord: (item: ProjectAllocationItem) => void;
}) {
  const planned = items.reduce((acc, a) => acc + a.plannedMinor, 0);
  const used = items.reduce((acc, a) => acc + a.usedMinor, 0);
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
      <header className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          <p className="truncate text-xs text-slate-500 tabular-nums">
            {kind === 'payout' ? 'Dibayar' : 'Terpakai'} {formatMoney(used, currency)} dari {formatMoney(planned, currency)}
          </p>
        </div>
        {canManage ? (
          <button
            type="button"
            onClick={onAdd}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-teal-700 transition hover:bg-teal-50"
          >
            <Plus className="h-3.5 w-3.5" /> {kind === 'payout' ? 'Tambah orang' : 'Tambah pos'}
          </button>
        ) : null}
      </header>
      {items.length === 0 ? (
        <p className="px-4 py-6 text-center text-xs text-slate-400">
          {kind === 'payout' ? 'Belum ada pembagian ke orang.' : 'Belum ada pos biaya.'}
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.map((item) => (
            <li key={item.id}>
              <PosRow item={item} currency={currency} canRecord={canRecord} onOpen={onOpen} onRecord={onRecord} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Angka & status realisasi satu pos (dipakai baris daftar dan dialog detail). */
function posProgress(item: ProjectAllocationItem, currency: WorkspaceSummary['primaryCurrency']) {
  const payout = item.kind === 'payout';
  const pay = payoutStatus(item.usedMinor, item.plannedMinor);
  const tone = payout
    ? pay === 'overpaid'
      ? 'over'
      : pay === 'paid'
        ? 'goal'
        : 'ok'
    : expenseAllocationStatus(item.usedMinor, item.plannedMinor);
  const diff = item.plannedMinor - item.usedMinor;
  const diffLabel =
    diff < 0
      ? `${payout ? 'Lebih bayar' : 'Melebihi rencana'} ${formatMoney(-diff, currency)}`
      : payout
        ? diff === 0
          ? 'Sudah dibayar penuh'
          : `Kurang bayar ${formatMoney(diff, currency)}`
        : `Sisa ${formatMoney(diff, currency)}`;
  return {
    payout,
    pay,
    tone,
    percent: budgetPercent(item.usedMinor, item.plannedMinor),
    diff,
    diffLabel,
    /** Tombol Catat/Bayar disembunyikan bila bagian orang sudah lunas. */
    canAct: !(payout && (pay === 'paid' || pay === 'overpaid')),
  } as const;
}

function PosRow({
  item,
  currency,
  canRecord,
  onOpen,
  onRecord,
}: {
  item: ProjectAllocationItem;
  currency: WorkspaceSummary['primaryCurrency'];
  canRecord: boolean;
  onOpen: (item: ProjectAllocationItem) => void;
  onRecord: (item: ProjectAllocationItem) => void;
}) {
  const p = posProgress(item, currency);
  return (
    <div className="flex items-start gap-3 px-4 py-3 transition hover:bg-slate-50">
      <button type="button" onClick={() => onOpen(item)} className="min-w-0 flex-1 space-y-1.5 text-left">
        <span className="flex min-w-0 items-center gap-1.5">
          {p.payout ? <UserRound className="h-3.5 w-3.5 shrink-0 text-slate-400" /> : null}
          <span className="min-w-0 truncate text-sm font-medium text-slate-900">{item.name}</span>
          {p.payout ? (
            <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${PAYOUT_STATUS[p.pay].tone}`}>
              {PAYOUT_STATUS[p.pay].label}
            </span>
          ) : null}
        </span>
        <span className="block text-xs text-slate-600 tabular-nums">
          {formatMoney(item.usedMinor, currency)}
          <span className="text-slate-400"> / {formatMoney(item.plannedMinor, currency)}</span>
        </span>
        <ProgressBar percent={p.percent} tone={p.tone} label={`Realisasi ${item.name}`} />
        <span className={`block text-[11px] tabular-nums ${p.diff < 0 ? 'font-medium text-rose-700' : 'text-slate-500'}`}>
          {p.diffLabel}
          {item.transactionCount > 0 ? ` · ${item.transactionCount} transaksi` : ''}
        </span>
      </button>
      {canRecord && p.canAct ? (
        <button
          type="button"
          onClick={() => onRecord(item)}
          className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          {p.payout ? 'Bayar' : 'Catat'}
        </button>
      ) : null}
    </div>
  );
}

/**
 * Dialog pos alokasi. Pos yang sudah ada dibuka sebagai detail (ringkasan + daftar transaksinya);
 * form muncul setelah "Ubah data" — sama seperti dialog transaksi.
 */
function AllocationDialog({
  open,
  onClose,
  onExited,
  workspace,
  url,
  allocation,
  kind: initialKind,
  dataVersion,
  onChanged,
  onLeave,
  onOpenTransaction,
  onRecord,
}: {
  open: boolean;
  onClose: () => void;
  onExited: () => void;
  workspace: WorkspaceSummary;
  url: string;
  allocation: ProjectAllocationItem | null;
  kind: AllocationKind;
  dataVersion: number;
  onChanged: () => void;
  /** Tutup dialog lalu jalankan `action` setelah animasi tutup selesai (mis. buka dialog transaksi). */
  onLeave: (action: () => void) => void;
  onOpenTransaction: (item: TransactionItem) => void;
  onRecord: (item: ProjectAllocationItem) => void;
}) {
  const currency = workspace.primaryCurrency;
  const canManage = canManagePlanning(workspace.role);
  const canRecord = canRecordTransactions(workspace.role);
  const [mode, setMode] = useState<'view' | 'edit'>(allocation ? 'view' : 'edit');
  const [kind, setKind] = useState<AllocationKind>(allocation?.kind ?? initialKind);
  const [name, setName] = useState(allocation?.name ?? '');
  const [amount, setAmount] = useState(allocation ? formatAmountInput(allocation.plannedMinor, currency) : '');
  const [notes, setNotes] = useState(allocation?.notes ?? '');
  const { error, setError, busy, run } = useAction(onChanged, onClose);
  const history = useApi<TransactionPage>(
    allocation ? `/api/workspaces/${workspace.id}/transactions?allocationId=${allocation.id}&limit=50` : null,
    dataVersion
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return setError(kind === 'payout' ? 'Nama orang wajib diisi.' : 'Nama pos wajib diisi.');
    const plannedMinor = amount.trim() ? parseAmountInput(amount, currency) : 0;
    if (plannedMinor === null || plannedMinor < 0) return setError('Nominal harus angka.');
    const payload = { kind, name: name.trim(), plannedMinor, notes };
    void run(() =>
      apiFetch(allocation ? `${url}/${allocation.id}` : url, {
        method: allocation ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      })
    );
  }

  const payout = kind === 'payout';
  const viewing = mode === 'view' && allocation !== null;
  const title = viewing
    ? allocation.name
    : allocation
      ? payout
        ? 'Ubah Bagian Orang'
        : 'Ubah Pos Biaya'
      : payout
        ? 'Bagian Orang Baru'
        : 'Pos Biaya Baru';

  return (
    <Modal open={open} onClose={onClose} onExited={onExited} labelledBy="allocation-dialog-title" size={viewing ? 'lg' : 'md'}>
      <ModalHeader
        id="allocation-dialog-title"
        title={title}
        description={viewing ? (allocation.kind === 'payout' ? 'Bagian orang' : 'Pos biaya') : undefined}
        onClose={onClose}
      />
      <ModalBody>
        {viewing ? (
          <AllocationDetailView
            allocation={allocation}
            currency={currency}
            history={history}
            onSelect={(item) => onLeave(() => onOpenTransaction(item))}
          />
        ) : (
          <form id="allocation-form" noValidate onSubmit={submit} className="space-y-4">
            <div role="radiogroup" aria-label="Jenis pos" className="relative grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
              <SegmentThumb />
              {(['expense', 'payout'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={kind === option}
                  onClick={() => setKind(option)}
                  className={`relative rounded-lg px-2 py-2 text-sm font-semibold transition-colors duration-200 ${
                    kind === option ? 'text-slate-900' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {option === 'payout' ? 'Bagian orang' : 'Pos biaya'}
                </button>
              ))}
            </div>
            <FormField id="allocation-name" label={payout ? 'Nama orang' : 'Nama pos'} required>
              <input
                id="allocation-name"
                autoFocus={!allocation}
                autoComplete="off"
                placeholder={payout ? 'contoh: Budi (fotografer)' : 'contoh: Transportasi'}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={getInputClassName(false)}
              />
            </FormField>
            <FormField
              id="allocation-amount"
              label={payout ? 'Bagian / honor' : 'Rencana biaya'}
              hint={payout ? 'Status lunas dihitung dari pengeluaran yang dicatat ke bagian ini.' : 'Pos ditandai bila pengeluarannya melebihi rencana.'}
            >
              <AmountInput id="allocation-amount" currency={currency} value={amount} onChange={(e) => setAmount(e.target.value)} />
            </FormField>
            <FormField id="allocation-notes" label="Catatan (opsional)">
              <textarea
                id="allocation-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className={getInputClassName(false, 'resize-none')}
              />
            </FormField>
            {error ? <ErrorBox>{error}</ErrorBox> : null}
            {allocation ? (
              <DeleteRow
                label={payout ? 'Hapus bagian' : 'Hapus pos'}
                note="Transaksi yang sudah dicatat tetap ada, hanya pindah ke kelompok “belum masuk pos”."
                busy={busy}
                onConfirm={() => void run(() => apiFetch(`${url}/${allocation.id}`, { method: 'DELETE' }))}
              />
            ) : null}
          </form>
        )}
      </ModalBody>
      <ModalFooter>
        {viewing ? (
          <>
            {canManage ? (
              <SecondaryButton onClick={() => setMode('edit')}>
                <Pencil className="h-4 w-4" /> Ubah data
              </SecondaryButton>
            ) : (
              <SecondaryButton onClick={onClose}>Tutup</SecondaryButton>
            )}
            {canRecord && posProgress(allocation, currency).canAct ? (
              <PrimaryButton onClick={() => onLeave(() => onRecord(allocation))}>
                <Plus className="h-4 w-4" /> {allocation.kind === 'payout' ? 'Bayar' : 'Catat pengeluaran'}
              </PrimaryButton>
            ) : null}
          </>
        ) : (
          <>
            <SecondaryButton onClick={allocation ? () => setMode('view') : onClose}>Batal</SecondaryButton>
            <PrimaryButton type="submit" form="allocation-form" disabled={busy}>
              {busy ? 'Menyimpan...' : 'Simpan'}
            </PrimaryButton>
          </>
        )}
      </ModalFooter>
    </Modal>
  );
}

function AllocationDetailView({
  allocation,
  currency,
  history,
  onSelect,
}: {
  allocation: ProjectAllocationItem;
  currency: WorkspaceSummary['primaryCurrency'];
  history: { data: TransactionPage | null; loading: boolean; error: string | null };
  onSelect: (item: TransactionItem) => void;
}) {
  const p = posProgress(allocation, currency);
  const items = history.data?.items ?? [];
  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-2xl border border-slate-200 p-4">
        <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
          <div className="min-w-0">
            <p className="text-slate-500">{p.payout ? 'Bagian' : 'Rencana'}</p>
            <p className="truncate text-sm font-semibold text-slate-900">{formatMoney(allocation.plannedMinor, currency)}</p>
          </div>
          <div className="min-w-0">
            <p className="text-slate-500">{p.payout ? 'Dibayar' : 'Terpakai'}</p>
            <p className="truncate text-sm font-semibold text-slate-900">{formatMoney(allocation.usedMinor, currency)}</p>
          </div>
          <div className="min-w-0">
            <p className="text-slate-500">{p.diff < 0 ? (p.payout ? 'Lebih bayar' : 'Lebih') : p.payout ? 'Kurang' : 'Sisa'}</p>
            <p className={`truncate text-sm font-semibold ${p.diff < 0 ? 'text-rose-700' : 'text-slate-900'}`}>
              {formatMoney(Math.abs(p.diff), currency)}
            </p>
          </div>
        </div>
        <ProgressBar percent={p.percent} tone={p.tone} label={`Realisasi ${allocation.name}`} />
        <p className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
          {p.payout ? (
            <span className={`rounded-md px-1.5 py-0.5 font-semibold ${PAYOUT_STATUS[p.pay].tone}`}>{PAYOUT_STATUS[p.pay].label}</span>
          ) : null}
          <span className={p.diff < 0 ? 'font-medium text-rose-700' : ''}>
            {p.percent}% · {p.diffLabel}
          </span>
        </p>
        {allocation.notes ? <p className="border-t border-slate-100 pt-3 text-xs leading-relaxed text-slate-600">{allocation.notes}</p> : null}
      </section>

      <section className="space-y-2">
        <h3 className="px-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">
          Riwayat transaksi{allocation.transactionCount > 0 ? ` (${allocation.transactionCount})` : ''}
        </h3>
        {history.error ? <ErrorBox>{history.error}</ErrorBox> : null}
        {history.loading && !history.data ? (
          <LoadingSkeleton label="Memuat transaksi..." />
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-8 text-center">
            <Inbox className="mx-auto mb-2 h-8 w-8 text-slate-300" />
            <p className="text-sm font-medium text-slate-700">Belum ada transaksi</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              {p.payout
                ? 'Pembayaran ke orang ini akan muncul di sini setelah dicatat lewat tombol Bayar.'
                : 'Pengeluaran yang dicatat ke pos ini akan muncul di sini.'}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <TransactionList items={items} onSelect={onSelect} />
            </div>
            {history.data?.nextCursor ? (
              <p className="px-1 text-[11px] text-slate-500">Menampilkan {items.length} transaksi terbaru.</p>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}
