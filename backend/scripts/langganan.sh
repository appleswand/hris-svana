#!/bin/bash
# Mode langganan (SaaS): satu server HRIS dipakai banyak organisasi pelanggan.
# Jalankan setelah scripts/pasang.sh berhasil. Perintah:
#   bash scripts/langganan.sh nyalakan        buka pendaftaran mandiri + buat token platform
#   bash scripts/langganan.sh matikan         tutup pendaftaran (pelanggan lama tetap jalan)
#   bash scripts/langganan.sh daftar          lihat semua pelanggan dan paketnya
#   bash scripts/langganan.sh atur ID PAKET SAMPAI MAKS
#        contoh: bash scripts/langganan.sh atur 1f2e... aktif 2027-12-31 50
#        PAKET: uji_coba | aktif | berhenti | mandiri. SAMPAI: YYYY-MM-DD atau null. MAKS: angka atau null.
# Token platform disimpan di Keychain Mac; jangan dibagikan dan jangan ditaruh di GitHub.
set -euo pipefail
cd "$(dirname "$0")/.."
W="$PWD/node_modules/.bin/wrangler"
stop() { printf '\n\033[1;31mBerhenti: %s\033[0m\n' "$1"; exit 1; }
keychain_get() { security find-generic-password -a hris-svana -s "hris-svana $1" -w 2>/dev/null || true; }
keychain_set() { security add-generic-password -U -a hris-svana -s "hris-svana $1" -w "$2" >/dev/null; }
api() {
  local url token
  url=$(keychain_get API_URL)
  if [ -z "$url" ]; then read -r -p "Alamat backend (https://hris-svana-api....workers.dev): " url; keychain_set API_URL "${url%/}"; url="${url%/}"; fi
  token=$(keychain_get PLATFORM_TOKEN)
  [ -n "$token" ] || stop "Token platform belum ada. Jalankan: bash scripts/langganan.sh nyalakan"
  curl -sS -X "$1" "$url/api/v1$2" -H "Authorization: Bearer $token" -H 'Content-Type: application/json' ${3:+--data "$3"}
  echo
}

case "${1:-}" in
  nyalakan)
    TOKEN=$(keychain_get PLATFORM_TOKEN)
    if [ -z "$TOKEN" ]; then TOKEN=$(node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("base64url"))'); keychain_set PLATFORM_TOKEN "$TOKEN"; fi
    printf '%s' "$TOKEN" | "$W" secret put PLATFORM_TOKEN
    printf '1' | "$W" secret put SIGNUP_ENABLED
    echo "Pendaftaran dibuka. Masa uji coba bawaan 14 hari, maksimal 25 karyawan."
    echo "Di tampilan (frontend), isi VITE_SIGNUP_ENABLED=true agar tombol Daftar muncul di halaman masuk." ;;
  matikan)
    printf '0' | "$W" secret put SIGNUP_ENABLED
    echo "Pendaftaran ditutup. Pelanggan yang sudah ada tetap bisa masuk." ;;
  daftar) api GET /platform/companies ;;
  atur)
    [ $# -eq 5 ] || stop "Contoh: bash scripts/langganan.sh atur ID aktif 2027-12-31 50"
    UNTIL=$([ "$4" = null ] && echo null || echo "\"$4\"")
    api PATCH "/platform/companies/$2" "{\"plan\":\"$3\",\"plan_until\":$UNTIL,\"max_employees\":$5}" ;;
  *) sed -n 2,10p "$0" ;;
esac
