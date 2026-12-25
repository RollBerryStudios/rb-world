/**
 * Nur ein spielender Tab (gängige Praxis bei Browserspielen mit Spielstand im Browser): Laufen zwei Tabs, überschreibt
 * die automatische Speicherung des einen den Fortschritt des anderen – ohne dass es jemand merkt.
 *
 * Ablauf über einen BroadcastChannel: Ein Tab, der zu spielen beginnt (Fortsetzen, Laden, neues Spiel), „übernimmt“.
 * Ein anderer Tab, der gerade spielt, sichert daraufhin sofort seinen Stand, bestätigt und ruht (mit Hinweis und
 * „Hier weiterspielen“ = Neuladen). Der übernehmende Tab wartet kurz auf diese Bestätigung, bevor er Spielstände liest –
 * so lädt er den gerade gesicherten Stand. Ohne BroadcastChannel (sehr alte Browser) bleibt alles wie bisher.
 */
type MsgType = 'hello' | 'here' | 'claim' | 'yielded' | 'bye';
interface Msg {
  type: MsgType;
  id: string;
}

interface Channel {
  postMessage(m: unknown): void;
  close(): void;
  onmessage: ((e: MessageEvent) => void) | null;
}

export class InstanceGuard {
  readonly id = `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  private ch: Channel | null = null;
  private readonly peers = new Set<string>();
  private acks: ((id: string) => void) | null = null;
  /** ein anderer Tab hat das Spiel übernommen (hier sichern und ruhen) */
  onTakenOver: (() => void) | null = null;

  constructor(name = 'eichenfurt.instance', make: ((name: string) => Channel | null) | null = defaultChannel) {
    try {
      this.ch = make ? make(name) : null;
      if (this.ch) this.ch.onmessage = (e) => this.receive(e.data as Msg);
    } catch {
      this.ch = null;
    }
    this.post('hello');
  }

  /** bekannte andere Tabs */
  get otherTabs(): number {
    return this.peers.size;
  }

  private post(type: MsgType): void {
    try {
      this.ch?.postMessage({ type, id: this.id } satisfies Msg);
    } catch {
      /* Kanal geschlossen */
    }
  }

  private receive(m: Msg): void {
    if (!m || typeof m.id !== 'string' || m.id === this.id) return;
    switch (m.type) {
      case 'hello':
        this.peers.add(m.id);
        this.post('here');
        break;
      case 'here':
        this.peers.add(m.id);
        break;
      case 'bye':
        this.peers.delete(m.id);
        break;
      case 'claim':
        this.peers.add(m.id);
        // erst sichern, dann bestätigen (der andere Tab liest danach die Spielstände)
        try {
          this.onTakenOver?.();
        } finally {
          this.post('yielded');
        }
        break;
      case 'yielded':
        this.acks?.(m.id);
        break;
    }
  }

  /**
   * Das Spiel in diesem Tab übernehmen. Wartet, bis alle bekannten anderen Tabs bestätigt haben (höchstens `timeoutMs`);
   * ohne andere Tabs sofort.
   */
  claim(timeoutMs = 400): Promise<void> {
    this.post('claim');
    if (!this.ch || this.peers.size === 0) return Promise.resolve();
    const waitFor = new Set(this.peers);
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.acks = null;
        resolve();
      };
      const timer = setTimeout(() => {
        // stumme Tabs (eingefroren, schon geschlossen) vergessen
        for (const id of waitFor) this.peers.delete(id);
        done();
      }, timeoutMs);
      this.acks = (id) => {
        waitFor.delete(id);
        if (waitFor.size === 0) done();
      };
    });
  }

  /** Seite wird verlassen (pagehide) – kann aus dem Zwischenspeicher zurückkommen, dann `rejoin` */
  leave(): void {
    this.post('bye');
  }

  rejoin(): void {
    this.post('hello');
  }

  /** endgültig schließen (Tests) */
  close(): void {
    this.post('bye');
    try {
      this.ch?.close();
    } catch {
      /* egal */
    }
    this.ch = null;
  }
}

function defaultChannel(name: string): Channel | null {
  return typeof BroadcastChannel === 'function' ? (new BroadcastChannel(name) as unknown as Channel) : null;
}
