import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

async function loadAssistantHtml(): Promise<string> {
  const candidates = [
    path.join(process.cwd(), 'public', 'assistant', 'index.html'),
    path.join(process.cwd(), 'apps', 'web', 'public', 'assistant', 'index.html'),
  ];
  for (const candidate of candidates) {
    try {
      return await readFile(candidate, 'utf8');
    } catch {
      // Try next candidate path depending on dev vs standalone server cwd.
    }
  }
  throw new Error('Assistant HTML file not found at public/assistant/index.html');
}

export async function GET() {
  const html = await loadAssistantHtml();
  return new NextResponse(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=300, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
