import { execFile } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';
import type { TestContext } from 'node:test';

const exec = promisify(execFile);

async function executable(name: string) {
  const command = process.platform === 'win32' ? ['where.exe', [name + '.exe']] as const
    : ['which', [name]] as const;
  const result = await exec(command[0], [...command[1]], { timeout: 5000, windowsHide: true });
  return realpath(result.stdout.trim().split(/\r?\n/)[0]!);
}

export async function mediaFixture(t: TestContext) {
  const temp = await realpath(tmpdir());
  const root = await mkdtemp(join(temp, 'recut-video-media-'));
  t.after(async () => {
    const target = relative(temp, await realpath(root));
    if (!/^recut-video-media-[A-Za-z0-9]+$/.test(target)) throw new Error('Unexpected media fixture directory.');
    await rm(root, { recursive: true });
  });
  const [ffmpeg, ffprobe] = await Promise.all([executable('ffmpeg'), executable('ffprobe')]);
  let sequence = 0;
  return {
    root, ffmpeg, ffprobe,
    async clip(options: { color: string; size?: string; fps?: string; duration: number; audio?: boolean; codec?: string; format?: string }) {
      const { color, size = '128x128', fps = '30', duration, audio, codec = 'libx264', format = 'mp4' } = options;
      const path = join(root, 'clip-' + sequence++ + '.mp4');
      await exec(ffmpeg, ['-hide_banner', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=' + color + ':s=' + size + ':r=' + fps,
        ...(audio ? ['-f', 'lavfi', '-i', 'sine=f=220:sample_rate=48000', '-c:a', 'aac', '-ac', '1'] : ['-an']),
        '-t', String(duration), '-c:v', codec, '-threads', '1', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
        '-f', format, path], { timeout: 25_000, windowsHide: true, maxBuffer: 64_000 });
      return readFile(path);
    },
    async pixel(path: string, seconds: number, x: number, y: number) {
      const { stdout } = await exec(ffmpeg, ['-hide_banner', '-v', 'error', '-ss', String(seconds), '-i', path,
        '-frames:v', '1', '-vf', 'format=rgb24,crop=1:1:' + x + ':' + y, '-f', 'rawvideo', '-threads', '1', 'pipe:1'],
      { encoding: 'buffer', timeout: 10_000, windowsHide: true, maxBuffer: 2048 });
      return [...stdout];
    },
    async probe(path: string) {
      const { stdout } = await exec(ffprobe, ['-v', 'error', '-protocol_whitelist', 'file', '-f', 'mov', '-select_streams', 'v:0',
        '-show_entries', 'stream=codec_name,width,height,nb_frames', '-of', 'json', path],
      { timeout: 10_000, windowsHide: true, maxBuffer: 4096 });
      return JSON.parse(stdout) as { streams: { codec_name: string; width: number; height: number; nb_frames: string }[] };
    },
  };
}
