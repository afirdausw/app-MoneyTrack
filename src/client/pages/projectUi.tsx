import { useState } from 'react';
import { ApiRequestError } from '@client/lib/api';

/** Kartu angka ringkas di halaman Project & detail project. */
export function Stat({
  label,
  value,
  tone = 'text-slate-900',
  hint,
  className = '',
}: {
  label: string;
  value: string;
  tone?: string;
  hint?: string;
  className?: string;
}) {
  return (
    <div className={`min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs ${className}`}>
      <p className="truncate text-xs font-medium text-slate-500">{label}</p>
      <p className={`mt-1 truncate text-lg font-bold tracking-tight tabular-nums sm:text-xl ${tone}`}>{value}</p>
      {hint ? <p className="mt-0.5 truncate text-[11px] text-slate-500">{hint}</p> : null}
    </div>
  );
}

/** Jalankan aksi API dari dialog: tampilkan error, lalu muat ulang data & tutup dialog bila berhasil. */
export function useAction(onChanged: () => void, onClose: () => void) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onChanged();
      onClose();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Terjadi kesalahan.');
      setBusy(false);
    }
  }
  return { error, setError, busy, run };
}

/** Tombol hapus dua langkah (klik → konfirmasi) di bagian bawah dialog. */
export function DeleteRow({ label, note, onConfirm, busy }: { label: string; note: string; onConfirm: () => void; busy: boolean }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="space-y-2 border-t border-slate-100 pt-4">
      <p className="text-xs leading-relaxed text-slate-500">{note}</p>
      {confirm ? (
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700"
        >
          Ya, {label.toLowerCase()}
        </button>
      ) : (
        <button type="button" onClick={() => setConfirm(true)} className="rounded-lg px-2 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50">
          {label}
        </button>
      )}
    </div>
  );
}
