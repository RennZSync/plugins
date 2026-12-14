# Commit harian otomatis

Tiap hari sekali, satu commit tanggal masuk ke repo:

- `Base-baileys`
- `plugins`
- `uploaders`

**`baileys` tidak ikut** — sesuai permintaan, walau ada di daftar pun akan dilewati.

Isi commit: satu baris baru di `HARIAN.md` di root repo.

## Cara 1 — GitHub Actions (disarankan, 24/7)

Jalan di server GitHub, tidak butuh PC nyala. Butuh token dengan scope `workflow`.

1. Buat Classic token baru: scope **`repo`** + **`workflow`** (Settings → Developer settings → Personal access tokens → Tokens classic).
2. Di repo GitHub yang jadi tempat workflow, buka **Settings → Secrets and variables → Actions → New repository secret**
   - Name: `GH_PAT`
   - Value: token tadi
3. Salin file `.github/workflows/commit-harian.yml` (ada di folder ini) ke repo tsb di `.github/workflows/commit-harian.yml`
4. Buka tab **Actions**, pilih *Commit harian*, klik **Run workflow** untuk tes

Jadwal: tiap hari 01:00 WIB (`0 18 * * *` UTC).

## Cara 2 — cron di PC / VPS

```cron
0 1 * * * GITHUB_TOKEN=ghp_xxx /usr/bin/node /path/harian/push-harian.mjs >> /path/harian.log 2>&1
```

## Tes manual

```bash
GITHUB_TOKEN=ghp_xxx DRY=1 node harian/push-harian.mjs     # lihat rencana, tidak push
GITHUB_TOKEN=ghp_xxx node harian/push-harian.mjs           # push betulan
GITHUB_TOKEN=ghp_xxx REPOS=plugins node harian/push-harian.mjs
```

Variabel opsional: `GH_OWNER` (default `RennZSync`), `GH_NAME`, `GH_EMAIL`.

## Token aman?

Skrip hanya butuh scope `repo` (atau `workflow` untuk Actions). Simpan hanya di:
- GitHub Secrets (untuk Actions), atau
- file cron dengan izin `chmod 600`.

Jangan taruh di file repo.
