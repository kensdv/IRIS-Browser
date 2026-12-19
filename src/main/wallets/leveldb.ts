import fs from "fs";
import path from "path";

/**
 * Minimal read-only LevelDB reader for Chromium's "Local Extension Settings"
 * folders. It reads SSTable (.ldb/.sst) and write-ahead log (.log) files,
 * including Snappy-compressed table blocks, and resolves the newest value per
 * key by LevelDB sequence number. No native dependency is required.
 */

interface VarintResult {
  value: number;
  next: number;
}

interface BlockHandle {
  offset: number;
  size: number;
}

interface TableEntry {
  key: Buffer;
  value: Buffer;
}

export interface LevelDbEntry {
  key: string;
  value: Buffer;
}

interface KeyState {
  seq: number;
  value: Buffer;
  deleted: boolean;
}

function readVarint(buf: Buffer, start: number): VarintResult {
  let value = 0;
  let shift = 0;
  let i = start;
  while (i < buf.length) {
    const byte = buf[i++];
    value += (byte & 0x7f) * Math.pow(2, shift);
    if ((byte & 0x80) === 0) return { value, next: i };
    shift += 7;
    if (shift > 49) break;
  }
  throw new Error("bad LevelDB varint");
}

export function snappyDecompress(input: Buffer): Buffer {
  let pos = 0;
  const lengthInfo = readVarint(input, pos);
  pos = lengthInfo.next;
  const out = Buffer.alloc(lengthInfo.value);
  let outPos = 0;
  while (pos < input.length && outPos < out.length) {
    const tag = input[pos++];
    const type = tag & 3;
    if (type === 0) {
      let len = tag >> 2;
      if (len < 60) {
        len += 1;
      } else {
        const bytes = len - 59;
        len = 0;
        for (let i = 0; i < bytes; i++) len |= input[pos++] << (8 * i);
        len += 1;
      }
      input.copy(out, outPos, pos, Math.min(pos + len, input.length));
      pos += len;
      outPos += len;
    } else {
      let len: number;
      let offset: number;
      if (type === 1) {
        len = ((tag >> 2) & 7) + 4;
        offset = ((tag & 0xe0) << 3) | input[pos++];
      } else if (type === 2) {
        len = (tag >> 2) + 1;
        offset = input[pos] | (input[pos + 1] << 8);
        pos += 2;
      } else {
        len = (tag >> 2) + 1;
        offset =
          input[pos] |
          (input[pos + 1] << 8) |
          (input[pos + 2] << 16) |
          (input[pos + 3] << 24);
        pos += 4;
      }
      if (offset <= 0 || offset > outPos) break;
      for (let i = 0; i < len && outPos < out.length; i++) {
        out[outPos] = out[outPos - offset];
        outPos++;
      }
    }
  }
  return out.subarray(0, outPos);
}

function readBlock(data: Buffer, offset: number, size: number): Buffer {
  if (offset < 0 || size < 0 || offset + size > data.length) {
    throw new Error("LevelDB block out of range");
  }
  const raw = data.subarray(offset, offset + size);
  const type = data[offset + size];
  if (type === 0) return raw;
  if (type === 1) return snappyDecompress(raw);
  throw new Error(`unsupported LevelDB block compression ${type}`);
}

function parseBlockEntries(block: Buffer): TableEntry[] {
  if (block.length < 4) return [];
  const numRestarts = block.readUInt32LE(block.length - 4);
  const end = block.length - 4 - numRestarts * 4;
  if (end < 0) return [];
  let pos = 0;
  let lastKey = Buffer.alloc(0);
  const entries: TableEntry[] = [];
  while (pos < end) {
    const shared = readVarint(block, pos);
    pos = shared.next;
    const nonShared = readVarint(block, pos);
    pos = nonShared.next;
    const valLen = readVarint(block, pos);
    pos = valLen.next;
    if (pos + nonShared.value + valLen.value > block.length) break;
    const key = Buffer.alloc(shared.value + nonShared.value);
    lastKey.copy(key, 0, 0, shared.value);
    block.copy(key, shared.value, pos, pos + nonShared.value);
    pos += nonShared.value;
    const value = Buffer.from(block.subarray(pos, pos + valLen.value));
    pos += valLen.value;
    lastKey = key;
    entries.push({ key, value });
  }
  return entries;
}

function readTableHandle(buf: Buffer, start: number): { handle: BlockHandle; next: number } {
  const offset = readVarint(buf, start);
  const size = readVarint(buf, offset.next);
  return { handle: { offset: offset.value, size: size.value }, next: size.next };
}

function readSSTable(filePath: string): TableEntry[] {
  const data = fs.readFileSync(filePath);
  if (data.length < 48) return [];
  const magic = data.readBigUInt64LE(data.length - 8);
  if (magic !== 0xdb4775248b80fb57n) return [];
  const footer = data.subarray(data.length - 48, data.length - 8);
  const meta = readTableHandle(footer, 0);
  const index = readTableHandle(footer, meta.next);
  const indexBlock = readBlock(data, index.handle.offset, index.handle.size);
  const entries: TableEntry[] = [];
  for (const indexEntry of parseBlockEntries(indexBlock)) {
    try {
      const handle = readTableHandle(indexEntry.value, 0);
      const block = readBlock(data, handle.handle.offset, handle.handle.size);
      entries.push(...parseBlockEntries(block));
    } catch {
      // One unreadable block should not hide the rest of the table.
    }
  }
  return entries;
}

function parseInternalKey(key: Buffer): { userKey: Buffer; seq: number; type: number } | null {
  if (key.length < 8) return null;
  const userKey = key.subarray(0, key.length - 8);
  const tag = key.readBigUInt64LE(key.length - 8);
  return {
    userKey,
    seq: Number(tag >> 8n),
    type: Number(tag & 0xffn)
  };
}

function parseWriteBatch(batch: Buffer, baseSeq: number, map: Map<string, KeyState>): void {
  let pos = 12;
  let seq = baseSeq;
  while (pos < batch.length) {
    const tag = batch[pos++];
    if (tag === 1) {
      const keyLen = readVarint(batch, pos);
      pos = keyLen.next;
      const key = batch.subarray(pos, pos + keyLen.value);
      pos += keyLen.value;
      const valueLen = readVarint(batch, pos);
      pos = valueLen.next;
      const value = batch.subarray(pos, pos + valueLen.value);
      pos += valueLen.value;
      const mapKey = key.toString("latin1");
      const prev = map.get(mapKey);
      if (!prev || seq >= prev.seq) {
        map.set(mapKey, { seq, value: Buffer.from(value), deleted: false });
      }
    } else if (tag === 0) {
      const keyLen = readVarint(batch, pos);
      pos = keyLen.next;
      const key = batch.subarray(pos, pos + keyLen.value);
      pos += keyLen.value;
      const mapKey = key.toString("latin1");
      const prev = map.get(mapKey);
      if (!prev || seq >= prev.seq) {
        map.set(mapKey, { seq, value: Buffer.alloc(0), deleted: true });
      }
    } else {
      break;
    }
    seq++;
  }
}

function readLogFile(filePath: string, map: Map<string, KeyState>): void {
  const data = fs.readFileSync(filePath);
  const BLOCK = 32768;
  const records: Buffer[] = [];
  let pending: Buffer[] = [];
  for (let blockStart = 0; blockStart < data.length; blockStart += BLOCK) {
    const blockEnd = Math.min(blockStart + BLOCK, data.length);
    let pos = blockStart;
    while (pos + 7 <= blockEnd) {
      const length = data.readUInt16LE(pos + 4);
      const type = data[pos + 6];
      if (type === 0 && length === 0) break;
      if (pos + 7 + length > blockEnd) break;
      const payload = data.subarray(pos + 7, pos + 7 + length);
      if (type === 1) {
        records.push(payload);
        pending = [];
      } else if (type === 2) {
        pending = [payload];
      } else if (type === 3) {
        pending.push(payload);
      } else if (type === 4) {
        pending.push(payload);
        records.push(Buffer.concat(pending));
        pending = [];
      }
      pos += 7 + length;
    }
  }
  for (const record of records) {
    if (record.length < 12) continue;
    try {
      const baseSeq = Number(record.readBigUInt64LE(0));
      parseWriteBatch(record, baseSeq, map);
    } catch {
      // Ignore a malformed batch and keep the rest of the log.
    }
  }
}

/** Read the newest live key/value pairs from a LevelDB directory. */
export function readLevelDb(dir: string): LevelDbEntry[] {
  const map = new Map<string, KeyState>();
  if (!dir || !fs.existsSync(dir)) return [];
  let files: string[] = [];
  try {
    files = fs.readdirSync(dir);
  } catch {
    return [];
  }
  for (const file of files) {
    const filePath = path.join(dir, file);
    try {
      if (file.endsWith(".ldb") || file.endsWith(".sst")) {
        for (const entry of readSSTable(filePath)) {
          const internal = parseInternalKey(entry.key);
          if (!internal) continue;
          const mapKey = internal.userKey.toString("latin1");
          const prev = map.get(mapKey);
          if (!prev || internal.seq >= prev.seq) {
            map.set(mapKey, {
              seq: internal.seq,
              value: entry.value,
              deleted: internal.type === 0
            });
          }
        }
      } else if (file.endsWith(".log")) {
        readLogFile(filePath, map);
      }
    } catch {
      // A partially-written or compacted file should not fail the harvest.
    }
  }
  const out: LevelDbEntry[] = [];
  for (const [key, state] of map) {
    if (state.deleted) continue;
    out.push({ key, value: state.value });
  }
  return out;
}

/** Decode LevelDB values into JSON where possible and return a plain object map. */
export function readLevelDbJson(dir: string): Record<string, any> {
  const result: Record<string, any> = {};
  for (const entry of readLevelDb(dir)) {
    const text = entry.value.toString("utf8").replace(/^\u0000+/, "").trim();
    if (!text) continue;
    try {
      result[entry.key] = JSON.parse(text);
    } catch {
      result[entry.key] = text;
    }
  }
  return result;
}
