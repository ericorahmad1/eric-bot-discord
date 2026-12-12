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

Mention bot tanpa teks, cukup `@Eric Bot`, dan bot membalas sapaan sesuai
waktu (pagi, siang, sore, atau malam WIB). Kalau kamu menulis pertanyaan
setelah mention, misalnya `@Eric Bot apa kabar?`, AI yang menjawab (lihat
bagian **AI**).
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

## Musik

Bot bisa memutar lagu dari **YouTube**, **YouTube Music**, dan **SoundCloud**.
Masuk ke voice channel dulu, lalu:

| Perintah | Fungsi |
|---|---|
| `/play judul lagu` | Cari di YouTube (kalau tidak ada, di SoundCloud) lalu putar |
| `/play sc judul lagu` | Cari hanya di SoundCloud |
| `/play yt judul lagu` | Cari hanya di YouTube |
| `/play ytm judul lagu` | Cari hanya di YouTube Music |
| `/play https://...` | Putar link YouTube / YouTube Music / SoundCloud (termasuk playlist) |
| `/skip` | Lewati lagu yang sedang diputar |
| `/stop` | Hentikan musik dan kosongkan antrean |
| `/pause` · `/resume` | Jeda · lanjutkan |
| `/queue` | Lihat antrean (`/queue halaman:2` untuk halaman berikutnya) |
| `/nowplaying` | Lagu yang sedang diputar, lengkap dengan posisinya |
| `/volume 60` | Ubah volume (1–150%, bawaan 80%). `/volume` saja untuk melihatnya |
| `/loop` | Ulang: `mati`, `lagu` (lagu ini terus), atau `antrean` (seluruh antrean) |
| `/shuffle` | Acak urutan antrean |
| `/remove 3` | Hapus lagu nomor 3 dari antrean |

Dengan prefix juga bisa: `!play sc lofi`, `!p judul`, `!skip`, `!q`, `!np`.
Di `/play` ada juga pilihan **sumber** dari menu, sebagai ganti awalan.

Setiap lagu yang mulai diputar muncul dengan tombol **⏸️ Jeda**, **⏭️ Lewati**,
**⏹️ Stop**, dan **🔁 Ulang**.

Aturan:
- Yang bisa mengatur musik (lewati, stop, jeda, volume, dan seterusnya) adalah
  **siapa saja yang ada di voice channel yang sama dengan bot**. `/queue` dan
  `/nowplaying` bisa dipakai semua orang.
- Antrean maksimal **100 lagu**, dan setiap orang maksimal **20 lagu** di antrean.
- Lagu lebih dari **3 jam** dan **siaran live** tidak bisa diputar.
- Link playlist menambahkan maksimal **50 lagu pertama**.
- Lagu pertama butuh sekitar **10 detik** sebelum terdengar. Lagu berikutnya
  lebih cepat karena sudah disiapkan selagi lagu sebelumnya diputar.
- Setelah antrean habis, bot menunggu **2 menit**. Kalau tidak ada lagu baru,
  bot kembali ke channel 24 jam (lihat di bawah) atau keluar dari voice.
- Kalau semua orang keluar dari voice channel, musik berhenti setelah **2 menit**.
- Kalau ada lagu yang tidak bisa diputar (dihapus, privat), bot memberi tahu
  dan lanjut ke lagu berikutnya.
- Kalau bot **restart** (misalnya di-update atau PC menyala ulang) saat musik
  diputar, bot masuk lagi ke voice channel yang sama dan **melanjutkan lagu
  dari posisi terakhir**, lalu antreannya. Ini hanya terjadi kalau masih ada
  orang di voice channel itu.

## AI

Bot bisa menjawab pertanyaan dan meringkas obrolan dengan AI (Google Gemini).

| Cara | Fungsi |
|---|---|
| `/ask pertanyaan` atau `!tanya pertanyaan` | Tanya apa saja |
| `@Eric Bot pertanyaan` | Sama dengan `/ask` |
| Balas (reply) jawaban bot | Pertanyaan lanjutan |
| `/summary` atau `!ringkas` | Ringkas 50 pesan terakhir di channel ini (`/summary jumlah:100` untuk sampai 100) |
| `/forget` (mod ke atas) | Hapus ingatan AI di channel ini |
| `/aimode` (admin) | Lihat mode ingatan AI. Eric Bot hanya punya mode `persistent` |

- Bot **mengingat percakapan per channel**: kira-kira 50 pesan terakhir,
  ditambah ringkasan obrolan yang lebih lama. Ingatan dihapus otomatis setelah
  90 hari, atau langsung dengan `/forget`.
- Setiap member bisa bertanya **100 kali per hari** (reset pukul 00.00 WIB),
  dengan jeda 5 detik antar pertanyaan. Kalau AI sedang gangguan, jatahmu
  tidak berkurang.
- Kalau `@Eric Bot` diikuti nama perintah (misalnya `@Eric Bot help`), yang
  dijalankan perintahnya, bukan AI.
- Jawaban AI tidak pernah mem-ping siapa pun.
- **Privasi:** pertanyaan, ingatan channel, dan obrolan yang diringkas
  dikirim ke Google Gemini. Eric Bot memakai **free tier**, sehingga Google
  dapat memakai isinya untuk meningkatkan produknya. Jangan menulis data
  pribadi atau rahasia ke AI.
- AI bisa salah. Periksa lagi jawaban yang penting.

## Pengingat

Minta bot mengingatkanmu nanti. Pada waktunya, bot mem-ping kamu di channel
tempat kamu membuat pengingat.

| Perintah | Fungsi |
|---|---|
| `/remind waktu pesan` atau `!remind waktu pesan` | Buat pengingat |
| `/reminders lihat` atau `!pengingat lihat` | Lihat pengingatmu yang belum terkirim |
| `/reminders hapus nomor` atau `!pengingat hapus nomor` | Batalkan pengingat (nomornya ada di `lihat`) |

Contoh: `!remind 30m angkat jemuran`, `!remind besok 08:00 rapat pagi`,
`/remind waktu:25/12 pesan:Beli kado`.

| Cara menulis waktu | Artinya |
|---|---|
| `10m`, `2j`, `1j30m`, `3 hari` | Sekian menit, jam, atau hari dari sekarang (`d`/`detik`, `m`/`menit`, `j`/`jam`, `hari`) |
| `21:00`, `21.30`, `jam 9` | Hari ini pukul itu; besok kalau jamnya sudah lewat |
| `besok`, `lusa 19.30`, `hari ini 21:00` | Hari itu; tanpa jam berarti pukul 09.00 |
| `25/12`, `25/12 08:00`, `1/1/2027 10:00` | Tanggal itu; tanpa tahun berarti tanggal terdekat yang belum lewat |

- Waktu memakai **WIB**. Di pesan bot, waktunya tampil sesuai zona waktu
  perangkatmu.
- Paling cepat 1 menit, paling jauh 1 tahun. Maksimal 25 pengingat aktif per
  orang.
- Hanya kamu yang melihat balasan `/remind` dan `/reminders`. Saat pengingat
  dikirim, hanya kamu yang di-ping.
- Kalau channel-nya sudah dihapus atau bot tidak bisa mengirim di sana,
  pengingat dikirim lewat DM.
- Kalau bot sedang mati saat waktunya tiba, pengingat dikirim begitu bot
  menyala lagi, dengan keterangan terlambat.

## Waktu voice

Bot mencatat berapa lama member berada di voice channel.

| Perintah | Fungsi |
|---|---|
| `/voicetime` atau `!voicetime` | Waktu voice-mu sendiri |
| `/voicetime member:@teman` atau `!voicetime @teman` | Waktu voice member lain |

- Yang ditampilkan: hari ini (sejak pukul 00.00 WIB), 7 hari, 30 hari, dan
  180 hari terakhir, jumlah sesi, channel yang paling sering dipakai, channel
  tempatnya sekarang, dan 5 sesi terakhir.
- Semua member bisa melihat waktu voice member lain.
- **AFK channel dan bot tidak dihitung.** Mute atau deafen tetap dihitung.
- Catatan disimpan 180 hari, lalu dihapus otomatis.
- Kalau bot restart, member yang masih di channel yang sama tetap dihitung
  tanpa putus.

## Voice sementara

Masuk ke voice channel **hub** (diatur admin), lalu bot otomatis membuatkan
voice channel milikmu sendiri dan memindahkanmu ke sana. Channel itu dihapus
begitu kosong.

| Perintah | Fungsi |
|---|---|
| `/vc nama nama` | Ganti nama channel-mu (Discord hanya mengizinkan 2 kali per 10 menit) |
| `/vc limit jumlah` | Batas orang, 0 = tanpa batas |
| `/vc kunci` | Kunci channel; hanya yang ada di dalam saat itu yang bisa masuk lagi |
| `/vc buka` | Buka lagi untuk semua orang |
| `/vc ambil` | Ambil alih channel kalau pemiliknya sudah keluar |

- Jalankan `/vc` saat kamu ada di dalam voice sementaramu.
- Hanya pemilik (dan mod ke atas) yang bisa mengubah channel.
- Setiap orang punya satu channel. Kalau kamu masuk ke hub lagi, kamu
  dipindahkan kembali ke channel-mu.

**Admin** mengatur fitur ini dengan:

| Perintah | Fungsi |
|---|---|
| `/tempvoice hub channel` | Pilih voice channel hub (kosongkan untuk mematikan) |
| `/tempvoice nama template` | Nama channel baru; `{nama}` diganti nama pemiliknya. Bawaan `🔊 {nama}` |
| `/tempvoice limit jumlah` | Batas orang bawaan untuk channel baru |
| `/tempvoice lihat` | Pengaturan saat ini dan daftar channel yang aktif |

Channel baru dibuat di kategori yang sama dengan hub dan mengikuti izin
kategori itu.

## Tiket

Butuh bantuan staff secara pribadi? Klik tombol **📩 Buka tiket** di channel
tiket, atau ketik `/tiket buka`. Bot membuatkan thread pribadi yang hanya
terlihat olehmu dan staff, lalu memanggil staff ke sana.

| Perintah | Fungsi |
|---|---|
| `/tiket buka [alasan]` | Buka tiket baru |
| `/tiket tutup [alasan]` | Tutup tiket (jalankan di dalam thread tiket) |
| `/tiket tambah member` | Ajak member lain ke tiketmu |

- Setiap member hanya bisa punya **satu tiket terbuka**. Kalau masih punya,
  bot memberikan link ke tiket itu.
- Tiket bisa ditutup oleh pembuatnya dan oleh staff, lewat tombol **🔒 Tutup
  tiket** atau `/tiket tutup`. Tiket yang ditutup dikunci dan diarsipkan;
  staff masih bisa membacanya.
- Tiket yang sepi selama seminggu diarsipkan otomatis oleh Discord. Kirim
  pesan di sana atau buka tiket lagi untuk melanjutkannya.

**Admin** mengatur fitur ini dengan:

| Perintah | Fungsi |
|---|---|
| `/tiket channel channel` | Pasang panel tiket di text channel (kosongkan untuk mematikan) |
| `/tiket staff role` | Role staff yang dipanggil di setiap tiket (kosongkan = role mod dari `/setup`) |
| `/tiket lihat` | Pengaturan saat ini dan daftar tiket terbuka (mod ke atas) |

Member perlu izin **Send Messages in Threads** di channel tiket agar bisa
menulis di tiketnya. Yang punya izin **Manage Threads** bisa melihat semua
tiket.

## Saran thread untuk kode

Fitur untuk server IT, **mati bawaan** (nyalakan dengan `/setup modul`).
Kalau kamu mengirim blok kode panjang (diapit ```` ``` ````, bawaan 25 baris
atau lebih), bot menawarkan untuk membahasnya di thread:

- **🧵 Buat thread**: thread dibuat dari pesanmu, dan pembahasan lanjut di sana.
- **Abaikan**: tawarannya dihapus. Tawaran yang tidak dijawab hilang sendiri
  setelah 10 menit.

Hanya penulis kode (dan mod ke atas) yang bisa menekan tombolnya. Tawaran
muncul paling banyak sekali per 5 menit per orang di satu channel, dan tidak
muncul untuk perintah bot seperti `!ask`.

**Admin** mengatur fitur ini dengan:

| Perintah | Fungsi |
|---|---|
| `/codehelper baris jumlah` | Jumlah baris yang memunculkan tawaran (5–500) |
| `/codehelper channel channel aktif` | Pantau atau berhenti memantau satu channel; tanpa daftar = semua text channel |
| `/codehelper lihat` | Pengaturan saat ini |

## Webhook ke n8n (admin)

Admin bisa menjalankan otomasi di n8n (atau layanan lain yang menerima
webhook) langsung dari Discord. Fitur ini baru aktif setelah owner bot
mengisi `WEBHOOK_SIGNING_SECRET`.

| Perintah | Fungsi |
|---|---|
| `/trigger tambah nama url [keterangan]` | Daftarkan trigger, mis. `backup-harian` dengan URL webhook n8n |
| `/trigger kirim nama [pesan]` | Jalankan trigger; bot menampilkan hasilnya |
| `/trigger lihat` | Daftar trigger (URL disamarkan) |
| `/trigger hapus nama` | Hapus trigger |

- Hanya bisa lewat slash command (`/`), supaya URL webhook tidak pernah
  terlihat di channel.
- Setiap kiriman ditandatangani, jadi n8n bisa memastikan kirimannya
  benar-benar dari bot.
- Kalau n8n membalas dengan teks (node *Respond to Webhook*), balasan itu
  ditampilkan ke admin.

## Voice 24 jam (owner, admin, mod)

Bot bisa diam di voice channel **24 jam**, juga saat channel kosong. Setelah
bot restart (misalnya PC menyala ulang atau bot di-update), bot otomatis masuk
lagi ke channel itu.

| Perintah | Fungsi |
|---|---|
| `/join` | Bot masuk ke voice channel tempat kamu berada dan tetap di sana |
| `/join channel:🔊Lounge` | Bot masuk ke channel yang dipilih |
| `/leave` | Bot keluar dan mode 24 jam mati (musik juga berhenti) |

Catatan:
- Saat seseorang memutar musik dari channel lain, bot pindah ke channel orang
  itu. Setelah musik selesai, bot kembali ke channel 24 jamnya.
- Kalau bot **dipindah** ke channel lain lewat Discord, channel baru itu yang
  menjadi tempat 24 jamnya.
- Kalau bot **di-disconnect** lewat Discord, itu sama dengan `/leave`.
- Kalau channel-nya dihapus, mode 24 jam mati.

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
