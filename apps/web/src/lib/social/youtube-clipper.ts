import { execFile } from 'node:child_process';
import { constants as fsConstants } from 'node:fs';
import { access, mkdir, mkdtemp, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { socialConfig } from '@/lib/social/config';

const execFileAsync = promisify(execFile);

export type YoutubeClipResult =
  | { ok: true; filePath: string; cleanup: () => Promise<void> }
  | { ok: false; error: string };

async function isExecutable(filePath: string): Promise<boolean> {
  try {
    await access(filePath, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function resolveBinary(configured: string, binName: string): Promise<string | null> {
  const candidates = [
    configured.trim(),
    path.join(os.homedir(), 'bin', binName),
    `/usr/local/bin/${binName}`,
    `/usr/bin/${binName}`,
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (await isExecutable(candidate)) return candidate;
  }

  return null;
}

async function resolveTempBaseDir(): Promise<string> {
  const preferred =
    socialConfig.youtubeClip.tmpDir.trim() || path.join(os.homedir(), 'tmp');
  try {
    await mkdir(preferred, { recursive: true });
    return preferred;
  } catch {
    return os.tmpdir();
  }
}

async function resolveClipperBinaries(): Promise<{
  ytDlp: string;
  ffmpeg: string;
} | null> {
  const [ytDlp, ffmpeg] = await Promise.all([
    resolveBinary(socialConfig.youtubeClip.ytDlpPath, 'yt-dlp'),
    resolveBinary(socialConfig.youtubeClip.ffmpegPath, 'ffmpeg'),
  ]);
  if (!ytDlp || !ffmpeg) return null;
  return { ytDlp, ffmpeg };
}

export async function isYoutubeClipperAvailable(): Promise<boolean> {
  if (!socialConfig.youtubeClip.enabled) return false;
  return Boolean(await resolveClipperBinaries());
}

async function downloadYoutubeSection(options: {
  ytDlp: string;
  ffmpegDir: string;
  tmpEnvDir: string;
  youtubeUrl: string;
  outputTemplate: string;
  rawOutputPath: string;
  startSec: number;
  endSec: number;
}): Promise<boolean> {
  const args = [
    '--no-playlist',
    '--ffmpeg-location',
    options.ffmpegDir,
    '-f',
    'bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/best[height<=720][ext=mp4]/18/best',
    '--merge-output-format',
    'mp4',
    '--download-sections',
    `*${options.startSec}-${options.endSec}`,
    '--force-keyframes-at-cuts',
    '-o',
    options.outputTemplate,
  ];

  const nodeBin = path.basename(process.execPath).toLowerCase().startsWith('node')
    ? process.execPath
    : '';
  if (nodeBin) {
    args.push('--js-runtimes', `node:${nodeBin}`);
  }

  const cookies = socialConfig.youtubeClip.cookiesPath.trim();
  if (cookies && (await isExecutable(cookies).catch(() => false)) === false) {
    try {
      await access(cookies, fsConstants.R_OK);
      args.push('--cookies', cookies);
    } catch {
      // ignore missing cookies file
    }
  } else if (cookies) {
    args.push('--cookies', cookies);
  }

  args.push(options.youtubeUrl);

  await execFileAsync(options.ytDlp, args, {
    timeout: 180_000,
    maxBuffer: 10 * 1024 * 1024,
    env: {
      ...process.env,
      TMPDIR: options.tmpEnvDir,
    },
  });

  const info = await stat(options.rawOutputPath).catch(() => null);
  return Boolean(info && info.size > 32_768);
}

/**
 * Télécharge un extrait YouTube (saute l’intro par défaut, 3 min max) et
 * l’encode au format vertical 9:16 (720×1280) style Short/Reel Facebook.
 */
export async function createYoutubeVerticalClip(
  youtubeId: string,
  options?: { startSec?: number; durationSec?: number }
): Promise<YoutubeClipResult> {
  const binaries = await resolveClipperBinaries();
  if (!binaries) {
    return { ok: false, error: 'clipper_binaries_missing' };
  }

  const startSec = Math.max(0, options?.startSec ?? socialConfig.youtubeClip.startSec);
  const durationSec = Math.min(
    600,
    Math.max(15, options?.durationSec ?? socialConfig.youtubeClip.durationSec)
  );
  const tmpBase = await resolveTempBaseDir();
  const workDir = await mkdtemp(path.join(tmpBase, `wab-yt-${youtubeId}-`));
  const cleanup = async () => {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  };

  try {
    const youtubeUrl = `https://www.youtube.com/watch?v=${youtubeId}`;
    const ffmpegDir = path.dirname(binaries.ffmpeg);
    const rawPath = path.join(workDir, 'raw.mp4');
    const verticalPath = path.join(workDir, 'vertical.mp4');

    let downloaded = await downloadYoutubeSection({
      ytDlp: binaries.ytDlp,
      ffmpegDir,
      tmpEnvDir: tmpBase,
      youtubeUrl,
      outputTemplate: path.join(workDir, 'raw.%(ext)s'),
      rawOutputPath: rawPath,
      startSec,
      endSec: startSec + durationSec,
    }).catch(() => false);

    // Vidéo plus courte que startSec : repli à partir du début (0 s).
    if (!downloaded && startSec > 0) {
      await rm(rawPath, { force: true }).catch(() => undefined);
      downloaded = await downloadYoutubeSection({
        ytDlp: binaries.ytDlp,
        ffmpegDir,
        tmpEnvDir: tmpBase,
        youtubeUrl,
        outputTemplate: path.join(workDir, 'raw.%(ext)s'),
        rawOutputPath: rawPath,
        startSec: 0,
        endSec: durationSec,
      }).catch(() => false);
    }

    if (!downloaded) {
      await cleanup();
      return { ok: false, error: 'youtube_clip_download_failed' };
    }

    const filterComplex =
      '[0:v]scale=360:640:force_original_aspect_ratio=increase,crop=360:640,boxblur=10:2,scale=720:1280,eq=brightness=-0.08[bg];' +
      '[0:v]scale=720:-2:force_original_aspect_ratio=decrease[fg];' +
      '[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1,format=yuv420p';

    await execFileAsync(
      binaries.ffmpeg,
      [
        '-nostdin',
        '-y',
        '-threads',
        '2',
        '-i',
        rawPath,
        '-filter_complex',
        filterComplex,
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '24',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-ar',
        '44100',
        '-movflags',
        '+faststart',
        '-t',
        String(durationSec),
        verticalPath,
      ],
      {
        timeout: 180_000,
        maxBuffer: 10 * 1024 * 1024,
      }
    );

    const outInfo = await stat(verticalPath).catch(() => null);
    if (!outInfo || outInfo.size <= 32_768) {
      await cleanup();
      return { ok: false, error: 'ffmpeg_empty_output' };
    }

    return { ok: true, filePath: verticalPath, cleanup };
  } catch (err) {
    await cleanup();
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'youtube_clip_failed',
    };
  }
}
