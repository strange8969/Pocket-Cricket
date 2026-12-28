import { useEffect, useState, type FormEvent } from 'react';
import { CODE_LENGTH, GAME_NAME, NAME_MAX } from '../../shared/rules.ts';
import type { RoomView } from '../../shared/protocol.ts';
import { Face } from './cards.tsx';
import { codeInUrl, game, inviteLink, saveName, savedName, type GameState } from './game.ts';

export function Home({ state, onHelp }: { state: GameState; onHelp: () => void }) {
  const [name, setName] = useState(savedName);
  const [code, setCode] = useState(codeInUrl() ?? '');
  const invited = codeInUrl() !== null;
  const ready = state.online && !state.resuming;

  const go = (send: (name: string) => void) => {
    saveName(name.trim());
    send(name);
  };
  const join = (e: FormEvent) => {
    e.preventDefault();
    go((name) => game.send({ t: 'join', name, code }));
  };

  return (
    <main className="home">
      <header className="cover">
        <h1>{GAME_NAME}</h1>
        <p>A cricket match in ten minutes. Pick a card, guess theirs, turn both over.</p>
        <div className="clash">
          <Face card={6} />
          <Face card="caught" against={6} />
          <span className="stamp">Out!</span>
        </div>
      </header>
      <section className="page">
        {state.message && <p className="notice" role="alert">{state.message}</p>}
        <label className="field">
          Your name
          <input value={name} maxLength={NAME_MAX} autoComplete="nickname" placeholder="Player"
            onChange={(e) => setName(e.target.value)} />
        </label>
        <form className={`join ${invited ? 'first' : ''}`} onSubmit={join}>
          <label className="field">
            {invited ? 'You have been invited to match' : 'Got a code from a friend?'}
            <input value={code} maxLength={CODE_LENGTH} autoComplete="off" autoCapitalize="characters"
              spellCheck={false} className="code" placeholder="ABC234"
              onChange={(e) => setCode(e.target.value.toUpperCase())} />
          </label>
          <button className={invited ? 'primary' : ''} disabled={!ready || code.length !== CODE_LENGTH}>Join match</button>
        </form>
        <div className="modes">
          <button className={invited ? '' : 'primary'} disabled={!ready} onClick={() => go((name) => game.send({ t: 'create', name }))}>
            Play a friend
          </button>
          <button disabled={!ready} onClick={() => go((name) => game.send({ t: 'quick', name }))}>Quick match</button>
          <button disabled={!ready} onClick={() => go((name) => game.send({ t: 'bot', name }))}>Play the computer</button>
        </div>
        <button className="link" onClick={onHelp}>How to play</button>
      </section>
    </main>
  );
}

const OFFER_BOT_AFTER = 20;

export function Queue({ since }: { since: number }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSeconds(Math.floor((performance.now() - since) / 1000)), 250);
    return () => clearInterval(t);
  }, [since]);
  return (
    <main className="page solo">
      <h1>Looking for an opponent</h1>
      <p>You'll start as soon as someone else joins. Waiting {seconds}s.</p>
      {seconds >= OFFER_BOT_AFTER && (
        <div className="offer" role="status">
          <p>Nobody else is around yet. Play the computer instead?</p>
          <button className="primary" onClick={() => game.send({ t: 'bot', name: savedName() })}>Play the computer</button>
        </div>
      )}
      <button onClick={() => game.send({ t: 'cancelQuick' })}>Stop looking</button>
    </main>
  );
}

export function WaitingRoom({ room }: { room: RoomView }) {
  const [copied, setCopied] = useState(false);
  const link = inviteLink(room.code);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      // Clipboard needs https; on plain http fall back to copying the selected field.
      document.querySelector<HTMLInputElement>('#invite')?.select();
      document.execCommand('copy');
    }
    setCopied(true);
  };
  return (
    <main className="page solo">
      <h1>Send this to your friend</h1>
      <p>The match starts when they join.</p>
      <label className="field">
        Invite link
        <input id="invite" readOnly value={link} onFocus={(e) => e.target.select()} />
      </label>
      <div className="row">
        <button className="primary" onClick={copy}>{copied ? 'Link copied' : 'Copy link'}</button>
        {'share' in navigator && (
          <button onClick={() => void navigator.share({ title: GAME_NAME, url: link }).catch(() => {})}>Share</button>
        )}
      </div>
      <p>Or read them the code: <strong className="code big-code">{room.code}</strong></p>
      <button className="link" onClick={() => game.send({ t: 'leave' })}>Cancel match</button>
    </main>
  );
}
