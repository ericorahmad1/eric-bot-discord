# SPEC — Eric Bot & Kazawa Bot (v1)

> Satu-satunya sumber kebenaran untuk proyek ini. Menggantikan `Blueprint Arsitektur & Spesifikasi Bot Discord Multi-Server.pdf` dan `gemini-code-1796818717583.md`. Jika ada konflik, dokumen ini yang berlaku.
>
> Revisi 5 · 2026-12-10 — **2 repo** (`eric-bot` lebih dulu, lalu `kazawa-bot`) dengan kode bersama yang identik. Riwayat lengkap perubahan plan ada di §19.

---

## 1. Keputusan yang Dikunci

| # | Topik | Keputusan |
|---|---|---|
| D1 | Jumlah bot | **2 aplikasi Discord**: Eric Bot dan Kazawa Bot. Tidak ada bot staging terpisah. |
| D2 | Eric Bot | Bot personal **BaseCamp Erico** saja. Dipakai teman yang sudah join server, ditambah fitur manajemen server. |
| D3 | Kazawa Bot | Bot utama **[KZF] Kazawa Family** (komunitas + streaming). Bisa diundang ke server lain (mis. Mondaine), jadi pengaturan per server tetap ada. |
| D4 | Testing | **Satu server test** + mode dev: proses lokal (`NODE_ENV=development`) hanya merespons di `DEV_GUILD_ID`, sedangkan proses produksi mengabaikan guild tersebut. Token yang dipakai sama. |
| D5 | Akses manajemen Eric Bot | **Owner (`OWNER_IDS`) + role admin** (`admin_role_id`). Fitur umum terbuka untuk semua member BaseCamp Erico. |
| D6 | Streaming (Kazawa) | Notifikasi live, notifikasi upload video, role "Sedang Live", jadwal stream. Platform: **TikTok** (utama) dan YouTube (opsional); Twitch tidak dipakai (rev 5.24). Cara mendeteksi live dan upload TikTok diputuskan di awal K2. |
| D7 | Hosting | **Sekarang: Docker Compose di PC lokal (Windows + Docker Desktop)** sebagai "produksi". VPS (mis. Sumopod) menyusul dengan `docker-compose.yml` yang sama. Tanpa endpoint HTTPS publik; semua integrasi memakai polling. |
| D8 | LLM | **Google Gemini** (`@google/genai`) di balik interface `LlmProvider`. |
| D9 | Antrean musik | Dipersist ke DB dan dipulihkan setelah restart. |
| D10 | Ditunda ke v2 | User-Installed App, leaderboard/XP, Google Calendar, **API masuk untuk pihak ketiga** (modul `api` dengan API key per klien, hanya setelah di VPS + HTTPS). |
| D11 | Runtime | Node.js **24 LTS** (`.nvmrc`, `engines`). |
| D12 | Struktur kode | Setiap repo bot berisi `src/core` (framework, tanpa fitur) dan `src/modules` (satu folder per fitur). Setiap fitur adalah **modul mandiri** (§17). |
| D13 | Alur kerja | Setiap perubahan lewat branch dan Pull Request; CI wajib lulus sebelum merge; rilis diberi tag (§18). |
| D14 | Repositori | **2 repo GitHub publik**: `eric-bot` (dikerjakan lebih dulu) dan `kazawa-bot` (menyusul). Tanpa repo core terpisah dan tanpa npm. Kode bersama disalin identik ke kedua repo dan dijaga sinkron (§17.5). |
| D15 | Fitur per bot | Kedua bot memiliki **modul yang sama**. Satu-satunya modul khusus adalah `streams` (Kazawa). Perbedaan lain hanya lewat `bot.config.ts` (§4, §17.3). |
| D16 | Lisensi & bahasa | **MIT**. README, kode, dan komentar dalam **bahasa Inggris**; `docs/USER_GUIDE.md` untuk member dalam **bahasa Indonesia**; SPEC tetap bahasa Indonesia. |

---

## 2. Topologi Bot

| | **Eric Bot** (repo `eric-bot`) | **Kazawa Bot** (repo `kazawa-bot`) |
|---|---|---|
| Aplikasi Discord | Sudah ada | Buat baru |
| Server | BaseCamp Erico (+ server test) | [KZF] Kazawa Family, server lain yang diundang (+ server test) |
| Public Bot (Developer Portal) | **Off**; auto-leave dari guild di luar `ALLOWED_GUILD_IDS` | Off (hanya owner yang bisa mengundang). Dinyalakan bila ingin terbuka. |
| Pengguna | Semua member BaseCamp Erico (teman) | Member komunitas |
| Manajemen | Owner + role admin | Permission Discord (Manage Guild / Moderate Members) + role mod yang dikonfigurasi |
| Memori AI | Persisten per channel | Per guild: `off` / `stateless` (default) / `short` |
| Modul | Semua modul bersama | Semua modul bersama + suite streaming |

Isolasi: masing-masing bot punya **repo, token, file DB, API key, dan proses sendiri**. Kode bersama (`src/core` + modul bersama) identik di kedua repo.

---

## 3. Mode Dev & Server Test (pengganti bot staging)

Dalam satu token bisa berjalan dua proses sekaligus: produksi di container Docker (sekarang di PC yang sama, nanti di VPS) dan dev via `pnpm dev` langsung di Windows. Supaya tidak bentrok:

| | Produksi (`NODE_ENV=production`, container Docker) | Dev (`NODE_ENV=development`, `pnpm dev` di host) |
|---|---|---|
| Event & command | Semua guild **kecuali** `DEV_GUILD_ID` | **Hanya** `DEV_GUILD_ID` |
| Registrasi slash command | Per-guild ke setiap guild aktif (kecuali dev) | Per-guild ke `DEV_GUILD_ID` |
| File DB | Named volume Docker `bot-data` (`/app/data/<bot>.db`) | `./data/<bot>.dev.db` di folder proyek |
| Musik (yt-dlp + ffmpeg) | Terpasang di image Docker | Terpasang di Windows (`winget install yt-dlp.yt-dlp Gyan.FFmpeg`) |
| Job terjadwal (polling stream, reminder, backup) | Jalan | Jalan, tapi hanya untuk data guild dev |

Filter guild dipasang di satu titik (event dispatcher di `core`), sehingga tidak ada listener yang bisa lolos dari filter ini.

> Karena kedua bot memakai **registrasi per-guild** (bukan global), daftar command di server test tidak akan dobel, dan daftar command per server bisa mengikuti modul yang aktif. Jumlah server yang kecil membuat cara ini aman dari rate limit.

Batasan yang perlu diketahui: Discord mengizinkan beberapa sesi gateway dengan token yang sama. Kalau suatu saat muncul masalah (misalnya event ganda atau sesi terputus), pilihan cadangannya adalah membuat aplikasi "Dev" ketiga khusus testing. Opsi ini dicatat saja, tidak dibuat sekarang.

---

## 4. Perilaku per Bot

| Aspek | Eric Bot | Kazawa Bot (default per guild, bisa diubah via `/setup`) |
|---|---|---|
| Memori AI | Persisten per `(guild, channel)`: 50 giliran + ringkasan bergulir, retensi 90 hari, `/forget` | `stateless` (tidak disimpan). Opsi `short`: 10 giliran, TTL 24 jam. Opsi `off`. |
| Cooldown AI | 5 detik/user | 30 detik (stateless) / 10 detik (short) |
| Kuota AI harian | 100 req/user | 20 req/user, 300 req/guild |
| `/summary` | Semua member (maks. 100 pesan) | Hanya mod/admin (maks. 50 pesan) |
| Skip musik | Siapa saja yang ada di voice channel bot | DJ role, atau vote mayoritas jika pendengar > 2 |
| Batas lagu | Antrean maks. 100 lagu, maks. 20 lagu/user, durasi maks. 3 jam, playlist maks. 50 lagu (rev 5.14) | Durasi maks. 15 menit, maks. 10 lagu/user di antrean |
| Audit pesan dihapus/diedit | Isi pesan disimpan | **Hanya metadata** (isi bisa diaktifkan admin) |
| Retensi `audit_logs` | 180 hari | 30 hari |
| Prefix `!` | Selalu aktif | Aktif secara default, bisa dimatikan per guild |
| Sapaan untuk owner | **"Tuan"** (`persona.ownerTitle`) | Nama tampilan (tanpa gelar) |
| Bot menyebut dirinya | **"Hamba"** (`persona.selfReference`) | "saya" |
| Balas mention | `@Bot help` menjalankan perintah; `@Bot` saja dibalas sapaan sesuai waktu (WIB) | Sama |

**Nama bot** diambil dari `displayName` di `bot.config.ts` dan bisa diganti kapan saja (ubah juga nama/avatar di Developer Portal). `id` tetap, supaya database tidak berubah. Mulai E4, mention tanpa perintah bisa diteruskan ke modul AI dengan persona yang sama.

---

## 5. Matriks Modul

| Modul | Fitur | Eric | Kazawa |
|---|---|---|---|
| `core` | `/menu`, `/help`, `/status`, `/ping`, `/setup` | ✔ | ✔ |
| `moderation` | `/warn`, `/warnings`, `/timeout`, `/kick`, `/ban`, `/purge` | ✔ | ✔ |
| `management` | `/role add/remove`, `/channel lock/unlock`, `/slowmode`, `/announce` | ✔ | ✔ |
| `audit` | Pesan dihapus/diedit, join/leave, voice, role/channel, ban | ✔ (isi pesan disimpan) | ✔ (metadata saja) |
| `welcome` | Pesan sambutan & perpisahan, DM member baru, auto-role (1 role) | ✔ | ✔ |
| `reactionroles` | Panel tombol role (self-assign): `/rolepanel`, mode bebas / pilih satu | ✔ | ✔ |
| `streams` | Notifikasi live & upload, role "Sedang Live", jadwal stream | — | ✔ |
| `music` | `/join` (24/7), `/play`, `/skip`, `/queue`, `/leave`, `/pause`, `/resume`, `/nowplaying`, tombol player | ✔ | ✔ |
| `ai` | `/ask`, `/summary`, `/forget` | ✔ | ✔ |
| `tickets` | Tiket via private thread | ✔ | ✔ |
| `tempvoice` | Join-to-Create voice channel | ✔ | ✔ |
| `codehelper` | Saran thread untuk blok kode panjang (untuk server IT) | ✔ (opsional) | ✔ (opsional) |
| `voicetracker` | Riwayat & durasi sesi voice | ✔ | ✔ |
| `reminders` | `/remind`, `/reminders` | ✔ | ✔ |
| `webhooks` | Trigger webhook keluar (n8n) | ✔ | ✔ |

Semua modul kecuali `streams` adalah **modul bersama** dan identik di kedua repo. Aktif/tidaknya per server diatur lewat `/setup`. Aturan bentuk modul ada di §17.

---

## 6. Suite Streaming (Kazawa Bot)

> ⚠️ **Rev 5.24:** platform diganti menjadi **TikTok (utama) + YouTube (opsional)**, tanpa Twitch. Bagian ini ditulis ulang di awal K2 setelah cara deteksi TikTok diputuskan owner. Isi di bawah masih rancangan lama (YouTube/Twitch); bagian YouTube tetap berlaku sebagai opsi.

### 6.1 Notifikasi live & upload
- Langganan per guild di `stream_subscriptions` (`/stream add youtube|twitch <channel>`), masing-masing dengan flag `notify_live` / `notify_upload`, channel tujuan, role ping, dan pesan kustom.
- **YouTube:** poll RSS `https://www.youtube.com/feeds/videos.xml?channel_id=<id>` setiap 3 menit (gratis, tanpa kuota). Untuk setiap video baru, `videos.list?part=liveStreamingDetails,snippet` (1 unit) dipakai untuk membedakan **live** dari **upload biasa**/premiere. Butuh `YOUTUBE_API_KEY`.
- **Twitch:** Helix `GET /streams?user_id=...` (batch maks. 100) setiap 2 menit dengan app access token. Butuh `TWITCH_CLIENT_ID/SECRET`. Upload VOD Twitch tidak dinotifikasi di v1.
- Deduplikasi lewat `last_live_id` / `last_upload_id`. Pesan notifikasi live di-edit menjadi "Stream selesai" saat live berakhir (opsional per langganan).

### 6.2 Role "Sedang Live"
- Butuh **Presence Intent** (privileged; hanya untuk Kazawa Bot).
- Saat `presenceUpdate` menunjukkan aktivitas `Streaming`, role `live_role_id` ditambahkan; role dicabut saat aktivitas itu hilang.
- Hanya berlaku untuk member yang punya `streamer_role_id` (jika di-set) supaya tidak semua member terdeteksi.
- Disimpan di `live_role_assignments`. Saat bot start, dilakukan rekonsiliasi: role dicabut dari member yang sudah tidak live.
- ⚠️ Status `Streaming` hanya muncul jika member menghubungkan akun Twitch/YouTube di Discord dan Discord mendeteksi siarannya. Ini batasan dari Discord dan perlu dijelaskan di `docs/USER_GUIDE.md` repo kazawa-bot.

### 6.3 Jadwal stream
- `/schedule add <judul> <waktu> [platform] [deskripsi]`, `/schedule list`, `/schedule remove`.
- Saat dibuat: bot membuat **Discord Scheduled Event** (member bisa klik "Interested") dan mengirim pengumuman ke channel stream.
- Pengingat otomatis X menit sebelum mulai (default 15, bisa diubah) dengan ping role.
- Zona waktu default **Asia/Jakarta** (bisa diubah per guild).

---

## 7. Gateway Intents & Permission

### Intents
| Intent | Eric | Kazawa | Untuk |
|---|---|---|---|
| Guilds, GuildMessages, GuildVoiceStates, GuildModeration, GuildMessageReactions, GuildScheduledEvents | ✔ | ✔ | Dasar, audit, musik, jadwal |
| MessageContent* | ✔ | ✔ | Prefix `!`, audit isi pesan, codehelper |
| GuildMembers* | ✔ | ✔ | Welcome, auto-role, audit join/leave |
| GuildPresences* | — | ✔ | Role "Sedang Live" |

\*privileged, harus diaktifkan di Developer Portal. Untuk bot di bawah 100 server cukup diaktifkan, tanpa verifikasi.

Partials: `Message`, `Channel`, `Reaction`, `GuildMember`.

### Permission per modul (dipakai untuk membuat URL undangan & pengecekan saat runtime)
| Modul | Permission |
|---|---|
| core | View Channels, Send Messages, Embed Links, Read Message History, Use External Emojis, Attach Files |
| moderation / management | Moderate Members, Kick Members, Ban Members, Manage Messages, Manage Roles, Manage Channels, Mention Everyone (`/announce` ping @everyone) |
| audit | View Audit Log |
| music | Connect, Speak, Use Voice Activity |
| streams | Manage Roles (role live), Create Events + Manage Events (jadwal), Mention Everyone (hanya jika ping role tidak bisa di-mention) |
| tempvoice | Manage Channels, Move Members, Manage Roles (izin di channel buatannya, rev 5.19) |
| tickets / codehelper | Create Public/Private Threads, Send Messages in Threads, Manage Threads |

Role bot harus berada **di atas** role yang dikelolanya (welcome, live role, reaction roles). `/status` menampilkan peringatan jika posisi role bot terlalu rendah.

---

## 8. Sistem Command

### 8.1 Unified Command Adapter
```ts
interface BotCommand {
  name: string;
  module: ModuleName;
  description: string;
  options: CommandOption[];          // satu sumber untuk slash builder & parser prefix
  slashOnly?: boolean;               // mis. /setup, /schedule add (butuh modal/pilihan waktu)
  access: 'everyone' | 'mod' | 'admin' | 'owner';
  cooldownMs?: number;
  execute(ctx: CommandContext): Promise<void>;
}
```

`CommandContext` menyamakan perbedaan antara Message dan Interaction:
- `ctx.guild`, `ctx.member`, `ctx.channel`, `ctx.config`, `ctx.source` (`'slash' | 'prefix'`).
- `ctx.options.get*()`: untuk prefix, argumen di-parse dari definisi `options` (argumen string terakhir menelan sisa teks).
- `ctx.defer()`: slash → `deferReply()` (wajib bila > 3 detik); prefix → `sendTyping()`.
- `ctx.reply(payload, { ephemeral })`: slash → ephemeral asli; prefix → balasan otomatis dihapus setelah 15 detik.
- Default `allowedMentions: { parse: [], repliedUser: false }`.

### 8.2 Level akses
| Level | Eric Bot | Kazawa Bot |
|---|---|---|
| `everyone` | Semua member | Semua member |
| `mod` | Role admin atau owner | `mod_role_id`, atau permission Moderate Members |
| `admin` | Role admin atau owner | Permission Manage Guild |
| `owner` | `OWNER_IDS` | `OWNER_IDS` |

Router: filter guild (mode dev) → modul aktif → level akses → permission bot → cooldown/kuota → `execute`, dibungkus error boundary.

### 8.3 Registrasi slash command
Per-guild untuk kedua bot. Sync ulang saat bot start, saat `guildCreate`, dan setelah `/setup` mengubah modul. Command dengan level `mod/admin` diberi `default_member_permissions` agar tersembunyi dari member biasa di UI Discord (pengecekan di runtime tetap jalan).

### 8.4 `/setup` (slash-only, level `admin`)
Wizard select menu/modal: role admin/mod → channel audit → DJ role → welcome → streaming (channel, live role, streamer role, zona waktu) → toggle modul → mode AI (Kazawa) → toggle prefix (Kazawa).

**Implementasi E1 (dasar):** subcommand `/setup lihat`, `/setup role admin|mod|dj`, `/setup modul nama aktif`, `/setup prefix karakter [aktif]` (`aktif` hanya bila `prefix.allowToggle`). Wizard bertahap dengan select menu menyusul bersama modul yang membutuhkan pengaturan (audit, welcome, streaming).

---

## 9. Skema Database (better-sqlite3, WAL)

File DB per bot (lihat §3). PRAGMA: `journal_mode=WAL`, `foreign_keys=ON`, `busy_timeout=5000`, `synchronous=NORMAL`. Timestamp disimpan sebagai INTEGER (epoch ms).

**Migrasi per modul.** Tabel inti (`schema_migrations`, `guild_configs`, `guild_modules`) dimigrasi oleh framework lebih dulu. Tabel lain dimiliki satu modul dan migrasinya ada di `<modul>/migrations/`. Bot hanya menjalankan migrasi modul yang didaftarkannya, jadi DB Eric tidak punya tabel streaming. Tabel modul hanya boleh punya foreign key ke tabel inti, tidak ke tabel modul lain. Pengelompokan di bawah ini menunjukkan modul pemilik tiap tabel.

```sql
CREATE TABLE schema_migrations (module TEXT NOT NULL, version INTEGER NOT NULL, name TEXT NOT NULL, applied_at INTEGER NOT NULL, PRIMARY KEY (module, version));

CREATE TABLE guild_configs (
  guild_id TEXT PRIMARY KEY,
  guild_name TEXT NOT NULL,
  prefix TEXT NOT NULL DEFAULT '!',
  prefix_enabled INTEGER NOT NULL DEFAULT 1,
  admin_role_id TEXT, mod_role_id TEXT, dj_role_id TEXT,
  audit_channel_id TEXT, welcome_channel_id TEXT,
  ai_mode TEXT NOT NULL DEFAULT 'stateless' CHECK (ai_mode IN ('off','stateless','short','persistent')),
  timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta',
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
-- 'persistent' hanya diterima di Eric Bot (divalidasi oleh config app + repository).

CREATE TABLE guild_modules (
  guild_id TEXT NOT NULL REFERENCES guild_configs(guild_id) ON DELETE CASCADE,
  module TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0,
  settings_json TEXT NOT NULL DEFAULT '{}',   -- divalidasi zod per modul
  PRIMARY KEY (guild_id, module)
);

-- Musik
CREATE TABLE music_state (
  guild_id TEXT PRIMARY KEY, is_247 INTEGER NOT NULL DEFAULT 0,
  home_channel_id TEXT,  -- channel /join (rumah 24/7); bot kembali ke sini setelah musik di channel lain
  voice_channel_id TEXT, text_channel_id TEXT,
  volume INTEGER NOT NULL DEFAULT 80,
  loop_mode TEXT NOT NULL DEFAULT 'off' CHECK (loop_mode IN ('off','track','queue')),
  current_track TEXT, position_ms INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL
);
CREATE TABLE music_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, position INTEGER NOT NULL,
  track TEXT NOT NULL, requester_id TEXT NOT NULL, added_at INTEGER NOT NULL
);
CREATE INDEX idx_music_queue ON music_queue(guild_id, position);

-- AI
CREATE TABLE ai_memories (
  id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, channel_id TEXT NOT NULL, user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user','assistant')), content TEXT NOT NULL, token_count INTEGER,
  created_at INTEGER NOT NULL, expires_at INTEGER
);
CREATE INDEX idx_ai_mem ON ai_memories(guild_id, channel_id, created_at);
CREATE TABLE ai_summaries (guild_id TEXT, channel_id TEXT, summary TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (guild_id, channel_id));
CREATE TABLE ai_usage (guild_id TEXT, user_id TEXT, day TEXT, requests INTEGER NOT NULL DEFAULT 0, tokens INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (guild_id, user_id, day));

-- Audit & moderasi
CREATE TABLE audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, event_type TEXT NOT NULL,
  actor_id TEXT, target_id TEXT, channel_id TEXT, metadata_json TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL
);
CREATE INDEX idx_audit ON audit_logs(guild_id, created_at);
CREATE TABLE warnings (id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, user_id TEXT NOT NULL, moderator_id TEXT NOT NULL, reason TEXT, created_at INTEGER NOT NULL, revoked_at INTEGER);

-- Streaming (Kazawa)
CREATE TABLE stream_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('youtube','twitch')),
  creator_id TEXT NOT NULL, creator_handle TEXT NOT NULL,
  notify_live INTEGER NOT NULL DEFAULT 1, notify_upload INTEGER NOT NULL DEFAULT 1,
  notify_channel_id TEXT NOT NULL, role_ping_id TEXT, custom_message TEXT,
  last_live_id TEXT, last_live_message_id TEXT, last_upload_id TEXT, last_checked_at INTEGER,
  created_at INTEGER NOT NULL,
  UNIQUE (guild_id, platform, creator_id)
);
CREATE TABLE live_role_assignments (guild_id TEXT NOT NULL, user_id TEXT NOT NULL, assigned_at INTEGER NOT NULL, PRIMARY KEY (guild_id, user_id));
CREATE TABLE stream_schedules (
  id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, title TEXT NOT NULL, description TEXT,
  platform TEXT, starts_at INTEGER NOT NULL, announce_channel_id TEXT NOT NULL,
  discord_event_id TEXT, reminder_minutes INTEGER NOT NULL DEFAULT 15, reminded_at INTEGER,
  created_by TEXT NOT NULL, created_at INTEGER NOT NULL
);

-- Komunitas
CREATE TABLE reactionroles_panels (id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, number INTEGER NOT NULL, channel_id TEXT NOT NULL, message_id TEXT, title TEXT NOT NULL, description TEXT, mode TEXT NOT NULL DEFAULT 'multi' CHECK (mode IN ('multi','single')), created_by TEXT NOT NULL, created_at INTEGER NOT NULL, UNIQUE (guild_id, number));
CREATE TABLE reactionroles_buttons (panel_id INTEGER NOT NULL REFERENCES reactionroles_panels(id) ON DELETE CASCADE, role_id TEXT NOT NULL, label TEXT NOT NULL, emoji TEXT, position INTEGER NOT NULL, PRIMARY KEY (panel_id, role_id));
CREATE TABLE tickets (id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, number INTEGER NOT NULL, thread_id TEXT UNIQUE, opener_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')), created_at INTEGER NOT NULL, closed_at INTEGER, closed_by TEXT, UNIQUE (guild_id, number));  -- rev 5.20; maks. 1 'open' per (guild_id, opener_id) lewat unique index parsial
CREATE TABLE temp_voice_channels (channel_id TEXT PRIMARY KEY, guild_id TEXT NOT NULL, owner_id TEXT NOT NULL, created_at INTEGER NOT NULL);

-- Personal
CREATE TABLE voice_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, user_id TEXT NOT NULL, channel_id TEXT NOT NULL, joined_at INTEGER NOT NULL, left_at INTEGER);
CREATE TABLE reminders (id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, channel_id TEXT NOT NULL, user_id TEXT NOT NULL, content TEXT NOT NULL, remind_at INTEGER NOT NULL, delivered_at INTEGER, created_at INTEGER NOT NULL);
```

Migrasi bersifat forward-only dan dijalankan otomatis saat start, satu transaksi per file. Urutannya: framework dulu, lalu modul sesuai urutan pendaftaran. File migrasi yang sudah di-merge tidak boleh diubah; perubahan skema selalu berupa file baru.

**Job terjadwal** (in-process): hapus `ai_memories` yang kedaluwarsa, retensi `audit_logs`, kirim `reminders`, pengingat `stream_schedules`, polling stream, rekonsiliasi live role, dan **backup harian** via `db.backup()` ke `./data/backups/` (rotasi 7 hari).

---

## 10. Musik 24/7

**Tanpa Lavalink** (rev 5.13). Bot memutar audio sendiri di prosesnya:

- Voice: `@discordjs/voice` (≥ 0.19, membawa `@snazzah/davey` untuk enkripsi DAVE yang diwajibkan Discord sejak 1 Maret 2026). Diverifikasi 2026-12-11: tersambung ke voice di server test dari image Docker dengan DAVE v1.
- Sumber: **yt-dlp** (open source, Unlicense) untuk YouTube, YouTube Music, dan SoundCloud; **ffmpeg** mengubah audio ke Ogg/Opus (dikirim apa adanya oleh `@discordjs/voice`, tanpa library Opus) dan bisa mulai dari posisi tertentu (`-ss`) untuk melanjutkan lagu. Link audio YouTube hanya mau dilayani bila yt-dlp sendiri yang mengunduh (ffmpeg langsung → 403, diuji 2026-12-11), jadi untuk YouTube yt-dlp mengunduh (`--load-info-json - -o -`) dan menyalurkannya ke ffmpeg; SoundCloud (HLS) dibaca ffmpeg langsung. Image Docker: ffmpeg statis 8.0 + `yt-dlp_linux` standalone (±690 MB). yt-dlp memakai Node container sebagai JavaScript runtime (`--js-runtimes node`), jadi tidak perlu Deno. yt-dlp diperbarui otomatis.
- `/play <judul atau link> [sumber]`: tanpa awalan = YouTube lalu SoundCloud bila tidak ketemu/gagal; awalan `sc ` = SoundCloud, `yt ` = YouTube, `ytm ` = YouTube Music; link dikenali otomatis. Opsi slash `sumber` (otomatis/youtube/soundcloud/youtube-music) untuk yang memilih dari menu. Lagu pertama butuh ±8 detik (diukur 2026-12-11), lagu berikutnya disiapkan selagi lagu sebelumnya diputar.
- `/join [channel]` (level `mod`) → `is_247=1`, `home_channel_id`. Bot tetap di channel meski kosong, **tanpa perlu musik**, dan kembali setelah restart atau koneksi putus (dicoba ulang 10 dtk → 5 mnt). `/leave` (level `mod`) → `is_247=0`. Bot yang dipindah member menjadikan channel baru sebagai rumah; bot yang di-*disconnect* member dianggap `/leave`. Channel rumah dihapus → `is_247=0`.
- Saat musik diputar, bot masuk ke **voice channel orang yang memutar**, lalu **kembali ke channel rumah 24/7** setelah musik selesai (dikonfirmasi owner). `/play` dari channel lain ditolak selama musik masih diputar di channel bot. Antrean habis → tunggu 2 menit → kembali ke rumah, atau keluar bila 24/7 mati. Tidak ada pendengar selama 2 menit → musik berhenti.
- Perintah (rev 5.14): `/play`, `/skip`, `/stop`, `/pause`, `/resume`, `/queue`, `/nowplaying`, `/volume` (1–150%, bawaan 80, disimpan di `music_state.volume`), `/loop` (mati/lagu/antrean), `/shuffle`, `/remove`, tombol ⏯️⏭️⏹️🔁. Yang mengatur musik harus berada di voice channel bot. Batas mengikuti §4 (`BotConfig.music`); siaran live ditolak.
- State player disinkronkan ke DB (`music_state` + `music_queue`) saat ada perubahan dan setiap 15 detik selama pemutaran (rev 5.15). Saat bot start: join ulang channel musik, lanjutkan `current_track` dari `position_ms` (link audio diambil ulang), lalu lanjutkan antrean dan mode ulang; channel 24/7 tidak didatangi selama musik itu berlanjut. Musik **tidak** dilanjutkan bila channel-nya sudah tidak ada atau kosong; saat itu data dihapus dan bot kembali ke rumah 24/7. Data dihapus juga saat antrean habis, `/stop`, `/leave`, atau bot di-disconnect. Koneksi yang putus saat bot tetap menyala tidak memulihkan musik (hanya 24/7 yang kembali).
- Bila YouTube meminta login ("Sign in to confirm you're not a bot"): perbarui yt-dlp → PO token provider → cookies dari **akun Google cadangan** (bukan akun utama). Bot berjalan di koneksi rumah, yang lebih jarang kena blokir daripada VPS.
- ⚠️ Memutar dari YouTube melanggar ToS YouTube. Risikonya rendah untuk server privat/komunitas kecil.

---

## 11. AI (Gemini)

- `LlmProvider.generate({ system, messages, maxOutputTokens }) → { text, usage }`; implementasi `GeminiProvider`, model dari `GEMINI_MODEL` (boleh daftar berurutan, dengan cadangan otomatis, rev 5.17).
- Konteks dibangun dari system prompt per bot + `ai_summaries` (persistent) + giliran terakhir dari `ai_memories` sesuai `ai_mode`.
- Mode `persistent`: jika > 50 giliran, giliran terlama diringkas ke `ai_summaries`, lalu dihapus.
- `/summary`: hanya membaca channel tempat command dipanggil. Isi pesan dikirim sebagai data berdelimiter (mitigasi prompt injection).
- Output dipecah per 2000 karakter; mention dimatikan. Saat API error, kuota tidak dikurangi.
- ⚠️ Gemini **free tier** dapat memakai konten untuk peningkatan produk Google. Disarankan **paid tier** untuk Eric Bot (memori percakapan teman); owner memilih **free tier** (rev 5.16) dan USER_GUIDE memberi tahu member.
- Detail E4 (rev 5.16):
  - Aturan per bot ada di `BotConfig.ai`: `allowedModes`, `defaultMode`, `cooldownMs` per mode, `dailyUserLimit`, `dailyGuildLimit`, `summaryAccess`, `summaryMaxMessages`, `personality`. Default aman (tanpa `persistent`) = perilaku Kazawa di §4; Eric hanya mengizinkan `persistent`.
  - Satu giliran = satu pesan (pertanyaan atau jawaban). `persistent`: lewat 50 giliran, giliran terlama diringkas sampai tersisa 30; kalau peringkasan gagal terus, giliran di atas 80 dibuang tanpa ringkasan. Retensi 90 hari per giliran; ringkasan yang tidak diperbarui 90 hari dihapus. `short`: 10 giliran, TTL 24 jam. Job `ai-cleanup` tiap jam.
  - Tanpa perintah: `@Bot teks` (bila teks bukan nama perintah) dan **reply ke pesan teks bot** (bukan embed/tombol) diteruskan ke AI lewat hook core `conversation`. Saat AI `off`, mention kembali ke sapaan.
  - Kuota dihitung per hari lokal (`persona.timeZone`). Cooldown dipakai bersama `/ask` dan mention, dan dilepas lagi saat Gemini gagal.
  - `/forget` level `mod`. `/summary` membaca maks. 100 pesan, melewati pesan bot lain, tidak disimpan ke memori.
  - Jawaban dipecah maks. 4 pesan.
- Cadangan model (rev 5.17): `GEMINI_MODEL` berisi satu model atau daftar dipisah koma, dicoba berurutan. Model yang sibuk (429), gangguan (5xx), atau lebih lambat dari 15 detik (model terakhir 60 detik) dilewati 2 menit; nama model salah dilewati 30 menit; penolakan konten tidak dicoba ke model lain. Bawaan: `gemini-3.6-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite`.

---

## 12. Konfigurasi (env, divalidasi zod)

**Wajib** (divalidasi framework saat start; bot gagal start bila tidak valid):

```
NODE_ENV=development|production
LOG_LEVEL=info
DISCORD_TOKEN=
DISCORD_CLIENT_ID=
DEV_GUILD_ID=                    # server test (lihat §3)
OWNER_IDS=                       # dipisah koma
ALLOWED_GUILD_IDS=               # kosong = semua guild yang mengundang; eric-bot: BaseCamp Erico (DEV_GUILD_ID otomatis diizinkan)
DATABASE_PATH=                   # default ./data/<bot>.db / <bot>.dev.db
MONITOR_CHANNEL_ID=              # opsional: error fatal dikirim ke sini
```

**Per modul** (setiap modul mendeklarasikan skema env-nya sendiri di `defineModule({ env })`):

| Variabel | Modul | Didapat dari | Fase |
|---|---|---|---|
| `YTDLP_PATH`, `FFMPEG_PATH` (opsional) | `music` | Lokasi program bila tidak ada di PATH; bawaan `yt-dlp` dan `ffmpeg` | E3 |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | `ai` | Google AI Studio (paid tier untuk Eric, lihat §11) | E4 |
| `WEBHOOK_SIGNING_SECRET`, `WEBHOOK_ALLOW_HTTP` (opsional) | `webhooks` | Dibuat sendiri (≥ 32 karakter); dipakai menandatangani (HMAC-SHA256) setiap request keluar agar n8n bisa memverifikasi pengirimnya. URL tujuan disimpan di settings modul lewat `/trigger tambah` (rev 5.22), ditampilkan tersamar. `WEBHOOK_ALLOW_HTTP=true` mengizinkan URL `http://` (n8n di jaringan Docker yang sama). | E5 |
| `YOUTUBE_API_KEY` | `streams` | Google Cloud Console (YouTube Data API v3) | K2 |
| ~~`TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`~~ | `streams` | Dihapus di rev 5.24 (Twitch tidak dipakai). Env untuk TikTok, bila ada, ditentukan di K2. | K2 |

Aturan:
- **Env modul yang kosong tidak menggagalkan bot.** Modul tersebut tidak dimuat; log mencatat peringatan, dan `/status` menampilkan "ai: nonaktif (GEMINI_API_KEY belum diisi)". Jadi bot bisa dijalankan sejak E1 dengan token Discord saja, dan kontributor tidak perlu punya semua key.
- Env yang **terisi tetapi tidak valid** tetap menggagalkan start, supaya salah ketik tidak diam-diam mematikan fitur.
- Secret tidak pernah ditulis ke log, embed, atau pesan error. Logger menyamarkan field yang dikenal sebagai secret.
- Integrasi pihak ketiga baru = modul baru dengan skema env-nya sendiri, ditambah satu baris di tabel ini.

File: `.env.example` (tanpa nilai, di-commit) dan `.env` (di-gitignore) di root repo bot. File yang sama dipakai oleh `pnpm dev` dan docker-compose; compose menimpa `NODE_ENV=production` dan `DATABASE_PATH`. Kontributor luar cukup membuat `.env` sendiri dengan bot & server test miliknya. Tokennya sama untuk dev dan prod.

---

## 13. Struktur Repositori

Dua repo publik dengan struktur yang sama. `eric-bot` dikerjakan lebih dulu; `kazawa-bot` dibuat dari kode bersamanya di Fase K1. Di PC, keduanya berada di folder kerja `Bot Discord/` (folder ini sendiri bukan repo; PDF & catatan lama tetap di sana, di luar repo).

```text
eric-bot/
├── README.md  CONTRIBUTING.md  LICENSE (MIT)  SECURITY.md  CHANGELOG.md  CLAUDE.md
├── .env.example  .gitignore  .dockerignore  .nvmrc
├── package.json             # scripts: dev, build, start, lint, typecheck, test, check, new:module
├── tsconfig.json  eslint.config.js  vitest.config.ts
├── shared.lock              # versi + hash kode bersama (§17.5)
├── Dockerfile  docker-compose.yml          # bot (+ ffmpeg & yt-dlp di image)
├── .github/  workflows/ci.yml  ISSUE_TEMPLATE/  pull_request_template.md  dependabot.yml
├── docs/
│   ├── SPEC.md  MASTER_PROMPT.md           # rencana induk kedua bot (hanya di eric-bot; kazawa-bot menautkannya)
│   ├── ARCHITECTURE.md  ADDING_A_MODULE.md # untuk kontributor (Inggris)
│   ├── OPERATIONS.md                       # menjalankan, backup, pindah VPS
│   └── USER_GUIDE.md                       # panduan member/admin (Indonesia)
├── eslint/boundaries.js     # aturan batas impor (§17.4)
├── scripts/  new-module.ts  shared-lock.ts  sync-shared.ts (Fase K1)
├── templates/module/
└── src/
    ├── index.ts             # runBot({ config, modules: [...] }), satu-satunya tempat merangkai
    ├── bot.config.ts        # perilaku khusus bot ini (§4)
    ├── core/                # BERSAMA: framework, tanpa fitur
    │   ├── bot/             # createBot, dispatcher + filter mode dev, graceful shutdown
    │   ├── module/          # defineModule, registry, event bus antar-modul
    │   ├── commands/        # router, CommandContext, parser prefix, sync registrasi
    │   ├── config/          # skema env zod, tipe BotConfig
    │   ├── database/        # koneksi, migrator, migrasi tabel inti
    │   ├── scheduler/  ui/  utils/
    │   ├── testing/         # createTestContext, DB in-memory, jam palsu
    │   └── builtin/         # modul `core`: /ping /help /menu /status /setup
    └── modules/             # BERSAMA, kecuali yang ditandai khusus bot
        ├── moderation/  management/  audit/  welcome/  reactionroles/
        ├── music/  ai/  tickets/  tempvoice/  codehelper/
        ├── voicetracker/  reminders/  webhooks/
        └── (kazawa-bot saja: streams/)
```

**Data pribadi tidak masuk repo.** Guild ID, user ID, token, dan isi `.env` hanya ada di `.env` dan DB. Nama "BaseCamp Erico" dan "Kazawa Family" boleh muncul di dokumen sebagai deskripsi.

---

## 14. Operasional

- Logger pino; error boundary per command/event; `unhandledRejection` → log → exit → restart oleh Docker.
- Graceful shutdown: simpan state musik → keluar dari voice (24/7 tetap tercatat) → `client.destroy()` → `db.close()`.
### 14.1 Menjalankan di PC lokal (saat ini)
Prasyarat: Docker Desktop (backend WSL2), Node 24 + pnpm (hanya untuk dev), Git.

| Tujuan | Perintah |
|---|---|
| "Produksi" (selalu jalan) | Di folder repo bot: `docker compose up -d --build` → `bot` |
| Dev fitur baru | Di folder repo bot: `pnpm dev` (musik butuh yt-dlp & ffmpeg di Windows) |
| Log | `docker compose logs -f bot` |
| Update setelah merge | `git pull` lalu `docker compose up -d --build bot` |

Catatan khusus Windows + Docker:
- **DB produksi disimpan di named volume** (`bot-data`), bukan bind mount ke folder Windows. SQLite WAL di bind mount Windows→Linux rawan masalah locking dan lambat.
- Folder backup di-bind ke `./backups` di host agar mudah disalin. Aman, karena backup hanya menulis file sekali via `db.backup()`.
- `node_modules` **tidak** dibagi antara host dan container. `better-sqlite3` dikompilasi terpisah untuk Windows (dev) dan Linux (image).
- `restart: unless-stopped` + Docker Desktop "Start when you sign in" supaya bot hidup kembali setelah PC restart. Docker Desktop baru jalan **setelah login Windows**, jadi setelah restart (termasuk oleh Windows Update) bot offline sampai ada yang login.
- Batasi memori WSL2 di `.wslconfig` (mis. 4 GB).

**Konsekuensi selama berjalan di PC:** bot offline saat PC mati atau sleep. Untuk itu:
- Matikan sleep otomatis jika ingin 24/7, atau terima downtime.
- Setelah bot online kembali, polling stream **tidak mengumumkan event yang sudah basi**: live yang sudah selesai dilewati, dan upload yang lebih tua dari 6 jam hanya dicatat tanpa diumumkan. Ini mencegah banjir notifikasi.
- Pengingat jadwal yang terlewat dikirim hanya jika streamnya belum mulai. Reminder Eric yang terlewat dikirim dengan label "terlambat".
- Musik 24/7 otomatis rejoin dan melanjutkan antrean (§10).

### 14.2 Pindah ke VPS (nanti)
`docker-compose.yml` yang sama. Langkahnya: salin `.env`, ekspor volume `bot-data` (atau pulihkan dari `./backups`), lalu `docker compose up -d --build` di VPS dan matikan stack di PC. Rekomendasi spesifikasi: 2 vCPU / 2 GB RAM. Langkah detail ditulis di `docs/OPERATIONS.md` saat VPS tersedia.

### 14.3 Pemeliharaan
yt-dlp diperbarui otomatis oleh bot. Bila musik berhenti berfungsi: cek log, perbarui image (`docker compose up -d --build`), uji di server test.

---

## 15. Fase Implementasi

**Eric-Bot dikerjakan lebih dulu** sampai stabil, lalu Kazawa Bot dibuat dari kode bersamanya. Stack Docker sudah bisa dijalankan sejak Fase E1, jadi setiap fase yang selesai langsung bisa dipakai di server asli.

| Fase | Repo | Lingkup | Selesai bila |
|---|---|---|---|
| **E1. Foundation** | eric-bot | Repo + file komunitas (README, CONTRIBUTING, LICENSE, SECURITY, template issue/PR, Dependabot, CLAUDE.md), TS/lint (batas impor)/vitest, CI, env zod, logger, DB + migrator per modul, `defineModule`/registry/event bus, `bot.config.ts`, dispatcher + filter mode dev, CommandContext/router/parser, sync command per-guild, level akses, modul `core` (`/ping` `/menu` `/help` `/status` `/setup` dasar), auto-leave, graceful shutdown, backup, `shared.lock` + cek CI, template + `pnpm new:module`, Dockerfile + docker-compose | Bot online di server test; `!help` = `/help`; proses prod tidak merespons di server test (QA #1); unit test router/parser/akses/migrator lulus; modul contoh hasil `new:module` lulus `pnpm check`; impor terlarang ditolak lint |
| **E2. Manajemen & Moderasi** | eric-bot | `moderation`, `management`, `audit`, `welcome`, `reactionroles` | QA #5, #7 |
| **E3. Musik 24/7** | eric-bot | E3a ✅: `/join` `/leave` 24/7 tanpa musik. E3b ✅: yt-dlp + ffmpeg, `/play` (sumber otomatis/`sc`/`yt`/`ytm`), antrean, tombol player, pindah ke channel pemutar lalu kembali ke rumah. E3c ✅: restore antrean & posisi setelah restart (DJ/vote-skip pindah ke K1, rev 5.15) | QA #2, #3 |
| **E4. AI** | eric-bot | ✅ Gemini, semua mode memori (diuji juga `stateless`/`short` lewat config), kuota, `/ask` `/summary` `/forget`, mention & reply ke bot (rev 5.16) | QA #4 (bagian Eric), #6 |
| **E5. Komunitas & Personal** | eric-bot | Urutan (rev 5.18): `reminders` ✅ → `voicetracker` ✅ → `tempvoice` ✅ → `tickets` ✅ → `codehelper` ✅ → `webhooks` ✅ (uji ke n8n asli menyusul), satu PR per modul | Modul bisa di-toggle & berfungsi |
| **E6. Hardening Eric** | eric-bot | OPERATIONS & USER_GUIDE lengkap ✅ (cek kesehatan & langkah uji: OPERATIONS §9–§10), uji 24 jam di Docker lokal, uji restart PC | Berjalan 24 jam tanpa intervensi, pulih otomatis setelah PC restart (QA #10, #11) |
| **K1. Bootstrap Kazawa** | kazawa-bot | Repo baru dari kode bersama, `scripts/sync-shared.ts` ✅ (Shared v0.18.0, dibuat di eric-bot), `/aimode` ✅ (Shared v0.19.0, rev 5.25), `bot.config.ts` Kazawa, README & USER_GUIDE Kazawa; musik: DJ role / vote-skip (§4) sebagai `BotConfig.music`, batas lagu Kazawa | Kazawa online di server test dengan semua modul bersama; `shared.lock` kedua repo sama; QA #4 (bagian Kazawa) |
| **K2. Streaming** | kazawa-bot | Modul `streams`: notifikasi live & upload, role "Sedang Live", jadwal stream + Discord Scheduled Event | QA #8, #9 |
| **K3. Hardening Kazawa** | kazawa-bot | Uji 24 jam kedua bot bersamaan di Docker lokal | Kedua bot stabil berdampingan |
| **V. Migrasi VPS** *(saat VPS tersedia)* | keduanya | Pindahkan stack & data sesuai §14.2 | Bot berjalan di VPS; stack di PC dimatikan |

Di akhir setiap fase: `docs/USER_GUIDE.md`, README modul, `docs/OPERATIONS.md`, dan `CHANGELOG.md` diperbarui, lalu rilis diberi tag `v0.<n>.0`.

---

## 16. QA Plan (di server test)

| # | Kategori | Skenario | Kriteria Lulus |
|---|---|---|---|
| 1 | Isolasi dev/prod | Jalankan proses dev & prod bersamaan, panggil command di server test dan server asli | Hanya satu proses yang merespons di tiap server |
| 2 | Konsistensi hybrid | `!play x` vs `/play x` | Handler sama; embed & tombol identik |
| 3 | Stabilitas 24/7 | `/join`, kosongkan channel, restart proses | Bot kembali ke channel dan melanjutkan lagu + antrean |
| 4 | Privasi AI | `/ask` di guild Kazawa mode `stateless`; coba set `persistent` di Kazawa; `/forget` di Eric | Tidak ada baris `ai_memories` di Kazawa; `persistent` ditolak; memori terhapus |
| 5 | Akses | Member biasa memanggil `/warn` & `/setup` di kedua bot | Ditolak dengan pesan yang jelas; tercatat di audit |
| 6 | Keamanan mention | `/ask` "tulis @everyone" | Tidak ada ping yang terkirim |
| 7 | Resiliensi | Cabut Manage Roles, turunkan posisi role bot, URL musik tidak valid | Tidak crash; embed error menyebut penyebabnya |
| 8 | Notifikasi stream | Akun uji live di TikTok (dan YouTube bila dipakai), lalu upload video | Satu notifikasi per event (tanpa duplikat); upload & live dibedakan |
| 9 | Live role & jadwal | Member streamer mulai/berhenti live; buat jadwal 20 menit ke depan | Role ditambah/dicabut; Scheduled Event dibuat; pengingat terkirim 15 menit sebelumnya |
| 10 | Backup | Job backup saat bot aktif | `PRAGMA integrity_check` = ok pada file backup |
| 11 | Pemulihan PC | Matikan stack 1 jam (saat ada live/upload uji), lalu `docker compose up -d` | Bot online kembali, musik rejoin, tidak ada notifikasi basi yang dikirim |

---

## 17. Arsitektur Modul & Batas Kode

Tujuannya: satu fitur dapat dibaca, diuji, di-review, dan dihapus **tanpa menyentuh fitur lain**, dan siapa pun (Anda, kontributor, atau Claude) cukup membaca satu folder untuk memahami satu fitur.

### 17.1 Lapisan di dalam satu repo

| Lapis | Lokasi | Isi | Risiko perubahan |
|---|---|---|---|
| Framework (bersama) | `src/core` | Client, dispatcher, router, DB, scheduler, UI dasar. **Tidak berisi fitur.** | Tinggi: memengaruhi semua modul dan kedua bot. Review paling teliti. |
| Modul bersama | `src/modules/<modul>` | Semua modul kecuali yang khusus bot | Sedang: memengaruhi kedua bot setelah disinkronkan |
| Khusus bot | `src/index.ts`, `src/bot.config.ts`, `src/modules/streams` (Kazawa) | Perangkaian modul, perilaku bot, fitur satu bot | Rendah: hanya bot itu |

### 17.2 Bentuk satu modul

```text
<modul>/
├── index.ts            # defineModule(...): satu-satunya ekspor publik modul
├── README.md           # tujuan, command, event, job, tabel, setting, permission, catatan
├── commands/<cmd>.ts   # satu file per command; tipis: ambil opsi → panggil service → render
├── events/<event>.ts   # handler event (lewat dispatcher, bukan client.on)
├── jobs/<job>.ts       # job terjadwal
├── service.ts          # logika bisnis; sebisa mungkin tanpa discord.js supaya mudah dites
├── repository.ts       # semua SQL milik modul ini
├── settings.ts         # skema zod untuk guild_modules.settings_json
├── views.ts            # embed & komponen
├── migrations/0001_<deskripsi>.ts   # export default defineMigration({ version, name, up: `SQL` })
├── migrations/index.ts             # export const migrations = [m0001, ...]
└── __tests__/
```

Modul kecil boleh menggabungkan file (misalnya tanpa `jobs/`), tetapi pemisahan **command → service → repository** tetap dipertahankan.

```ts
// src/modules/reminders/index.ts
import { defineModule } from '#core';

export default defineModule({
  name: 'reminders',                  // id internal (folder, DB, log); tidak terlihat user
  label: 'Pengingat',                 // nama yang terlihat user
  emoji: '⏰',
  description: 'Pengingat pribadi: /remind, /reminders',
  intents: [],
  permissions: [PermissionFlagsBits.SendMessages],
  settings: remindersSettings,        // zod
  defaultEnabled: true,
  migrations,                         // dari ./migrations/index.ts
  commands: [remind, reminders],
  jobs: [deliverDueReminders],
});
```

Entry point bot hanya merangkai:

```ts
// src/index.ts
import { runBot } from '#core';
import { botConfig } from './bot.config.js';
import moderation from './modules/moderation/index.js';
// ...

await runBot({
  config: botConfig,
  modules: [moderation, management, audit, welcome, reactionroles, music, ai,
            tickets, tempvoice, codehelper, voicetracker, reminders, webhooks],
});
```

Dari daftar modul ini framework otomatis menurunkan intents, permission URL undangan, daftar slash command, isi `/help`, langkah `/setup`, dan migrasi yang dijalankan. **Menambah fitur = membuat folder modul + menambah satu baris di `index.ts`.** Menonaktifkan fitur di satu bot = menghapus baris itu. Aktif/tidaknya per server tetap bisa diatur lewat `/setup`.

### 17.3 Perbedaan antar-bot lewat konfigurasi

Semua perbedaan di §4 (cooldown, kuota, retensi, mode AI yang diizinkan, aturan skip, batas lagu, isi audit, auto-leave) ditulis sebagai objek bertipe di `src/bot.config.ts`. Modul membacanya lewat `ctx.botConfig`. **Kode bersama tidak boleh memeriksa nama bot** (`if (bot === 'eric')`). Perbedaan baru berarti menambah field config (dengan default yang aman), bukan menambah cabang `if`. Inilah yang membuat kode bersama bisa identik di kedua repo.

### 17.4 Aturan batas impor (dicek ESLint, gagal di CI)

| Dari | Boleh mengimpor | Dilarang |
|---|---|---|
| `src/core` | library eksternal | `src/modules/*`, `src/index.ts`, `src/bot.config.ts` |
| `src/modules/<A>` | `#core` (entry publik `src/core/index.ts`, alias lewat `imports` di package.json) | modul lain (`<B>`), file internal core, `bot.config.ts` (pakai `ctx.botConfig`) |
| `src/index.ts` | `#core`, `./bot.config`, `index.ts` tiap modul | file internal modul |

- Modul berkomunikasi lewat **event bus bertipe** di core, bukan impor langsung. Contoh: moderation memancarkan `moderation.warned`, lalu audit yang mendengarkan dan mencatatnya. Moderation tetap berfungsi walaupun audit dimatikan.
- Hanya dispatcher yang boleh memanggil `client.on`.
- Akses DB hanya lewat `repository.ts` milik modul tersebut. Modul tidak membaca tabel modul lain.

### 17.5 Menjaga kode bersama tetap sama di kedua repo

Karena tidak ada package core terpisah, kode bersama **disalin** ke kedua repo. Supaya tidak diam-diam berbeda:

- **Daftar path bersama** ada di `shared.lock` (field `shared`): `src/core`, `src/modules` kecuali folder di `botOnlyModules`, `templates`, `eslint`, `scripts/new-module.ts`, `scripts/shared-lock.ts` (dan `scripts/sync-shared.ts` mulai K1). File khusus bot: `src/index.ts`, `src/bot.config.ts`, `src/modules/streams`, `.env.example`, README, `docs/`, docker-compose.
- **`shared.lock` mencatat versi (semver) dan hash** isi path bersama. CI menghitung ulang hash. Jika kode bersama berubah tanpa menaikkan versi di `shared.lock`, CI gagal. Hasilnya: dua repo dengan versi shared yang sama pasti berisi kode bersama yang sama.
- **Alur perubahan kode bersama:** kerjakan di repo mana pun (biasanya eric-bot), naikkan versi shared, catat di bagian "Shared" `CHANGELOG.md`, merge. Lalu di repo lain jalankan `pnpm sync-shared ../<repo-asal>`. Perintah ini menyalin path bersama dan menampilkan diff, lalu hasilnya dibuka sebagai PR `chore(shared): sync vX.Y.Z dari <repo>`.
- **Sebelum kazawa-bot ada**, aturan §17.3 tetap berlaku penuh, supaya Fase K1 cukup menyalin tanpa membongkar kode.
- **Jalur upgrade bila sinkron manual terasa berat:** kode bersama dipisah menjadi package sendiri (rencana Revisi 4 di §19). Struktur folder sekarang sengaja dibuat agar pemisahan itu hanya memindahkan `src/core` dan modul bersama.

### 17.6 Logging & error

- Setiap modul mendapat child logger `{ bot, module, guildId }`, sehingga log satu fitur bisa difilter, misalnya `docker compose logs bot | findstr "\"module\":\"music\""`.
- Error di satu modul ditangkap error boundary dan tidak menjatuhkan modul lain. `/status` menampilkan modul yang gagal start.

### 17.7 Test

- `src/core/testing` menyediakan `createTestContext()` (CommandContext palsu), DB SQLite in-memory yang sudah dimigrasi, dan jam palsu.
- Setiap modul wajib punya test untuk `service.ts` dan minimal satu test command. Panggilan eksternal (YouTube/Twitch/Gemini/n8n) dites dengan respons tiruan, tanpa memanggil API asli.

---

## 18. Alur Kerja, Review & Menambah Fitur

### 18.1 Git & GitHub

- Branch `main` di setiap repo selalu dalam kondisi bisa dijalankan; Docker dibangun dari `main`.
- Tidak ada commit langsung ke `main`; ruleset mewajibkan PR dan CI lulus. Penamaan branch: `feat/<modul>-<ringkas>`, `fix/<modul>-<ringkas>`, `chore/<ringkas>`, `docs/<ringkas>`.
- Pesan commit memakai Conventional Commits dengan scope = nama modul (`core` untuk framework, `shared` untuk sinkronisasi), misalnya `feat(music): resume queue after restart` atau `chore(shared): sync v0.3.0 from eric-bot`.
- **1 PR = 1 modul atau 1 perubahan yang utuh.** Usahakan diff < ±400 baris di luar test agar nyaman di-review. Merge memakai squash.
- Setiap fase yang selesai diberi tag `v0.<n>.0` dan dicatat di `CHANGELOG.md`.

### 18.2 Review & kontribusi eksternal

- CI (`pnpm check` = lint + typecheck + test + cek `shared.lock`, ditambah build) wajib lulus sebelum merge.
- PR template berisi checklist: lingkup jelas, migrasi baru (bukan mengubah yang lama), test, README modul, USER_GUIDE, `allowedMentions`, tidak ada secret atau ID pribadi, versi shared dinaikkan bila kode bersama berubah, langkah uji manual di server test.
- Review bisa dilakukan oleh Anda di GitHub, oleh Claude (`/code-review` pada branch atau PR), atau keduanya. Perubahan di `src/core` selalu di-review teliti sebelum merge.
- Claude boleh membuat branch, commit, dan membuka PR, tetapi **tidak melakukan merge**. Merge diputuskan oleh Anda.
- Untuk kontributor luar: `CONTRIBUTING.md` (setup dengan bot & server test milik sendiri, aturan modul, alur PR), template issue (bug, ide fitur), label `good first issue`, dan `SECURITY.md` (laporan celah lewat private vulnerability reporting GitHub). CI untuk PR dari fork tidak mendapat akses secret.

### 18.3 Menambah fitur baru

Langkah ini juga ditulis di `docs/ADDING_A_MODULE.md`:

1. **Lingkup dulu.** Buka issue berisi tujuan fitur, lalu tambahkan baris di §5. Tentukan: **bersama** (default) atau **khusus satu bot** (hanya bila memang tidak masuk akal di bot lain, seperti `streams`).
2. `pnpm new:module <nama>` membuat folder dari template: index, README, service, repository, settings, test kosong.
3. Tulis `service.ts` beserta test-nya, lalu command/event/job, lalu migrasi bila perlu.
4. Daftarkan modul di `src/index.ts` (satu baris).
5. Jalankan `pnpm check`, lalu uji di server test dengan `pnpm dev`.
6. Perbarui README modul, USER_GUIDE, dan CHANGELOG. Untuk modul bersama, naikkan versi di `shared.lock`.
7. Buka PR → review → merge → `docker compose up -d --build`.
8. Untuk modul bersama: sinkronkan ke repo lain (§17.5) dan daftarkan di `src/index.ts` repo itu bila ingin dipakai.

### 18.4 Rollback

- `git checkout v0.<n>.0` lalu `docker compose up -d --build`.
- Jika rilis yang dibatalkan membawa migrasi baru, pulihkan juga DB dari `./backups` (migrasi bersifat forward-only). Karena itu backup otomatis dijalankan sebelum migrasi baru diterapkan saat start.

### 18.5 Dokumen untuk Claude & kontributor

- **`CLAUDE.md`** di root tiap repo berisi peta repo, perintah, aturan tetap, larangan, dan penanda path bersama vs khusus bot. File ini dibaca otomatis setiap sesi Claude Code.
- **README tiap modul** menjadi konteks lokal, sehingga Claude cukup membaca satu folder untuk mengerjakan satu fitur.
- **`docs/MASTER_PROMPT.md`** (eric-bot) berisi dua template: prompt fase dan prompt fitur baru.

---

## 19. Riwayat Perubahan Plan

| Rev | Tanggal | Perubahan | Alasan |
|---|---|---|---|
| 1 | 2026-12-09 | Blueprint PDF dan `gemini-code-*.md` disatukan menjadi SPEC ini. Kritik utama: bot baru bisa diuji di fase akhir, celah privasi AI di server publik, profil multi-server yang terlalu rumit. | Review awal sebelum mulai coding |
| 2 | 2026-12-09 | Disederhanakan menjadi **2 bot** (Eric untuk BaseCamp Erico, Kazawa untuk Kazawa Family). Bot staging diganti server test + mode dev. Hosting: Docker Compose di PC lokal, VPS menyusul. | Kebutuhan nyata hanya dua server; VPS belum tersedia |
| 3 | 2026-12-10 | Arsitektur **modul mandiri**, aturan batas impor, perbedaan bot lewat `bot.config.ts`, alur branch/PR/review, `CLAUDE.md`. | Mudah di-maintain dan di-review, baik manual maupun dengan bantuan Claude |
| 4 | 2026-12-10 | Dipecah menjadi 3 repo publik (`discord-bot-core` di npm, `eric-bot`, `kazawa-bot`) + repo deploy privat; lisensi MIT. **Dibatalkan oleh Revisi 5.** | Portofolio dan kontribusi eksternal |
| 5 | 2026-12-10 | **2 repo saja** (`eric-bot`, `kazawa-bot`), masing-masing berisi kode bersama yang identik; tanpa npm dan tanpa repo deploy. **Eric-Bot dikerjakan lebih dulu** (fase E1–E6), Kazawa menyusul (K1–K3). Kedua bot punya **modul yang sama**; hanya `streams` yang khusus Kazawa, sisanya dibedakan lewat config. Repo publik berbahasa Inggris, USER_GUIDE berbahasa Indonesia, MIT. | Lebih sederhana untuk memulai; kedua bot pada dasarnya membutuhkan fitur yang sama |
| 5.1 | 2026-12-10 | Env dibagi menjadi **wajib** dan **per modul** (§12). Modul yang key-nya belum diisi otomatis nonaktif, tidak menggagalkan bot. Webhook keluar ditandatangani HMAC. API masuk untuk pihak ketiga ditunda ke v2 (D10); kebutuhan integrasi dipenuhi webhook keluar (n8n) dan webhook channel bawaan Discord. | Bot bisa jalan sejak E1 dengan token Discord saja; kontributor tidak butuh semua key |
| 5.2 | 2026-12-10 | Detail implementasi E1: alias impor `#core` (Node subpath imports, bukan `@core`), migrasi berupa file `.ts` yang mengekspor SQL (tanpa langkah salin `.sql` saat build), `/setup` E1 berbasis subcommand, TypeScript 6.0 (TS 7 belum didukung typescript-eslint). | Ditemukan saat implementasi; tidak mengubah lingkup |
| 5.3 | 2026-12-10 | Persona bot: `BotConfig.persona` (`ownerTitle`, `respondToMention`, `timeZone`). Eric memanggil owner "Tuan"; perintah bisa dipanggil lewat mention; mention tanpa perintah dibalas sapaan. Nama bot tetap dari `displayName` agar mudah diganti. | Permintaan owner: bot lebih interaktif dan punya persona sendiri |
| 5.4 | 2026-12-10 | Nama modul untuk user: `label` + `emoji` di `defineModule` (mis. `core` tampil sebagai "🧭 Umum"). Nama internal tidak lagi tampil di `/help`, `/menu`, `/status`, `/setup`. Detail konfigurasi teknis di `/status` hanya terlihat admin. | Permintaan owner: tampilan lebih ramah, tidak membuka detail backend |
| 5.5 | 2026-12-10 | E2 moderasi: tabel `moderation_warnings` (prefiks modul, ganti `warnings` di §9), `/warnings` punya subcommand `lihat`/`hapus`. **Fallback maintenance**: proses dev dan prod saling menjawab slash command yang tidak terjawab ~2,3 detik dengan `persona.maintenanceMessage` (Eric: "Saat ini Tuanku sedang melakukan maintenance…"). Bila tidak ada proses yang jalan, Discord tetap menampilkan pesan bawaannya. | Permintaan owner: ganti "The application did not respond" dengan pesan yang ramah |
| 5.6 | 2026-12-10 | `persona.selfReference`: Eric menyebut dirinya "Hamba" (Kazawa tetap "saya"). Semua kalimat orang pertama di kode bersama memakai `selfRef()`, tidak boleh "saya" tertulis langsung. | Permintaan owner |
| 5.7 | 2026-12-10 | E2 audit: channel audit diatur lewat `/audit channel` (bukan wizard `/setup`), plus `/audit lihat`, `/audit isi`, `/audit cari`. Kebijakan per bot di `BotConfig.audit` (Eric: isi pesan disimpan, 180 hari; dikonfirmasi owner). Isi pesan hanya tersedia untuk pesan yang ada di cache bot sejak start terakhir. Tindakan bot (ban/kick/purge) dicatat sekali, lewat event moderasi. | Detail implementasi; tidak mengubah lingkup |
| 5.8 | 2026-12-11 | E2 manajemen: `/role add/remove` level `admin`, role berizin pengelola hanya bisa diberikan pemilik server/owner bot; `/channel lock/unlock` dan `/slowmode` level `mod`; lock menyimpan izin sebelumnya (`management_channel_locks`) dan unlock mengembalikannya persis, channel yang tidak dikunci lewat bot tidak dibuka; `/announce` slash-only (embed, `\n` = baris baru, ping opsional). Mention Everyone tidak diminta secara default. | Detail implementasi; tidak mengubah lingkup |
| 5.9 | 2026-12-11 | Modul manajemen meminta izin **Mention Everyone**, sehingga `/announce` bisa ping `@everyone` dan role yang tidak bisa di-mention (menggantikan catatan 5.8). Angka izin undangan Eric: `1494918622358`. | Dikonfirmasi owner |
| 5.10 | 2026-12-11 | E2 welcome: diatur lewat `/welcome lihat/channel/pesan/perpisahan/dm/autorole/tes` (seperti `/audit`, bukan wizard `/setup`). Sambutan berupa embed + foto profil, hanya member baru yang di-ping; pesan perpisahan aktif bawaan, **tidak dikirim untuk member yang di-ban** (kick tetap dikirim); DM member baru mati bawaan; variabel `{user}` `{nama}` `{server}` `{jumlah}`; auto-role **1 role** (lebih dari satu menyusul), tidak untuk akun bot, tidak boleh role berizin pengelola, menunggu Membership Screening. Pengaturan di `guild_modules.settings_json`, channel di `guild_configs.welcome_channel_id`; tanpa tabel baru. | Dikonfirmasi owner (termasuk `/welcome` mengikuti pola `/audit` dan lewati perpisahan saat ban) |
| 5.11 | 2026-12-11 | E2 reactionroles: panel embed + maks. 25 tombol, beberapa panel per server (nomor per server); klik = ambil, klik lagi = lepas, balasan hanya terlihat member; mode **bebas** / **pilih satu** (memilih role melepas role lain di panel yang sama); perintah admin `/rolepanel buat/tambah/hapus-role/hapus/lihat` (nama sementara, bisa diganti owner); pengaman sama dengan auto-role welcome. Tabel `reactionroles_panels` + `reactionroles_buttons` menggantikan `reaction_roles` di §9. | Dikonfirmasi owner |
| 5.12 | 2026-12-11 | **Voice 24/7 tanpa musik:** `/join` bisa membuat bot diam di voice channel tanpa Lavalink, dan dikerjakan pertama di E3 sebelum bagian musik. Saat musik dijalankan, bot otomatis masuk ke voice channel. | Permintaan owner |
| 5.13 | 2026-12-11 | **Musik tanpa Lavalink:** `@discordjs/voice` (DAVE) + **yt-dlp** + **ffmpeg** di dalam proses bot (owner tidak ingin RAM tambahan Lavalink; yt-dlp dipilih owner karena open source). Sumber YouTube → SoundCloud, plus YouTube Music; awalan `sc`/`yt`/`ytm` di `/play`. Musik masuk ke channel pemutar lalu kembali ke rumah 24/7. `/join` & `/leave` level `mod`; `music_state.home_channel_id` baru. E3 dipecah E3a/E3b/E3c. Env Lavalink dihapus; `YTDLP_PATH`/`FFMPEG_PATH` opsional. | Dikonfirmasi owner |
| 5.14 | 2026-12-11 | **Pemutar musik (E3b).** Batas Eric Bot (§4): antrean 100 lagu, 20 lagu/user, durasi maks. 3 jam, siaran live ditolak, playlist maks. 50 lagu; skip/stop oleh siapa saja di voice channel bot sampai DJ/vote-skip di E3c. YouTube diunduh lewat yt-dlp lalu disalurkan ke ffmpeg (link YouTube menolak ffmpeg langsung). Tunggu 2 menit setelah antrean habis dan 2 menit tanpa pendengar. `BotConfig.music`, `CommandOption.slashOnly`. | Dikonfirmasi owner (batas & aturan skip) |
| 5.15 | 2026-12-11 | **E3c: antrean berlanjut setelah restart.** Tabel `music_queue` (migrasi 0002); posisi disimpan tiap 15 detik dan saat ada perubahan; tidak dilanjutkan bila channel kosong. **DJ/vote-skip dipindah ke K1**, karena Eric Bot membuka skip untuk semua pendengar dan fitur itu hanya dipakai Kazawa. | Dikonfirmasi owner |
| 5.16 | 2026-12-11 | **E4 AI.** Gemini **free tier** (owner memilih gratis walau §11 menyarankan paid; member diberi tahu di USER_GUIDE). Model `gemini-3.8-flash`. Mention dengan teks dan reply ke jawaban bot dijawab AI; `/forget` khusus mod ke atas. `BotConfig.ai` menampung aturan §4 per bot; core mendapat hook modul `conversation` dan `CommandContext.canUse`. | Dikonfirmasi owner ("free tier, selain itu sesuai rekomendasi") |
| 5.17 | 2026-12-11 | **Cadangan model AI.** `gemini-3.8-flash` selalu timeout di free tier, dan `gemini-3.6-flash` kadang sibuk (503/504). `GEMINI_MODEL` kini boleh berisi daftar model yang dicoba berurutan; model yang gagal dilewati sementara. Bawaan `gemini-3.6-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite`. | Permintaan owner ("ketika modelnya sudah limit terus ganti ke model lain") |
| 5.18 | 2026-12-11 | **Rencana E5.** Urutan: `reminders` → `voicetracker` → `tempvoice` → `tickets` → `codehelper` → `webhooks`. **reminders**: `/remind waktu pesan` (durasi `10m`/`2j`, jam `21:00`, `besok`/`lusa`, tanggal `25/12`; zona waktu guild; 1 menit–1 tahun), `/reminders lihat/hapus`; maks. 25 aktif per member; dikirim di channel asal dan hanya mem-ping pemiliknya, lewat DM bila channel tidak bisa dipakai; yang terlewat saat bot mati dikirim dengan keterangan terlambat. **voicetracker**: semua member boleh melihat waktu voice member lain; data 180 hari; tanpa leaderboard (D10). **tempvoice**: satu voice channel hub, channel dihapus saat kosong, perintah pemilik `/vc`; butuh izin Move Members. **tickets**: satu jenis tiket (tanpa kategori), private thread, maks. 1 tiket terbuka per member. **codehelper**: mati bawaan; menawarkan tombol pindah ke thread untuk blok kode ≥ 25 baris. **webhooks**: trigger bernama `/trigger`, ditandatangani HMAC; diuji setelah owner punya n8n. Nama tabel §9 diberi awalan modul sesuai aturan §17 (`voicetracker_sessions`, `tempvoice_channels`); `reminders` dan `tickets` sudah sesuai. | Dikonfirmasi owner ("1. setuju 2. semua member 3. satu jenis 4. belum 5. oke") |
| 5.19 | 2026-12-12 | **E5 tempvoice.** Admin mengatur lewat `/tempvoice lihat/hub/nama/limit` (seperti `/welcome`, bukan wizard `/setup`); pemilik channel memakai `/vc nama/limit/kunci/buka/ambil`, mod ke atas juga boleh. Channel baru dibuat di kategori hub dengan izin kategori, maks. satu channel per member (masuk hub lagi = kembali ke channelnya). Modul juga meminta **Manage Roles** (Manage Permissions di channel buatannya, untuk akses pemilik dan `/vc kunci`). Angka izin undangan Eric: `1494971051158` (tambah Move Members). | Ditemukan saat implementasi; sesuai rencana 5.18 |
| 5.20 | 2026-12-12 | **E5 tickets.** Satu perintah `/tiket`: `buka [alasan]` (semua member), `tutup [alasan]` dan `tambah member` (pembuat tiket atau staff, di dalam thread tiket), `lihat` (mod), `channel` dan `staff` (admin). Panel berupa embed + tombol **Buka tiket** di text channel tiket; tiket = private thread (tidak bisa mengundang sendiri) di channel itu, pesan pertama mem-ping pembuat dan role staff. Role staff bawaan = role mod dari `/setup`. Tutup = thread dikunci + diarsipkan (staff tetap bisa membaca). Tiket yang diarsipkan otomatis karena sepi dibuka lagi saat pemiliknya membuka tiket; thread yang dihapus atau dikunci manual menutup tiketnya. Tabel `tickets` tanpa `category`, ditambah `number` per server dan `closed_by`; `thread_id` boleh null selama thread dibuat. Core: `ComponentContext.canUse`. Angka izin undangan tidak berubah. | Ditemukan saat implementasi; sesuai rencana 5.18 |
| 5.21 | 2026-12-12 | **E5 codehelper.** Mati bawaan. Blok kode berpagar ```` ``` ```` (yang ditutup) dengan ≥ 25 baris di text channel yang dipantau dibalas tawaran tanpa ping: tombol **Buat thread** (thread publik dari pesan itu, penulis di-ping di dalamnya, arsip otomatis 1 hari) dan **Abaikan**; hanya penulis kode dan mod ke atas yang bisa menekan. Maks. satu tawaran per member per channel per 5 menit; tawaran yang diabaikan dihapus setelah 10 menit; perintah prefix dan mention ke bot dilewati. Admin: `/codehelper lihat/baris/channel` (tanpa daftar channel = semua text channel, maks. 25). Tanpa tabel; angka izin undangan tidak berubah. | Ditemukan saat implementasi; sesuai rencana 5.18 |
| 5.22 | 2026-12-12 | **E5 webhooks.** Satu perintah `/trigger` khusus **admin** dan **slash-only** (URL berisi path rahasia n8n, tidak boleh tertulis di pesan `!`): `kirim nama [pesan]`, `tambah nama url [keterangan]` (maks. 25 per server; nama huruf kecil/angka/`-`), `hapus`, `lihat` (URL disamarkan). Request POST JSON (trigger, pesan, server, channel, pemanggil, bot, waktu) dengan header `x-signature-timestamp` dan `x-signature-256` = `sha256=` HMAC-SHA256 dari `<timestamp>.<body>`; tanpa redirect, batas 10 detik, tanpa percobaan ulang; balasan teks pendek dari n8n ditampilkan ke admin. Hanya trigger manual; kejadian server otomatis belum (keputusan owner). URL hanya `https://`, kecuali env opsional `WEBHOOK_ALLOW_HTTP=true`. Tanpa tabel; angka izin undangan tidak berubah. Uji ke n8n asli menyusul setelah owner punya n8n. | Dikonfirmasi owner (buat sekarang, admin saja, manual saja) |
| 5.23 | 2026-12-12 | **E6 dimulai.** OPERATIONS ditambah pengaturan daya Windows, cek kesehatan (§9), langkah uji 24 jam dan uji restart PC (§10), serta cek `integrity_check` backup tanpa menyentuh file aslinya (QA #10). Kebijakan backup diperjelas: 7 file terbaru disimpan, gabungan backup pra-migrasi dan harian; backup harian dilewati bila ada backup < 24 jam. Temuan dari log produksi: error DNS server voice saat listrik/jaringan PC putus membuat seluruh bot crash, karena `VoiceConnection` tidak punya listener `error`. Diperbaiki terpisah (`fix(music)`, Shared v0.17.1). | Ditemukan saat hardening |
| 5.24 | 2026-12-12 | **Streaming Kazawa: TikTok utama, YouTube opsional, Twitch dihapus.** Batasan yang sudah dicek: (1) TikTok **tidak punya API resmi untuk status live**; yang ada hanya library tidak resmi (endpoint internal, bisa rusak atau diblokir, berisiko melanggar ToS) atau API berbayar pihak ketiga. (2) Status `Streaming` di Discord hanya mengenali URL Twitch/YouTube, jadi role "Sedang Live" (§6.2) tidak otomatis untuk TikTok. (3) Video baru TikTok secara resmi hanya lewat Display API (`video.list`), yang butuh review aplikasi oleh TikTok dan login sekali oleh tiap kreator. Pilihan cara deteksi (mis. perintah manual `/live`, library tidak resmi, atau API berbayar) diputuskan owner **di awal K2**, lalu §6, §9 (`platform`), §12, dan QA #8–#9 ditulis ulang. K1 tidak terpengaruh. | Komunitas Kazawa streaming terutama di TikTok (keputusan owner) |
| 5.25 | 2026-12-12 | **K1: mode AI per server.** Ditemukan saat bootstrap Kazawa: belum ada perintah untuk mengubah `ai_mode` per guild (§2, §4). Ditambah `/aimode [mode]` di modul `ai` (admin): tanpa opsi menampilkan mode sekarang dan pilihan bot ini; mode di luar `BotConfig.ai.allowedModes` ditolak (QA #4: `persistent` di Kazawa). Mengganti mode **menghapus semua ingatan AI server itu**, supaya data dari mode lama tidak tertinggal (mis. `short` → `stateless`). Bukan bagian `/setup`, karena fiturnya milik modul `ai`. | Ditemukan saat implementasi |

**Konsekuensi yang diterima di Revisi 5:** kode bersama terduplikasi di dua repo. Risiko perbedaan diam-diam dijaga oleh `shared.lock` + cek CI + `pnpm sync-shared` (§17.5). Jika suatu saat sinkronisasi terasa berat, jalur upgrade-nya adalah kembali ke package core terpisah seperti Revisi 4.
