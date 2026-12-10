// Model satu sel teks: simpan otomatis (debounce), tidak menimpa edit pengguna, tidak membuang teks saat gagal.
//
// Aturan inti:
//  - `base` = nilai terakhir yang diketahui di server.
//  - Sel "dirty" hanya bila pengguna benar-benar mengubah teks (text !== base).
//  - Selama tidak dirty, nilai dari polling diadopsi (base & text ikut berubah), sehingga fokus/blur
//    tanpa mengetik tidak pernah menulis ke server (B2).
//  - Selama dirty, nilai dari polling diabaikan (edit pengguna tidak ditimpa).
//  - Simpan gagal: teks tetap, status 'error', dicoba lagi otomatis (B6).
export class CellModel {
  constructor({ value = '', save, debounceMs = 800, retryMs = 5000, onChange } = {}) {
    this.base = value;
    this.text = value;
    this.status = 'idle'; // idle | dirty | saving | error
    this.error = '';
    this._save = save;
    this._debounceMs = debounceMs;
    this._retryMs = retryMs;
    this._onChange = onChange;
    this._timer = null;
    this._inflight = null;
    this._listeners = new Set();
    this.snapshot = this._snap();
  }

  get dirty() { return this.text !== this.base; }

  _snap() { return { text: this.text, status: this.status, error: this.error }; }
  _emit() {
    this.snapshot = this._snap();
    this._onChange?.(this.snapshot);
    for (const l of this._listeners) l();
  }
  subscribe = (l) => { this._listeners.add(l); return () => this._listeners.delete(l); };
  getSnapshot = () => this.snapshot;

  _clear() { if (this._timer) { clearTimeout(this._timer); this._timer = null; } }

  /** Nilai terbaru dari server (polling / respons simpan). */
  setRemote(value) {
    if (this.dirty) return; // jangan timpa yang sedang diedit
    if (value === this.base && value === this.text) return;
    this.base = value; this.text = value; this.status = 'idle'; this.error = '';
    this._emit();
  }

  /** Pengguna mengetik. */
  input(text) {
    this.text = text;
    this._clear();
    if (!this.dirty) { this.status = 'idle'; this.error = ''; this._emit(); return; }
    if (this.status !== 'saving') this.status = 'dirty';
    this._emit();
    if (!this._inflight) this._timer = setTimeout(() => this.flush(), this._debounceMs);
  }

  /** Simpan sekarang bila ada perubahan (blur, unmount, tombol coba lagi). */
  flush() {
    this._clear();
    if (!this.dirty) return Promise.resolve();
    if (this._inflight) return this._inflight;
    const sending = this.text;
    this.status = 'saving'; this.error = ''; this._emit();
    this._inflight = (async () => {
      try {
        await this._save(sending);
        this.base = sending;
      } catch (e) {
        this.status = 'error'; this.error = e?.message || 'Gagal menyimpan';
        this._inflight = null;
        this._emit();
        if (this.dirty) this._timer = setTimeout(() => this.flush(), this._retryMs);
        return;
      }
      this._inflight = null;
      if (this.dirty) { // pengguna mengetik lagi saat menyimpan
        this.status = 'dirty'; this._emit();
        this._timer = setTimeout(() => this.flush(), this._debounceMs);
      } else { this.status = 'idle'; this._emit(); }
    })();
    return this._inflight;
  }

  /** Esc: buang perubahan lokal. */
  revert() {
    this._clear();
    this.text = this.base; this.status = 'idle'; this.error = '';
    this._emit();
  }

  /** Komponen dilepas: simpan sisa perubahan, jangan hilang diam-diam. */
  dispose() {
    this._clear();
    if (this.dirty) return this.flush();
    return Promise.resolve();
  }
}
