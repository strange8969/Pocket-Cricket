// Records the how-to-play video from the real game. Run it with `npm run video`; the README says what it needs.
// The computer's moves are made here, through the same rules the server uses, so every score shown is a legal one.
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { promises as fs, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium, type Locator } from '@playwright/test';
import { createGameServer } from '../server/app.ts';
import { apply, type Action, type MatchState, type Seat } from '../shared/engine.ts';
import { GAME_NAME, type Delivery, type Shot } from '../shared/rules.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const GAME_VIDEO = path.join(ROOT, 'client/src/media/how-to-play.mp4');
const POSTER = path.join(ROOT, 'client/src/media/how-to-play.jpg');
const SHARE_VIDEO = path.join(ROOT, 'media/how-to-play-1080p.mp4');
const FFMPEG = process.env.FFMPEG_PATH ?? 'ffmpeg';
/** A folder with kokoro-js installed, if it isn't in this project. */
const KOKORO = process.env.KOKORO_PATH;

const FPS = 30;
/** A phone's layout, drawn at 1080 by 1920. */
const [WIDTH, HEIGHT, SCALE] = [432, 768, 2.5];
/** Silence before and after each spoken line. */
const LEAD = 0.25;
const TAIL = 0.8;
const VOICE = 'af_heart';
/** 1 is the voice's normal pace. */
const SPEED = 0.85;

const LINES = [
  `${GAME_NAME} is a cricket card game for two. Score more runs than the other player.`,
  'Win the toss, and choose to bat or bowl.',
  'You each get eighteen cards. Secretly pick six for the over.',
  'Every ball, you both play one card, then turn them over together.',
  "Find the batter's shot on the bowler's card. The result is right below it.",
  'W means wicket. Lose three and your innings is over.',
  "Once per match, you can appeal. It's fifty-fifty.",
  'Then you swap. Now you bowl, and try to stop them reaching the target.',
  'Three overs each. Most runs wins.',
  'Play a friend, or practise against the computer.',
];

const YOU: Seat = 0;
const COMPUTER: Seat = 1;
type Balls = [Shot, Delivery][];

/** You bat: 32 all out. The first three balls are scenes 4 to 7. */
const FIRST: Balls = [
  [4, 'normal'], [2, 'spin'], [6, 'caught'], [1, 'normal'], [3, 'runout'], [0, 'caught'],
  [6, 'normal'], [3, 'spin'], [1, 'runout'], [4, 'normal'], [2, 'bowled'], [2, 'normal'],
  [3, 'normal'], [2, 'runout'],
];
/** The computer needs 33. The fourth ball is scene 8, and the last is scene 9. */
const SECOND: Balls = [
  [4, 'normal'], [3, 'caught'], [1, 'spin'], [6, 'bowled'], [0, 'runout'], [2, 'normal'],
  [3, 'normal'], [4, 'normal'], [3, 'runout'], [1, 'caught'], [2, 'noball'], [3, 'spin'],
  [0, 'runout'], [1, 'normal'], [1, 'bye'], [2, 'bye'], [2, 'normal'], [6, 'caught'],
];

/** Your Heads call wins the toss, and the umpire's left card says Not out. */
const rng = () => 0;

/** Plays on until this many balls of the innings are done. Any appeal is turned down by the umpire. */
function playTo(state: MatchState, balls: Balls, count: number): MatchState {
  let s = state;
  const act = (seat: Seat, action: Action) => { s = apply(s, seat, action, rng); };
  if (s.phase === 'break') {
    act(YOU, { type: 'ready' });
    act(COMPUTER, { type: 'ready' });
  }
  const { batting } = s.innings.at(-1)!;
  const bowling = batting === YOU ? COMPUTER : YOU;
  for (let i = s.innings.at(-1)!.balls.length; i < count; i++) {
    if (s.phase === 'over') {
      const over = balls.slice(i, i + 6);
      act(batting, { type: 'over', cards: over.map(([shot]) => shot) });
      act(bowling, { type: 'over', cards: over.map(([, delivery]) => delivery) });
    }
    act(batting, { type: 'play', card: balls[i]![0] });
    act(bowling, { type: 'play', card: balls[i]![1] });
    if (s.phase === 'appeal') {
      act(batting, { type: 'appeal', accept: true });
      act(batting, { type: 'pick', index: 1 });
    }
  }
  return s;
}

/** Only in the recording: a caption band below the game, a tap marker and a closer look at the bowler's card. */
const EXTRA_CSS = `
  :root { --band: 104px; }
  #root { padding-bottom: var(--band); }
  .match .bar nav, .match .unplayed, .phase-over .record { display: none; } /* room for the caption */
  #video-caption {
    position: fixed; inset: auto 0 0; height: var(--band); z-index: 50; display: grid; place-items: center; padding: 0.4rem 1.1rem;
    background: var(--night); border-top: 3px solid var(--amber); color: var(--white);
    font: 650 1.4rem/1.2 var(--body); text-align: center; text-wrap: balance;
  }
  #video-tap {
    position: fixed; z-index: 60; width: 54px; height: 54px; margin: -27px; border-radius: 50%; pointer-events: none; opacity: 0;
    background: rgb(255 255 255 / 0.45); border: 3px solid var(--white); box-shadow: 0 0 0 2px rgb(10 18 38 / 0.6), 0 3px 12px rgb(0 0 0 / 0.5);
  }
  .table figure:nth-of-type(2) .played { transition: scale 0.35s ease-out; transform-origin: 8% 60%; }
  .video-closer .table figure:nth-of-type(2) { z-index: 4; }
  .video-closer .table figure:nth-of-type(2) .played { scale: 1.55; }
  .video-closer .table .is-hit { box-shadow: inset 0 0 0 2.5px #e02b38; }
  .home .cover { align-content: center; padding-inline: 1.75rem; }
  .video-title .home { grid-template-rows: 1fr; }
  .video-title .home .page { display: none; }
  .video-title .home .cover { background: rgb(5 13 38 / 0.5); gap: 1.4rem; }
  .video-title .home .card { width: 150px; height: 170px; }
  .video-title .home .stamp { top: 3.4rem; }
  .video-end .home .page > :not(.modes) { display: none; }
  .video-poster #root { padding-bottom: 0; }
  .video-poster #video-caption { display: none; }
`;

interface Sound { rate: number; samples: Int16Array }

/** Reads the lines out with Kokoro, a voice model that runs on this computer. Its first use downloads the model. */
async function speak(): Promise<Sound[]> {
  const base = createRequire(path.join(KOKORO ?? ROOT, 'package.json'));
  let entry: string;
  try {
    entry = base.resolve('kokoro-js');
  } catch {
    throw new Error('This needs the voice. Run: npm install --no-save kokoro-js');
  }
  const { KokoroTTS } = base(entry);
  if (KOKORO) createRequire(entry)('@huggingface/transformers').env.cacheDir = path.join(KOKORO, 'models');
  const model = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'fp32', device: 'cpu' });
  const sounds: Sound[] = [];
  for (const line of LINES) {
    const { audio, sampling_rate: rate } = await model.generate(line, { voice: VOICE, speed: SPEED }) as { audio: Float32Array; sampling_rate: number };
    sounds.push({ rate, samples: Int16Array.from(audio, (x) => Math.max(-1, Math.min(1, x)) * 32767) });
  }
  return sounds;
}

const sleep = (seconds: number) => new Promise((done) => setTimeout(done, Math.max(0, seconds) * 1000));
const now = () => Date.now() / 1000;

async function record(dir: string) {
  const voices = await speak();
  const server = createGameServer({ botMin: 1e9, botMax: 1e9 }); // the computer moves only when told to
  Object.assign(server.rooms, { rng });
  await new Promise<void>((done) => server.http.listen(0, '127.0.0.1', done));
  // A real scale factor: an emulated one gives frames at a third of the size.
  const browser = await chromium.launch({
    args: [`--force-device-scale-factor=${SCALE}`, `--window-size=${WIDTH},${HEIGHT}`],
  });
  try {
    const context = await browser.newContext({ viewport: null, hasTouch: true });
    const page = await context.newPage();
    page.setDefaultTimeout(4000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${(server.http.address() as AddressInfo).port}/`);
    await page.addStyleTag({ content: EXTRA_CSS });
    await page.evaluate(async () => {
      for (const id of ['video-caption', 'video-tap']) {
        const el = document.createElement('div');
        el.id = id;
        document.body.append(el);
      }
      await document.fonts.ready;
    });

    const mode = (name: string, on: boolean) =>
      page.evaluate(([n, o]) => { document.documentElement.classList.toggle(n, o); }, [name, on] as const);
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const card = (name: string) => page.getByRole('button', { name: new RegExp(`^Play ${name}`) }).first();
    const seen = (text: string) => page.locator('.verdict:not(.off)', { hasText: text }).waitFor();
    const tap = async (target: Locator) => {
      await target.waitFor();
      const box = (await target.boundingBox())!;
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      await page.evaluate(([left, top]) => {
        const dot = document.querySelector<HTMLElement>('#video-tap')!;
        dot.style.left = `${left}px`;
        dot.style.top = `${top}px`;
        dot.animate([
          { opacity: 0, scale: 1.7 }, { opacity: 1, scale: 1, offset: 0.4 },
          { opacity: 1, scale: 0.75, offset: 0.6 }, { opacity: 0, scale: 1.3 },
        ], 500);
      }, [x, y] as const);
      await sleep(0.26);
      await page.touchscreen.tap(x, y);
    };

    const room = () => [...server.rooms.byCode.values()][0]!;
    const show = (state: MatchState) => {
      room().match = state;
      server.rooms['changed'](room());
    };
    const computer = (action: Action) => show(apply(room().match!, COMPUTER, action, rng));

    const frames: { at: number; file: string }[] = [];
    const writes: Promise<void>[] = [];
    const cdp = await context.newCDPSession(page);
    cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      const file = path.join(dir, `${frames.length}.jpg`);
      frames.push({ at: metadata.timestamp ?? now(), file });
      writes.push(fs.writeFile(file, Buffer.from(data, 'base64')));
      cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    });

    /** The stretches of the recording that make the video. What happens between them is cut out. */
    const clips: { from: number; to: number }[] = [];
    const starts: number[] = [];
    const length = () => clips.reduce((n, c) => n + c.to - c.from, 0);
    let from = 0;
    const roll = () => { from = now(); };
    const cut = async (settle: number, change: () => unknown) => {
      clips.push({ from, to: now() });
      await change();
      await sleep(settle);
      roll();
    };
    const scene = async (i: number, action: () => Promise<unknown>) => {
      const begun = length() + now() - from;
      starts.push(begun);
      await page.evaluate((text) => { document.querySelector('#video-caption')!.textContent = text; }, LINES[i]!);
      await action();
      const spoken = LEAD + voices[i]!.samples.length / voices[i]!.rate + TAIL;
      await sleep(begun + spoken - length() - (now() - from));
      console.log(`  scene ${i + 1}: ${begun.toFixed(1)}s, ${(length() + now() - from - begun).toFixed(1)}s long`);
    };

    // The still picture is the title without a caption.
    await mode('video-title', true);
    await mode('video-poster', true);
    await sleep(0.3);
    const still = await cdp.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(path.join(dir, 'poster.png'), Buffer.from(still.data, 'base64'));
    await mode('video-poster', false);

    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1 });
    await page.evaluate((text) => { document.querySelector('#video-caption')!.textContent = text; }, LINES[0]!);
    await sleep(0.5);
    roll();
    await scene(0, async () => {});

    await cut(0.6, async () => {
      await mode('video-title', false);
      await button('Play the computer').evaluate((b: HTMLButtonElement) => b.click());
      await button('Heads').waitFor();
    });
    await scene(1, async () => {
      await sleep(0.7);
      await tap(button('Heads'));
      await sleep(2);
      await tap(button('Bat first'));
      await sleep(0.2);
    });

    await scene(2, async () => {
      await sleep(1.6);
      for (const name of ['Block', 'Single', 'Two', 'Three', 'Four', 'Six']) await tap(page.getByRole('button', { name: `Add ${name}` }));
      computer({ type: 'over', cards: FIRST.slice(0, 6).map(([, delivery]) => delivery) });
      await sleep(0.7);
      await tap(button('Lock in this over'));
      await sleep(0.3);
    });

    await scene(3, async () => {
      await sleep(1);
      computer({ type: 'play', card: 'normal' });
      await sleep(1.1);
      await tap(card('Four'));
      await seen('4 runs');
      await sleep(1.8);
    });

    await scene(4, async () => {
      computer({ type: 'play', card: 'spin' });
      await sleep(0.4);
      await tap(card('Two'));
      await seen('Dot ball');
      await sleep(0.4);
      await mode('video-closer', true);
      await sleep(3.6);
    });

    await scene(5, async () => {
      await mode('video-closer', false);
      computer({ type: 'play', card: 'caught' });
      await sleep(0.4);
      await tap(card('Six'));
      await seen('Caught!');
      await sleep(1.1);
      await mode('video-closer', true);
      await sleep(1.8);
    });

    await scene(6, async () => {
      await mode('video-closer', false);
      await sleep(0.8);
      await tap(button('Appeal'));
      await sleep(1);
      await tap(button('Left card'));
      await seen('Not out! 6 runs');
      await sleep(2.2);
    });

    await cut(3, () => show(playTo(room().match!, FIRST, FIRST.length)));
    await scene(7, async () => {
      const next = playTo(room().match!, SECOND, 3);
      computer({ type: 'ready' });
      await sleep(2);
      await tap(button('Start second innings'));
      await cut(3, () => show(apply(next, COMPUTER, { type: 'play', card: 6 }, rng)));
      await sleep(0.7);
      await tap(card('Clean Bowled'));
      await seen('Clean bowled!');
      await sleep(2);
    });

    await cut(3, () => show(apply(playTo(room().match!, SECOND, 17), COMPUTER, { type: 'play', card: 6 }, rng)));
    await scene(8, async () => {
      await sleep(0.8);
      await tap(card('Caught'));
      await seen('Caught!');
      await page.getByRole('heading', { name: 'You won by 2 runs' }).waitFor();
      await sleep(2.8);
    });

    await cut(0.6, async () => {
      await button('Back to start').evaluate((b: HTMLButtonElement) => b.click());
      await mode('video-end', true);
      await page.locator('.home').waitFor();
    });
    await scene(9, () => sleep(4));
    clips.push({ from, to: now() });
    await cdp.send('Page.stopScreencast');
    await Promise.all(writes);
    if (errors.length) throw new Error(`The page reported errors: ${errors.join('; ')}`);
    return { clips, starts, frames, voices, length: length() };
  } catch (e) {
    // What the page looked like is the best clue to a step that failed.
    const shot = path.join(tmpdir(), 'how-to-video-failed.png');
    await browser.contexts()[0]?.pages()[0]?.screenshot({ path: shot }).catch(() => {});
    console.error(`Recording failed. See ${shot}`);
    throw e;
  } finally {
    await browser.close();
    await server.close();
  }
}

type Recording = Awaited<ReturnType<typeof record>>;

/** Every line at the start of its scene, in one track. */
function soundtrack({ voices, starts, length }: Recording, file: string) {
  const { rate } = voices[0]!;
  const track = Buffer.alloc(44 + Math.ceil(length * rate) * 2);
  let free = 0;
  voices.forEach(({ samples }, i) => {
    const at = Math.round((starts[i]! + LEAD) * rate);
    if (at < free) throw new Error(`Line ${i + 1} starts before the one before it has finished`);
    free = at + samples.length;
    if (free > Math.ceil(length * rate)) throw new Error(`Line ${i + 1} runs past the end`);
    samples.forEach((sample, k) => track.writeInt16LE(sample, 44 + (at + k) * 2));
  });
  track.write('RIFF', 0);
  track.writeUInt32LE(track.length - 8, 4);
  track.write('WAVEfmt ', 8);
  track.writeUInt32LE(16, 16);
  track.writeUInt16LE(1, 20);
  track.writeUInt16LE(1, 22);
  track.writeUInt32LE(rate, 24);
  track.writeUInt32LE(rate * 2, 28);
  track.writeUInt16LE(2, 32);
  track.writeUInt16LE(16, 34);
  track.write('data', 36);
  track.writeUInt32LE(track.length - 44, 40);
  writeFileSync(file, track);
}

/** Feeds ffmpeg one picture for every frame of video: whichever was on screen at that moment. */
async function encode(recording: Recording, dir: string) {
  const sound = path.join(dir, 'voice.wav');
  soundtrack(recording, sound);
  for (const file of [GAME_VIDEO, SHARE_VIDEO]) mkdirSync(path.dirname(file), { recursive: true });
  const output = (label: string, crf: number, file: string) => [
    '-map', label, '-map', '1:a', '-af', 'loudnorm=I=-16:TP=-1.5', '-c:v', 'libx264', '-preset', 'fast', '-crf', String(crf),
    '-profile:v', 'high', '-g', String(FPS * 2), '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
    '-c:a', 'aac', '-b:a', '96k', '-ar', '48000', '-movflags', '+faststart', '-map_metadata', '-1', file,
  ];
  const color = 'out_color_matrix=bt709:out_range=tv,format=yuv420p';
  const ffmpeg = spawn(FFMPEG, [
    '-y', '-hide_banner', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', 'pipe:0', '-i', sound,
    '-filter_complex', `[0:v]split[a][b];[a]scale=1080:1920:${color}[full];[b]scale=720:1280:flags=lanczos:${color}[small]`,
    ...output('[full]', 20, SHARE_VIDEO), ...output('[small]', 25, GAME_VIDEO),
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  const closed = once(ffmpeg, 'close');
  ffmpeg.stdin.on('error', () => {}); // ffmpeg stopped early; its exit code says so below

  let clip = 0;
  let before = 0;
  let k = 0;
  for (let n = 0; n < Math.floor(recording.length * FPS); n++) {
    const t = n / FPS;
    while (t - before > recording.clips[clip]!.to - recording.clips[clip]!.from) {
      before += recording.clips[clip]!.to - recording.clips[clip]!.from;
      clip++;
    }
    const at = recording.clips[clip]!.from + t - before;
    while (recording.frames[k + 1] && recording.frames[k + 1]!.at <= at) k++;
    if (!ffmpeg.stdin.write(await fs.readFile(recording.frames[k]!.file))) {
      await Promise.race([once(ffmpeg.stdin, 'drain'), closed]);
    }
    if (ffmpeg.exitCode !== null) break;
  }
  ffmpeg.stdin.end();
  const [code] = await closed;
  if (code !== 0) throw new Error(`ffmpeg failed (${code})`);
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', path.join(dir, 'poster.png'), '-vf', 'scale=720:1280:flags=lanczos', '-q:v', '4', POSTER]);
}

try {
  execFileSync(FFMPEG, ['-version'], { stdio: 'ignore' });
} catch {
  console.error('This needs ffmpeg. Install it, or set FFMPEG_PATH to it.');
  process.exit(1);
}
const dir = await fs.mkdtemp(path.join(tmpdir(), 'how-to-video-'));
try {
  console.log('Recording');
  const recording = await record(dir);
  const inside = recording.frames.filter((f) => recording.clips.some((c) => f.at >= c.from && f.at <= c.to)).length;
  console.log(`Encoding ${recording.length.toFixed(1)}s, captured at ${(inside / recording.length).toFixed(0)} frames a second`);
  await encode(recording, dir);
  for (const file of [GAME_VIDEO, SHARE_VIDEO, POSTER]) {
    console.log(`  ${path.relative(ROOT, file)}: ${((await fs.stat(file)).size / 1e6).toFixed(1)} MB`);
  }
} finally {
  await fs.rm(dir, { recursive: true, force: true });
}
