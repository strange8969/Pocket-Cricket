import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArtDefs } from './art.tsx';
import { game, useGame } from './game.ts';
import { Home, Queue, WaitingRoom } from './Home.tsx';
import { HowToPlay } from './HowToPlay.tsx';
import { Match } from './Match.tsx';
import { Stadium } from './Stadium.tsx';

export function App() {
  const state = useGame();
  const [dialog, setDialog] = useState<'help' | 'leave' | null>(null);
  const { room } = state;
  // The close event arrives late, so it must not shut a dialog opened since.
  const close = (which: 'help' | 'leave') => setDialog((d) => (d === which ? null : d));

  const leave = () => {
    if (room?.match && room.match.phase !== 'result') setDialog('leave');
    else game.send({ t: 'leave' });
  };

  let screen: ReactNode;
  if (state.replaced) {
    screen = (
      <main className="page solo">
        <h1>This match is open in another tab</h1>
        <p>Carry on playing there.</p>
        <button className="primary" onClick={() => location.assign('/')}>Start another match here</button>
      </main>
    );
  } else if (room?.match) {
    screen = <Match room={room} roomAt={state.roomAt} onHelp={() => setDialog('help')} onLeave={leave} />;
  } else if (room) screen = <WaitingRoom room={room} />;
  else if (state.queuedAt !== null) screen = <Queue since={state.queuedAt} />;
  else screen = <Home state={state} onHelp={() => setDialog('help')} />;

  return (
    <>
      <ArtDefs />
      <Stadium />
      {!state.online && !state.replaced && <Offline />}
      {screen}
      <Dialog open={dialog === 'help'} onClose={() => close('help')} label="How to play" sheet><HowToPlay /></Dialog>
      <Dialog open={dialog === 'leave' && !!room?.match && room.match.phase !== 'result'} onClose={() => close('leave')} label="Leave match">
        <h2>Leave this match?</h2>
        <p>Leaving now counts as a loss.</p>
        <button className="primary" onClick={() => { close('leave'); game.send({ t: 'leave' }); }}>Leave and lose</button>
      </Dialog>
    </>
  );
}

/** Waits a moment first, so a normal page load doesn't flash a warning. */
function Offline() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShow(true), 1200);
    return () => clearTimeout(t);
  }, []);
  return show ? <p className="offline" role="alert">Connection lost. Trying to reconnect.</p> : null;
}

/** A `sheet` fills a phone screen and scrolls inside, so its button is always in reach. */
function Dialog({ open, onClose, label, sheet = false, children }: {
  open: boolean; onClose: () => void; label: string; sheet?: boolean; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) ref.current?.showModal();
    else ref.current?.close();
  }, [open]);
  return (
    <dialog ref={ref} className={sheet ? 'sheet' : ''} aria-label={label} onClose={onClose}>
      {open && children}
      <button onClick={onClose}>{sheet ? 'Close' : 'Keep playing'}</button>
    </dialog>
  );
}
