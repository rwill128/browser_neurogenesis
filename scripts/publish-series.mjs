import { link, lstat, unlink } from 'node:fs/promises';

// Publish only complete files and never overwrite a destination. Rotation
// is per invocation and file type. Leave replacements and edited files alone.
export function publishSeries(keep) {
  const owned = [];
  return async (temporary, file) => {
    const { dev, ino, size, mtimeNs } = await lstat(temporary, { bigint: true });
    await link(temporary, file);
    if (!keep) return;
    owned.push({ file, dev, ino, size, mtimeNs });
    while (owned.length > keep) {
      const old = owned.shift();
      const stat = await lstat(old.file, { bigint: true }).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      });
      if (
        stat?.dev === old.dev &&
        stat.ino === old.ino &&
        stat.size === old.size &&
        stat.mtimeNs === old.mtimeNs
      )
        await unlink(old.file);
    }
  };
}
