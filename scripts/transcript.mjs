#!/usr/bin/env node
// Prints the public transcript of one YouTube video for personal research.
import { chromium } from 'playwright';
import { readSegments } from '../lib/hooks.mjs';

const input = process.argv[2] || '';
const id = input.match(/(?:youtu\.be\/|[?&]v=|\/shorts\/)([\w-]{11})/)?.[1];
if (!id) {
  console.error('Usage: npm run transcript -- "<YouTube video URL>"');
  process.exit(1);
}

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ locale: 'en-US' });
  const segments = await readSegments(page, `https://www.youtube.com/watch?v=${id}`);
  for (const { time, text } of segments) console.log(`${time.trim()}\t${text.replace(/\s+/g, ' ').trim()}`);
} catch {
  console.error('No transcript could be read. The video may not have one, or YouTube changed or blocked the page.');
  process.exitCode = 1;
} finally {
  await browser.close();
}
