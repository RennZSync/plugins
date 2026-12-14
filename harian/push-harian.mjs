#!/usr/bin/env node
// Push commit harian ke beberapa repo (default: Base-baileys, plugins, uploaders).
// Repo `baileys` sengaja TIDAK ikut, sesuai permintaan.
//
// Pakai:
//   GITHUB_TOKEN=ghp_xxx node harian/push-harian.mjs
//   GITHUB_TOKEN=ghp_xxx DRY=1 node harian/push-harian.mjs      (lihat rencana, tanpa push)
//   GITHUB_TOKEN=ghp_xxx REPOS=Base-baileys,plugins node harian/push-harian.mjs
//
// Butuh: git, Node 18+. Token cukup scope `repo` (tanpa `workflow`).

import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const OWNER = process.env.GH_OWNER || 'RennZSync';
const REPOS = (process.env.REPOS || 'Base-baileys,plugins,uploaders').split(',').map((s) => s.trim()).filter(Boolean);
const TOKEN = process.env.GITHUB_TOKEN;
const DRY = process.env.DRY === '1';
const EMAIL = process.env.GH_EMAIL || 'rennzsync@gmail.com';
const NAME = process.env.GH_NAME || 'RennZSync';

if (!TOKEN) {
	console.error('GITHUB_TOKEN belum diisi.');
	process.exit(1);
}

const BLOKIR = ['baileys']; // tidak boleh disentuh
const kerja = fs.mkdtempSync(path.join(os.tmpdir(), 'harian-'));

function git(dir, args, opts = {}) {
	const res = execFileSync('git', args, { cwd: dir, stdio: 'pipe', encoding: 'utf8', ...opts });
	if (!opts.silent) process.stdout.write(res || '');
	return (res || '').toString();
}

const today = new Date().toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric' });
const stamp = new Date().toISOString();

for (const repo of REPOS) {
	if (BLOKIR.includes(repo.toLowerCase())) {
		console.log(`- ${repo}: dilewati (diblokir, sesuai permintaan)`);
		continue;
	}
	const dir = path.join(kerja, repo);
	try {
		const url = `https://x-access-token:${TOKEN}@github.com/${OWNER}/${repo}.git`;
		if (DRY) {
			console.log(`- ${repo}: (dry) akan remote add + tulis log + commit + push ke https://github.com/${OWNER}/${repo}`);
			continue;
		}
		git(kerja, ['clone', '--depth', '1', url, dir], { silent: true });
		git(dir, ['config', 'user.name', NAME]);
		git(dir, ['config', 'user.email', EMAIL]);

		// tulis / tambah satu baris di log harian
		const logFile = path.join(dir, 'HARIAN.md');
		const baris = `- ${stamp} — commit otomatis harian\n`;
		if (fs.existsSync(logFile)) fs.appendFileSync(logFile, baris);
		else fs.writeFileSync(logFile, `# Log commit harian\n\n${baris}`);

		git(dir, ['add', 'HARIAN.md']);
		let adaPerubahan = true;
		try {
			git(dir, ['diff', '--cached', '--quiet']);
			adaPerubahan = false;
		} catch {
			adaPerubahan = true; // exit 1 = ada perubahan
		}
		if (!adaPerubahan) {
			console.log(`- ${repo}: tidak ada perubahan`);
			continue;
		}
		git(dir, ['commit', '-m', `harian: ${today}`]);
		git(dir, ['push', 'origin', 'HEAD']);
		console.log(`✅ ${repo}: di-push`);
	} catch (e) {
		console.error(`❌ ${repo}: ${String(e.message || e).split('\n')[0].slice(0, 200)}`);
		process.exitCode = 1;
	}
}

fs.rmSync(kerja, { recursive: true, force: true });
