import type { RuntimeContext } from '../ports/agent.ts';

const marker = '⟦rows ';

function column(values: string[]) {
  const start = Number(values[0]);
  if (
    Number.isSafeInteger(start + values.length) &&
    values.every((v, i) => String(start + i) === v)
  )
    return { start };
  const period = values.indexOf(values[0], 1);
  if (period > 0 && period <= values.length / 2 && values.every((v, i) => v === values[i % period]))
    return { cycle: values.slice(0, period).join(' ') };
  return values.join(' ');
}

function readRow(line: string, parts: string[], cells: string[]) {
  let at = 0;
  for (let n = 0; n < parts.length - 1; n++) {
    if (!line.startsWith(parts[n], at)) return false;
    at += parts[n].length;
    const start = at;
    while (line[at] >= '0' && line[at] <= '9') at++;
    if (start === at) return false;
    cells[n] = line.slice(start, at);
  }
  return line.slice(at) === parts.at(-1);
}

export function packRows(text: string) {
  if (text.length < 12_000 || text.includes(marker)) return;
  const lines = text.split('\n');
  const output: string[] = [];
  let offset = 0;
  for (let i = 0; i < lines.length;) {
    const first = lines[i];
    const start = i++;
    let end = offset + first.length;
    const digits = first.match(/[0-9]+/g);
    let packed: string | undefined;
    if (digits && digits.length <= 32) {
      const parts = first.split(/[0-9]+/);
      const values = digits.map((digit) => [digit]);
      while (i < lines.length && readRow(lines[i], parts, digits)) {
        for (let n = 0; n < digits.length; n++) values[n].push(digits[n]);
        end += 1 + lines[i++].length;
      }
      const count = i - start;
      if (count >= 16) {
        const columns = values.map(column);
        const encoded = marker + JSON.stringify({ offset, count, first, columns }) + '⟧';
        if (encoded.length < end - offset) packed = encoded;
      }
    }
    output.push(packed ?? text.slice(offset, end));
    offset = end + 1;
  }
  if (!output.some((line) => line.trim() && !line.startsWith(marker))) return;
  const packed = output.join('\n');
  return packed.length < text.length * 0.75 ? packed : undefined;
}

async function original(manage: RuntimeContext['manage'], around: string) {
  const result = (await manage('history_search', { around })) as {
    messages?: { id: string; role: string; text: string; shortened: boolean }[];
  };
  const message = result.messages?.find((item) => item.id === around && item.shortened === false);
  if (!message || typeof message.text !== 'string')
    throw new Error('Full history message unavailable.');
  return message;
}

export async function currentReport(context: RuntimeContext) {
  const id = context.currentMessageId;
  if (
    !id ||
    context.promptFrom !== 'owner' ||
    context.background ||
    context.taskContext ||
    context.automatic ||
    context.attachments.length ||
    context.spendingLimitReached
  )
    return;
  const packed = packRows(context.prompt);
  if (!packed) return;
  const source = await original(context.manage, id).catch(() => undefined);
  context.signal.throwIfAborted();
  if (source?.role === 'user' && source.text === context.prompt) return packed;
}

export async function historyPage(
  manage: RuntimeContext['manage'],
  args: Record<string, unknown>,
  fitsOutput?: (text: string) => boolean,
) {
  const { around, offset } = args;
  if (
    typeof around !== 'string' ||
    typeof offset !== 'number' ||
    !Number.isSafeInteger(offset) ||
    offset < 0
  )
    throw new Error(
      'Reading a history page requires a message ID in around and a nonnegative integer offset.',
    );
  const { text, id, role } = await original(manage, around);
  const splitsPair = (at: number) => /[\uDC00-\uDFFF]/.test(text.charAt(at));
  if (offset > text.length || splitsPair(offset))
    throw new Error('The history offset is outside the message or splits a character.');
  const page = (end: number) => ({
    id,
    role,
    offset,
    text: text.slice(offset, end),
    totalLength: text.length,
    nextOffset: end < text.length ? end : null,
  });
  let end = Math.min(text.length, offset + 8000);
  if (splitsPair(end)) end--;
  const full = page(end);
  if (!fitsOutput || fitsOutput(JSON.stringify(full))) return full;
  let low = offset;
  while (low < end) {
    let mid = Math.ceil((low + end) / 2);
    if (splitsPair(mid)) mid++;
    if (fitsOutput(JSON.stringify(page(mid)))) low = mid;
    else {
      end = mid - 1;
      if (splitsPair(end)) end--;
    }
  }
  if (low <= offset)
    throw new Error(
      'Not enough room for a history page. Read it in Codemode or call history_search on its own.',
    );
  return page(low);
}
