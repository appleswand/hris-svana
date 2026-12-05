#!/bin/bash
# Pasang backend HRIS SVANA ke Cloudflare dari Mac, dengan satu perintah:
#   bash scripts/pasang.sh
# Aman dijalankan ulang: langkah yang sudah selesai akan dilewati.
# Kunci rahasia dibuat otomatis dan disimpan di aplikasi Keychain Access (Akses Rantai Kunci) Mac Anda.
set -euo pipefail
cd "$(dirname "$0")/.."

say() { printf '\n\033[1;34m== %s\033[0m\n' "$1"; }
stop() { printf '\n\033[1;31mBerhenti: %s\033[0m\n' "$1"; exit 1; }
keychain_get() { security find-generic-password -a hris-svana -s "hris-svana $1" -w 2>/dev/null || true; }
keychain_set() { security add-generic-password -U -a hris-svana -s "hris-svana $1" -w "$2" >/dev/null; }
set_toml() { node -e 'const fs=require("fs");const [k,v]=process.argv.slice(1);const s=fs.readFileSync("wrangler.toml","utf8");fs.writeFileSync("wrangler.toml",s.replace(new RegExp("^"+k+" = \".*\"$","m"),k+" = \""+v+"\""))' "$1" "$2"; }

command -v security >/dev/null || stop "Skrip ini khusus macOS."

say "1/8 Memeriksa Node.js"
command -v node >/dev/null || stop "Node.js belum terpasang. Unduh versi LTS di https://nodejs.org, pasang, lalu jalankan skrip ini lagi."
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)' \
  || stop "Node.js $(node -v) terlalu lama. Pasang versi LTS terbaru dari https://nodejs.org, lalu jalankan lagi."
npm install --no-fund --no-audit
W="$PWD/node_modules/.bin/wrangler"

say "2/8 Masuk ke akun Cloudflare (browser akan terbuka, klik Allow)"
"$W" whoami 2>/dev/null | grep -q "You are logged in" || "$W" login

say "3/8 Database"
db_id() { "$W" d1 list --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const x=JSON.parse(s.slice(s.indexOf("["))).find(d=>d.name==="hris-svana");process.stdout.write(x?x.uuid:"")}catch{}})'; }
DB_ID=$(db_id)
if [ -z "$DB_ID" ]; then
  (cd "${TMPDIR:-/tmp}" && "$W" d1 create hris-svana) # di luar folder ini agar wrangler.toml tidak diubah otomatis
  DB_ID=$(db_id)
fi
[ -n "$DB_ID" ] || stop "Database gagal dibuat. Periksa pesan di atas."
set_toml database_id "$DB_ID"
echo "Database siap: $DB_ID"

say "4/8 Tempat penyimpanan foto dan lampiran (R2)"
if ! "$W" r2 bucket list 2>/dev/null | grep -q "hris-svana-files"; then
  (cd "${TMPDIR:-/tmp}" && "$W" r2 bucket create hris-svana-files) || stop "R2 belum aktif di akun Anda. Buka https://dash.cloudflare.com, pilih R2 Object Storage, aktifkan (ada kuota gratis), lalu jalankan skrip ini lagi."
fi

say "5/8 Alamat tampilan HRIS"
read -r -p "Alamat tampilan (contoh https://hris-svana.pages.dev). Kosongkan bila belum ada: " ORIGIN
if [ -n "$ORIGIN" ]; then
  case "$ORIGIN" in https://*) set_toml ALLOWED_ORIGINS "${ORIGIN%/},http://localhost:5173" ;; *) stop "Alamat harus diawali https://" ;; esac
fi

say "6/8 Membuat tabel database"
"$W" d1 migrations apply hris-svana --remote

say "7/8 Memasang mesin dan kunci rahasia"
# Tugas harian kini jalan pada permintaan pertama tiap hari, tanpa cron (paket gratis dibatasi 5 cron per akun).
# Hapus jadwal cron yang dulu ditambahkan versi lama skrip ini.
perl -0pi -e 's/\n\[triggers\]\ncrons = \["15 17 \* \* \*"\]\n//' wrangler.toml
# Workers AI (opsional; tetap mati sampai Pemilik menyalakan "Gunakan AI" di Pengaturan).
grep -q '^\[ai\]' wrangler.toml || printf '\n[ai]\nbinding = "AI"\n' >> wrangler.toml
"$W" deploy | tee .deploy.log
URL=$(grep -Eo 'https://hris-svana-api\.[A-Za-z0-9.-]+\.workers\.dev' .deploy.log | head -1 || true)
rm -f .deploy.log
if [ -z "$URL" ]; then read -r -p "Tempel alamat workers.dev yang muncul di atas: " URL; fi
EXISTING=$("$W" secret list 2>/dev/null || true)
for NAME in DATA_KEY SIGNING_KEY SETUP_TOKEN VAPID_JWK; do
  if printf '%s' "$EXISTING" | grep -q "\"$NAME\""; then echo "$NAME sudah terpasang, dilewati."; continue; fi
  VALUE=$(keychain_get "$NAME")
  if [ -z "$VALUE" ]; then
    case "$NAME" in
      SETUP_TOKEN) VALUE=$(openssl rand -hex 16) ;;
      # Kunci notifikasi push ke HP (Web Push/VAPID), format JWK ECDSA P-256.
      VAPID_JWK) VALUE=$(node -e 'crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign"]).then(k=>crypto.subtle.exportKey("jwk",k.privateKey)).then(j=>process.stdout.write(JSON.stringify(j)))') ;;
      *) VALUE=$(openssl rand -base64 32) ;;
    esac
    keychain_set "$NAME" "$VALUE"
  fi
  printf '%s' "$VALUE" | "$W" secret put "$NAME"
done

# WhatsApp (opsional): token perangkat Fonnte. Bisa diisi kapan saja dengan menjalankan skrip ini lagi.
if ! printf '%s' "$EXISTING" | grep -q '"WA_TOKEN"'; then
  read -r -s -p "Token Fonnte untuk WhatsApp (kosongkan bila belum punya): " WA; echo
  [ -n "$WA" ] && printf '%s' "$WA" | "$W" secret put WA_TOKEN
  unset WA
fi

say "8/8 Menyiapkan perusahaan dan akun Pemilik"
OWNER=$(keychain_get OWNER_TOKEN)
if [ -z "$OWNER" ]; then
  read -r -p "Nama perusahaan/yayasan: " COMPANY
  echo "Jenis organisasi: 1) Umum  2) PT/CV  3) Koperasi  4) Yayasan/lembaga  5) Sekolah/pesantren  6) Klinik  7) Kontraktor/proyek"
  read -r -p "Pilih nomor (1-7): " ORG_NO
  case "$ORG_NO" in 2) ORG=pt_cv ;; 3) ORG=koperasi ;; 4) ORG=yayasan ;; 5) ORG=sekolah ;; 6) ORG=klinik ;; 7) ORG=kontraktor ;; *) ORG=umum ;; esac
  read -r -p "Nama Anda (Pemilik): " OWNER_NAME
  read -r -p "Email atau nomor WhatsApp untuk masuk: " OWNER_LOGIN
  while :; do
    read -r -s -p "Buat kata sandi (minimal 8 karakter, tidak terlihat saat diketik): " OWNER_PASS; echo
    read -r -s -p "Ulangi kata sandi: " OWNER_PASS2; echo
    [ "${#OWNER_PASS}" -ge 8 ] && [ "$OWNER_PASS" = "$OWNER_PASS2" ] && break
    echo "Kata sandi kurang dari 8 karakter atau tidak sama. Coba lagi."
  done
  # Kata sandi lewat variabel lingkungan, bukan argumen, agar tidak terlihat di daftar proses.
  BODY=$(OWNER_PASS="$OWNER_PASS" node -e 'console.log(JSON.stringify({company_name:process.argv[1],owner_name:process.argv[2],owner_login:process.argv[3],org_type:process.argv[4],owner_password:process.env.OWNER_PASS}))' "$COMPANY" "$OWNER_NAME" "$OWNER_LOGIN" "$ORG")
  unset OWNER_PASS OWNER_PASS2
  sleep 5 # beri waktu kunci rahasia aktif
  RESP=$(printf '%s' "$BODY" | curl -sS -X POST "$URL/api/v1/setup" -H "Authorization: Bearer $(keychain_get SETUP_TOKEN)" -H "Content-Type: application/json" --data @-)
  unset BODY
  OWNER=$(printf '%s' "$RESP" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(JSON.parse(s).token||"")}catch{}})')
  case "$RESP" in *sudah_disiapkan*) stop "Sistem sudah pernah disiapkan sebelumnya. Pakai token Pemilik yang dulu Anda simpan." ;; esac
  [ -n "$OWNER" ] || stop "Penyiapan gagal. Jawaban server: $RESP"
  keychain_set OWNER_TOKEN "$OWNER"
fi

curl -sS "$URL/api/v1/health" | grep -q '"ok":true' || stop "Mesin terpasang tetapi belum menjawab. Tunggu 1 menit, lalu jalankan skrip ini lagi."

printf '\n\033[1;32mSelesai. Mesin HRIS sudah berjalan.\033[0m\n'
printf 'Alamat mesin (API)  : %s\n' "$URL"
[ -n "${OWNER_LOGIN:-}" ] && printf 'Masuk sebagai Pemilik: %s + kata sandi yang tadi Anda buat\n' "$OWNER_LOGIN"
printf 'Token cadangan Pemilik: %s\n' "$OWNER"
printf '\nToken dan kunci rahasia tersimpan di aplikasi Keychain Access; cari "hris-svana".\n'
printf 'Jangan kirim token ini ke siapa pun. Siapa pun yang memegangnya bisa masuk sebagai Pemilik.\n'
