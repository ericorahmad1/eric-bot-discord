# MASTER PROMPT — Eric Bot

Dua template: **A** untuk mengerjakan fase dari SPEC §15, **B** untuk menambah atau mengubah fitur setelah fase awal selesai. Setelah Fase 1, aturan tetap di bawah juga tercantum di `CLAUDE.md`, jadi prompt cukup berisi bagian "tugas".

---

## A. Prompt fase

Kamu mengimplementasikan Eric Bot (repo `eric-bot`, kode bersamanya identik dengan `kazawa-bot`) sesuai `docs/SPEC.md` di repo ini. Dokumen itu satu-satunya sumber kebenaran untuk lingkup Eric Bot (Kazawa Bot punya SPEC dan MASTER_PROMPT sendiri di repo kazawa-bot): baca bagian yang relevan sebelum menulis kode, dan jangan menambahkan fitur di luar lingkup fase.

**Kerjakan Fase `<E1…E6 | V>`** sesuai tabel di SPEC §15. Pecah menjadi beberapa PR bila lebih dari satu modul (SPEC §18.1).

## B. Prompt fitur baru

Tambahkan/ubah fitur **`<deskripsi singkat>`** di Eric Bot, sebagai modul **`<bersama | khusus Eric>`**.

1. Usulkan dulu perubahan SPEC Eric (baris di §5 + subbagian singkat) atau isi README modul untuk fitur kecil, lalu tunggu persetujuan. Jangan mengubah SPEC Kazawa kecuali perilaku Kazawa Bot ikut berubah (SPEC §17.5).
2. Ikuti `docs/ADDING_A_MODULE.md`: `pnpm new:module`, service + test, command/event/job, migrasi baru bila perlu, daftarkan di `src/index.ts`. Bila kode bersama berubah, naikkan versi di `shared.lock` dan sinkronkan ke repo lain (SPEC §17.5).
3. Kerjakan di branch `feat/<modul>-<ringkas>`, akhiri dengan `pnpm check` lulus, langkah uji manual di server test, lalu buka PR. Jangan merge.

---

## Aturan tetap

1. Stack: Node.js 24 LTS, TypeScript strict, pnpm, discord.js v14 (cek versi stabil terbaru), better-sqlite3 (WAL), `@discordjs/voice` + yt-dlp + ffmpeg (musik, tanpa Lavalink), `@google/genai`, zod, pino, vitest.
2. Lapisan (SPEC §17.1): framework `src/core` (bersama, tanpa fitur), modul bersama `src/modules/*`, khusus bot hanya `src/index.ts`, `src/bot.config.ts`, dan `src/modules/streams` (Kazawa). Entry point hanya merangkai modul.
3. Setiap fitur adalah modul mandiri dengan bentuk SPEC §17.2 dan didefinisikan lewat `defineModule`. Pisahkan command → service → repository.
4. Patuhi batas impor SPEC §17.4; modul hanya memakai entry publik `@core`. Modul berkomunikasi lewat event bus, tidak saling mengimpor, dan tidak membaca tabel modul lain.
5. Perbedaan antar-bot hanya lewat `bot.config.ts` (SPEC §17.3). Kode bersama tidak boleh memeriksa nama bot, supaya tetap identik di kedua repo.
6. Setiap command adalah satu `BotCommand` yang dijalankan lewat `CommandContext` (SPEC §8.1). Jangan menulis handler terpisah untuk `!` dan `/`.
7. Filter mode dev (SPEC §3) diterapkan di dispatcher pusat. Hanya dispatcher yang boleh memanggil `client.on`.
8. `ai_mode = 'persistent'` hanya boleh di Eric Bot (SPEC §4).
9. Semua balasan memakai `allowedMentions: { parse: [] }` kecuali yang memang dirancang untuk ping (role ping notifikasi stream/jadwal).
10. Skema DB hanya berubah lewat file migrasi baru di folder `migrations/` milik modul (forward-only). Migrasi yang sudah di-merge tidak boleh diubah.
11. Tidak ada secret di kode; semua lewat env yang divalidasi zod (SPEC §12).
12. Git: branch per perubahan, Conventional Commits dengan scope = nama modul, satu PR per modul, versi `shared.lock` dinaikkan setiap kali kode bersama berubah. Claude tidak melakukan merge (SPEC §18).
13. Repo publik (README/kode/komentar berbahasa Inggris, USER_GUIDE berbahasa Indonesia): tidak boleh ada token, guild ID, user ID, atau data pribadi di kode, test, maupun contoh.
14. Setiap PR diakhiri dengan `pnpm check` lulus, README modul + `docs/USER_GUIDE.md` / `docs/OPERATIONS.md` diperbarui, dan langkah uji manual di server test sesuai QA SPEC §16.
15. Jika versi library atau perilaku API Discord/yt-dlp/Gemini/YouTube berbeda dari SPEC, berhenti dan laporkan. Jangan menebak.
