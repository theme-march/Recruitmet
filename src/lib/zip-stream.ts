import { crc32 } from "node:zlib";

/** One ZIP member. A name ending in "/" is an empty folder. `load` runs only when the member is written. */
export type ZipEntry = { name: string; load?: () => Promise<Uint8Array | null> };

/**
 * Builds a ZIP one member at a time, so only one file is in memory however many there are.
 * Stored without compression: scans and photos are already compressed. No ZIP64, so keep archives under 4 GB.
 */
export function zipStream(entries: Iterable<ZipEntry> | AsyncIterable<ZipEntry>): ReadableStream<Uint8Array> {
  async function* generate() {
    const central: Buffer[] = [];
    let offset = 0;
    const now = new Date();
    const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();

    for await (const entry of entries) {
      const data = entry.load ? await entry.load() : new Uint8Array();
      if (!data) continue;
      const name = Buffer.from(entry.name, "utf8");
      const crc = crc32(data);
      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50, 0);
      local.writeUInt16LE(20, 4);
      local.writeUInt16LE(0x0800, 6); // UTF-8 names
      local.writeUInt16LE(time, 10);
      local.writeUInt16LE(date, 12);
      local.writeUInt32LE(crc, 14);
      local.writeUInt32LE(data.byteLength, 18);
      local.writeUInt32LE(data.byteLength, 22);
      local.writeUInt16LE(name.length, 26);

      const record = Buffer.alloc(46);
      record.writeUInt32LE(0x02014b50, 0);
      record.writeUInt16LE(20, 4);
      local.copy(record, 6, 4, 30); // version, flags, method, time, date, crc, sizes, name length
      record.writeUInt32LE(entry.name.endsWith("/") ? 0x10 : 0, 38);
      record.writeUInt32LE(offset, 42);
      central.push(record, name);

      offset += local.length + name.length + data.byteLength;
      yield local;
      yield name;
      if (data.byteLength) yield data;
    }

    const directory = Buffer.concat(central);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(central.length / 2, 8);
    end.writeUInt16LE(central.length / 2, 10);
    end.writeUInt32LE(directory.length, 12);
    end.writeUInt32LE(offset, 16);
    yield directory;
    yield end;
  }

  const chunks = generate();
  return new ReadableStream({
    async pull(controller) {
      const { value, done } = await chunks.next();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    async cancel() {
      await chunks.return(undefined);
    },
  });
}
