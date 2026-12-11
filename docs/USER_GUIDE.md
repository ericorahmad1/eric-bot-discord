# Panduan Pengguna Eric Bot

Panduan untuk member dan admin BaseCamp Erico. Halaman ini diperbarui setiap
kali ada fitur baru.

## Cara memakai perintah

Setiap perintah bisa dipakai dengan dua cara, hasilnya sama:

- **Slash**: ketik `/` lalu pilih perintah, misalnya `/help`.
- **Prefix**: ketik di chat, misalnya `!help`.

Untuk perintah prefix yang butuh beberapa isian, pisahkan dengan spasi.
Isian terakhir boleh berupa kalimat panjang. Gunakan tanda kutip untuk teks
dengan spasi di tengah: `!contoh "dua kata" lainnya`.

Bisa juga dengan **mention bot**: `@Eric Bot help` sama dengan `!help`. Mention
saja tanpa perintah akan dibalas sapaan.

Kalau ada yang salah, bot membalas dengan penjelasan dan contoh penulisan.
Balasan dari perintah prefix yang hanya untuk kamu akan hilang sendiri
setelah 15 detik.

## Menyapa bot

Mention bot tanpa perintah, misalnya `@Eric Bot` atau `@Eric Bot apa kabar`,
dan bot membalas sapaan sesuai waktu (pagi, siang, sore, atau malam WIB).
Bot menyebut dirinya **Hamba**. Owner bot dipanggil **Tuan**; member lain
dipanggil dengan nama tampilannya.

## Perintah untuk semua member

| Perintah | Fungsi |
|---|---|
| `/help` atau `!help` | Daftar perintah yang bisa kamu pakai |
| `/menu` | Ringkasan fitur, pilih salah satu untuk melihat perintahnya |
| `/status` | Status bot dan fitur di server ini |
| `/ping` | Cek bot aktif dan latensinya |

## Untuk admin (owner dan role admin)

`/setup` hanya bisa dipakai sebagai slash command.

| Perintah | Fungsi |
|---|---|
| `/setup lihat` | Lihat pengaturan saat ini |
| `/setup role admin:@Role mod:@Role dj:@Role` | Tentukan role admin, moderator, dan DJ (isi yang perlu saja) |
| `/setup modul nama:<fitur> aktif:<ya/tidak>` | Nyalakan atau matikan fitur (pilih dari daftar). Daftar perintah langsung diperbarui. |
| `/setup prefix karakter:<prefix>` | Ganti prefix (default `!`) |

Pertama kali bot masuk, hanya owner yang bisa memakai `/setup`. Atur role
admin dulu supaya admin lain juga bisa.

## Moderasi (owner, role admin, dan role mod)

| Perintah | Fungsi |
|---|---|
| `/warn user alasan` | Beri peringatan. User mendapat DM, peringatan tercatat. |
| `/warnings lihat user` | Lihat peringatan aktif seorang member |
| `/warnings hapus nomor` | Cabut peringatan (nomornya ada di `/warnings lihat`) |
| `/timeout user durasi alasan` | Bisukan sementara. Durasi: `10m` (menit), `2j` (jam), `1d` (hari), `1h30m`; maks. 28 hari. Tulis `lepas` untuk mencabut. |
| `/kick user alasan` | Keluarkan dari server (masih bisa masuk lagi lewat undangan) |
| `/ban user hapus_pesan alasan` | Ban, juga untuk user yang sudah keluar (pakai ID). `hapus_pesan` = hapus pesannya dari 0-7 hari terakhir. |
| `/purge jumlah user` | Hapus sampai 100 pesan terakhir di channel (umur < 14 hari), bisa hanya dari satu user |

Contoh prefix: `!warn @Budi spam link`, `!timeout @Budi 10m flood`, `!ban @Budi 1 raid`.

Bot menolak kalau target adalah kamu sendiri, bot, pemilik server, owner bot,
atau member dengan role setara/lebih tinggi. Supaya bisa timeout, kick, dan ban,
**role bot harus di atas role member** (Server Settings → Roles).

## Manajemen server

| Perintah | Siapa | Fungsi |
|---|---|---|
| `/role add user role alasan` | admin | Beri role ke member |
| `/role remove user role alasan` | admin | Cabut role dari member |
| `/channel lock channel alasan` | admin, mod | Kunci channel: member tidak bisa menulis (voice: tidak bisa masuk). Kosongkan `channel` untuk channel tempat kamu mengetik. |
| `/channel unlock channel` | admin, mod | Buka lagi channel yang dikunci; izinnya kembali persis seperti sebelumnya |
| `/slowmode durasi channel` | admin, mod | Jeda kirim pesan per member: `10` (detik), `30s`, `5m`, `1j`, maks. 6 jam. Tulis `off` untuk mematikan. |
| `/announce channel pesan judul ping` | admin | Kirim pengumuman berbentuk kotak (embed). Tulis `\n` untuk baris baru. Hanya lewat `/`. |

Contoh prefix: `!role add @Budi @Gamer`, `!channel lock #umum ada keributan`,
`!slowmode 10s #umum`.

Batasan:
- Role yang punya izin pengelola (admin, moderasi, kelola server/role/channel)
  hanya bisa diberikan pemilik server atau owner bot.
- Role yang diberikan harus **di bawah role bot** (Server Settings → Roles).
- `/channel unlock` hanya membuka channel yang dikunci lewat bot, supaya
  channel yang memang read-only (misalnya pengumuman) tidak ikut terbuka.
- `/announce` bisa ping `@everyone` dan role apa pun, karena bot meminta izin
  **Mention Everyone** saat diundang. Kalau izin itu dicabut dari role bot,
  bot hanya bisa ping role yang mengaktifkan "Allow anyone to @mention this
  role", dan akan memberi tahu bila izinnya kurang.

## Audit log (admin)

Bot mencatat aktivitas server dan mengirimnya ke channel audit:
- pesan yang dihapus atau diedit (beserta isinya)
- member masuk dan keluar
- keluar-masuk voice
- perubahan role, nickname, dan channel
- ban
- semua tindakan moderasi dan manajemen server (role, kunci channel, slowmode, pengumuman)
- percobaan memakai perintah tanpa izin

Catatan disimpan **180 hari**.

| Perintah | Fungsi |
|---|---|
| `/audit channel channel:#audit-log` | Pilih channel audit (sebaiknya hanya bisa dilihat admin). Kosongkan untuk berhenti mengirim. |
| `/audit lihat` | Lihat pengaturan audit |
| `/audit isi aktif:<ya/tidak>` | Simpan atau tidak isi pesan yang dihapus/diedit |
| `/audit cari user` | Riwayat aktivitas seorang member (bisa dipakai mod) |

Isi pesan hanya bisa dicatat kalau bot sempat melihat pesan itu sejak terakhir
menyala. Untuk pesan yang lebih lama, tertulis "isi tidak tersedia".

## Welcome (admin)

Bot menyambut member baru dan mengucapkan perpisahan saat member keluar. Pesan
dikirim sebagai kotak (embed) dengan foto profil member, dan hanya member baru
yang di-ping.

| Perintah | Fungsi |
|---|---|
| `/welcome channel channel:#lobby` | Pilih channel untuk sambutan & perpisahan. Kosongkan untuk berhenti mengirim. |
| `/welcome pesan jenis teks` | Ubah teks `sambutan`, `perpisahan`, atau `dm`. Kosongkan `teks` untuk kembali ke teks bawaan. |
| `/welcome perpisahan aktif:<ya/tidak>` | Pesan perpisahan (bawaan: aktif) |
| `/welcome dm aktif:<ya/tidak>` | DM ke member baru (bawaan: mati) |
| `/welcome autorole role` | Role otomatis untuk member baru. Kosongkan untuk mematikan (bawaan: mati). |
| `/welcome tes jenis` | Lihat contoh pesan dengan dirimu sebagai member (hanya kamu yang melihat) |
| `/welcome lihat` | Lihat pengaturan welcome |

Variabel yang bisa dipakai di teks:

| Variabel | Diganti dengan |
|---|---|
| `{user}` | Mention member (`@Budi`) |
| `{nama}` | Nama member |
| `{server}` | Nama server |
| `{jumlah}` | Jumlah member saat ini |
| `\n` | Baris baru |

Teks bawaan:
- Sambutan: *Selamat datang {user} di **{server}**! Kamu member ke-{jumlah}.*
- Perpisahan: ***{nama}** telah meninggalkan **{server}**. Sampai jumpa lagi!*
- DM: *Halo {nama}, selamat datang di **{server}**! Jangan lupa baca peraturan server, ya.*

Catatan:
- Akun bot yang masuk/keluar tidak disambut dan tidak diberi role.
- Auto-role harus **di bawah role bot**, dan tidak boleh role yang punya izin
  pengelola (admin/moderasi).
- Kalau server memakai verifikasi aturan (*Membership Screening*), role
  diberikan setelah member menyetujui aturan.
- Member yang menutup DM-nya tidak akan menerima DM sambutan.
- Member yang di-**ban** tidak mendapat pesan perpisahan. Member yang keluar
  sendiri atau di-kick tetap mendapatkannya (dikirim sekitar 3 detik setelah
  member keluar).

## Panel role (admin)

Panel berisi tombol yang bisa diklik member untuk **mengambil role sendiri**.
Klik sekali untuk mengambil, klik lagi untuk melepas. Balasan bot hanya
terlihat oleh member yang mengklik.

Ada dua mode panel:
- **Bebas**: member boleh mengambil banyak role dari panel itu.
- **Pilih satu**: cocok untuk role warna. Memilih role baru otomatis melepas
  role lain dari panel yang sama.

| Perintah | Fungsi |
|---|---|
| `/rolepanel buat channel judul keterangan mode` | Buat panel baru di sebuah channel. Tulis `\n` di keterangan untuk baris baru. |
| `/rolepanel tambah panel role label emoji` | Tambah tombol role. `label` bawaan = nama role. `emoji` boleh emoji biasa (🎮) atau emoji server. |
| `/rolepanel hapus-role panel role` | Hapus tombol role dari panel |
| `/rolepanel hapus panel` | Hapus panel beserta pesannya |
| `/rolepanel lihat` | Daftar panel (nomor, link, mode, role) |

`panel` adalah nomor panel di server ini (#1, #2, …), terlihat di `/rolepanel lihat`.

Contoh:
1. `/rolepanel buat channel:#ambil-role judul:Game keterangan:Pilih game yang kamu mainkan`
2. `/rolepanel tambah panel:1 role:@Valorant emoji:🔫`
3. `/rolepanel tambah panel:1 role:@Minecraft emoji:⛏️`

Catatan:
- Satu panel maksimal 25 tombol.
- Role harus **di bawah role bot**, dan tidak boleh role yang punya izin
  pengelola (admin/moderasi).
- Menghapus tombol atau panel tidak mencabut role dari member yang sudah
  memilikinya.
- Kalau pesan panel terhapus, bot mengirim ulang pesan itu saat panel diubah
  berikutnya. Kalau role dihapus dari server, tombolnya ikut hilang.

## Musik & voice 24 jam (owner, admin, mod)

Bot bisa diam di voice channel **24 jam**, juga saat channel kosong. Setelah
bot restart (misalnya PC menyala ulang atau bot di-update), bot otomatis masuk
lagi ke channel itu.

| Perintah | Fungsi |
|---|---|
| `/join` | Bot masuk ke voice channel tempat kamu berada dan tetap di sana |
| `/join channel:🔊Lounge` | Bot masuk ke channel yang dipilih |
| `/leave` | Bot keluar dan mode 24 jam mati |

Catatan:
- Kalau bot **dipindah** ke channel lain lewat Discord, channel baru itu yang
  menjadi tempat 24 jamnya.
- Kalau bot **di-disconnect** lewat Discord, itu sama dengan `/leave`.
- Kalau channel-nya dihapus, mode 24 jam mati.
- Pemutar musik (`/play` dan lainnya) menyusul di tahap berikutnya.

## Arti ikon di `/status`

| Ikon | Arti |
|---|---|
| ✅ | Fitur aktif |
| ⏸️ | Fitur dimatikan lewat `/setup modul` |
| ⚠️ | Fitur belum tersedia karena konfigurasinya belum lengkap (admin bisa melihat detailnya) |

## Kalau bot sedang maintenance

Saat bot diperbarui atau sedang diperbaiki, perintah slash dijawab dengan pesan
maintenance, bukan "The application did not respond". Tunggu sebentar lalu
coba lagi. Kalau bot benar-benar mati (komputer server mati), Discord tetap
menampilkan pesan bawaannya.

## Kalau bot error

Bot menampilkan **kode error** (misalnya `a1b2c3d4`). Kirim kode itu ke admin
supaya penyebabnya mudah dicari.
