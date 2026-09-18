import { mkdirSync, readFileSync, writeFileSync, renameSync, openSync, closeSync, fsyncSync, unlinkSync } from 'node:fs';
import { dirname } from 'node:path';
import type { components } from '../../../../contracts/generated/public';

type Dto = components['schemas'];
export interface ProjectRecord { id: string; ownerId: string; title: string; createdAt: string }
export interface ProfileRecord { id: string; ownerId: string; projectId: string; revision: number; analysis: Dto['ProductProfile']['facts']; provenance: Dto['ProductProfile']['provenance'] }
export interface JobRecord {
  snapshot: Dto['Job']; ownerId: string; input: Dto['ProductInput']; requestId: string;
}
interface CommandRecord { scope: string; key: string; digest: string; resourceId: string }
export interface Database {
  schemaVersion: 1;
  projects: ProjectRecord[];
  profiles: ProfileRecord[];
  jobs: JobRecord[];
  commands: CommandRecord[];
}

/** Local single-process durable adapter. Replace with transactional DB before production. */
export class FileRepository {
  private data: Database;
  private lock: number;
  constructor(private file: string) {
    mkdirSync(dirname(file), { recursive: true });
    this.lock = openSync(`${file}.lock`, 'wx');
    try {
      try { this.data = JSON.parse(readFileSync(file, 'utf8')); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        this.data = { schemaVersion: 1, projects: [], profiles: [], jobs: [], commands: [] };
      }
      if (this.data.schemaVersion !== 1 || !['projects', 'profiles', 'jobs', 'commands'].every(k => Array.isArray(this.data[k as keyof Database]))) {
        throw new Error('Unsupported/corrupt local repository; preserve file and investigate.');
      }
    } catch (error) { this.close(); throw error; }
  }
  read(): Database { return structuredClone(this.data); }
  transaction<T>(change: (draft: Database) => T): T {
    const draft = this.read();
    const result = change(draft);
    const temp = `${this.file}.pending`;
    writeFileSync(temp, JSON.stringify(draft), { mode: 0o600 });
    const fd = openSync(temp, 'r+');
    try { fsyncSync(fd); } finally { closeSync(fd); }
    renameSync(temp, this.file);
    this.data = draft;
    return structuredClone(result);
  }
  close() { closeSync(this.lock); unlinkSync(`${this.file}.lock`); }
}
