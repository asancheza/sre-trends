#!/usr/bin/env node
// Prints the public transcript of one YouTube video for personal research.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { chromium } from 'playwright';
import { readSegments } from '../lib/hooks.mjs';

const input = process.argv[2] || '';
const id = input.match(/(?:youtu\.be\/|[?&]v=|\/shorts\/)([\w-]{11})/)?.[1];
if (!id) {
  console.error('Usage: npm run transcript -- "<YouTube video URL>"');
  process.exit(1);
}

const out = process.argv.indexOf('--out') > 0 ? process.argv[process.argv.indexOf('--out') + 1] : '';
const save = async (result) => {
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, JSON.stringify({ videoId: id, fetchedAt: new Date().toISOString(), ...result }));
};

// Long videos can take much longer to render, especially on CI runners.
async function readTranscript() {
  for (let attempt = 1; ; attempt += 1) {
    const page = await browser.newPage({ locale: 'en-US' });
    try {
      return await readSegments(page, `https://www.youtube.com/watch?v=${id}`, attempt * 3);
    } catch (error) {
      if (attempt === 2) throw error;
    } finally {
      await page.close();
    }
  }
}

const browser = await chromium.launch({ headless: true });
try {
  const segments = (await readTranscript())
    .map(({ time, text }) => ({ time: time.trim(), text: text.replace(/\s+/g, ' ').trim() }));
  if (out) await save({ segments });
  else for (const { time, text } of segments) console.log(`${time}\t${text}`);
} catch {
  const error = 'No transcript could be read. The video may not have one, or YouTube changed or blocked the page.';
  console.error(error);
  if (out) await save({ error });
  else process.exitCode = 1;
} finally {
  await browser.close();
}
