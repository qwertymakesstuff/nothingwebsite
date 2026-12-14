// The tutorial (Phase 6): The Yard's first objective with no lives to lose, and a prompt that
// follows what the player is doing. Pure: it is fed the game's events and the player's state, so
// tests drive it without a DOM.
//
//   press    "Press and hold"               standing at the spawn
//   hold     "Keep holding to spin"         crouching / flying with the button down
//   release  "Let go to open up"            still holding past LET_GO_AT degrees
//   land     "Land on your feet in the zone" the button is up and the player is in the air
//   done     after one landing in the zone; the last card covers grades, shapes and stars
// After a miss or a fail it explains what happened (`result`) until the next press.

export const LET_GO_AT = 200;   // degrees: the prompt says "let go" from here (a Perfect lets go at about 265°)

export const TUTORIAL_TEXT = {
  press: 'Press and hold: Space, click or touch',
  hold: 'Keep holding to spin',
  release: 'Let go to open up',
  land: 'Land on your feet in the zone',
  done: 'You stuck the landing!',
};

// What a result means, in a line the player can act on.
export function explainResult(o) {
  if (!o) return null;
  if (o.outcome === 'complete') return `${o.grade === 'perfect' ? 'Perfect' : o.grade === 'good' ? 'Good' : 'Sloppy'} landing!`;
  if (o.outcome === 'outside') return 'Missed the zone: land inside the green zone';
  if (o.outcome === 'short') return 'Not enough spin: hold longer';
  switch (o.reason) {
    case 'under': return 'Too early: let go later';
    case 'over': return 'Too late: let go earlier';
    case 'fell': return 'Lost balance: let go a little earlier to land upright';
    case 'pit': return 'Fell in: stay on the ground';
    case 'lost': return 'Lost in the air: let go to open up before the ground';
    default: return (o.rotation ?? 0) > 300 ? 'Wipeout: too late, let go earlier' : 'Wipeout: too early, hold longer';
  }
}

export class Tutorial {
  constructor() {
    this.step = 'press';
    this.result = null;     // the explanation of the last attempt, shown until the next press
    this.outcome = null;
    this.attempts = 0;
    this.done = false;
  }

  // game events (Game.drainEvents())
  event(e) {
    if (this.done) return;
    if (e.type === 'crouch') { this.result = null; this.step = 'hold'; this.attempts++; }
    else if (e.type === 'attemptOver') {
      this.outcome = e;
      this.result = explainResult(e);
      if (e.outcome === 'complete') { this.step = 'done'; this.done = true; } else this.step = 'press';
    }
  }

  // the player's state each frame: { state, held, rotation }
  update(p) {
    if (this.done || this.result) return;
    if (p.state === 'stand') this.step = 'press';
    else if (p.state === 'crouch' || p.state === 'jump' || p.state === 'air') {
      if (p.held) this.step = p.rotation >= LET_GO_AT ? 'release' : 'hold';
      else this.step = 'land';
    }
  }

  // { step, text, result }: the prompt to show
  get prompt() { return { step: this.step, text: TUTORIAL_TEXT[this.step], result: this.result }; }
}
