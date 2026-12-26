import type { Condition, QuestDef } from './types';

/**
 * Quests von Eichenfurt (siehe docs/SPEC_INTERN.md Abschnitt 5).
 * Stufen-, Ziel-, Flag- und Ende-IDs sind stabil (Spielstände referenzieren sie).
 */
/** Einstiegsauftrag: startet das Spiel selbst bei einem neuen Spiel (kein Dialog), endet über `autoEnding` */
export const START_QUEST = 'q_arrival';

export const QUESTS: QuestDef[] = [
  // ───────────────────────────── Einstieg ─────────────────────────────
  {
    id: 'q_arrival',
    title: 'Ankunft in Eichenfurt',
    giver: 'berthold',
    summary:
      'Nach langer Reise erreichst du Eichenfurt. Im Goldenen Krug am Marktplatz gibt es Speis, Trank und ein Bett – und Berthold, den Wirt, der jeden im Tal kennt.',
    stages: [
      {
        id: 'find_tavern',
        journal:
          'Endlich Eichenfurt! Die Straße führt geradewegs zum Marktplatz. Dort soll der Goldene Krug stehen – wer im Tal Arbeit oder Neuigkeiten sucht, fängt beim Wirt an. Die Raute auf der Übersichtskarte zeigt mir den Weg.',
        objectives: [
          {
            id: 'meet_berthold',
            type: 'flag',
            flag: 'met.berthold',
            text: 'Sprich mit Berthold im Goldenen Krug am Marktplatz (hingehen und ansprechen)',
          },
        ],
      },
    ],
    endings: {
      arrived: {
        title: 'Angekommen',
        journal:
          'Berthold hat mich begrüßt, als wäre ich schon immer hier gewesen. Wer im Dorf Hilfe braucht, erfahre ich am besten bei ihm – und am Aushang des Dorfrats am Markt. Meine Aufträge stehen hier im Tagebuch (J), die Ziele auf der Karte (M).',
        status: 'completed',
        reward: { xp: 25 },
      },
    },
    autoEnding: 'arrived',
  },

  // ───────────────────────────── Quest 1 ─────────────────────────────
  {
    id: 'q_mead',
    title: 'Met für den Goldenen Krug',
    giver: 'berthold',
    summary:
      'Berthold, der Wirt des Goldenen Krugs, wartet seit Tagen auf seine Lieferung Honigmet vom Hof Grünwiese. Irgendetwas muss dort schiefgegangen sein.',
    stages: [
      {
        id: 'ask_ida',
        journal:
          'Berthold ist der Verzweiflung nahe: Die Metlieferung von Hof Grünwiese ist seit fünf Tagen überfällig, und ohne Met bleiben ihm die Gäste weg. Ich soll bei Ida Grünwiese nach dem Rechten sehen.',
        objectives: [
          {
            id: 'talk_ida',
            type: 'flag',
            flag: 'q_mead.ida_talked',
            text: 'Sprich mit Ida auf Hof Grünwiese (südwestlich, der Hofstraße folgen)',
          },
        ],
        next: 'get_fitting',
      },
      {
        id: 'get_fitting',
        journal:
          'Idas Karren steht mit gebrochenem Radbeschlag im Hof – ohne ihn rollt kein einziges Fass ins Dorf. Thorgrim, der Schmied, könnte einen neuen fertigen.',
        objectives: [
          {
            id: 'fitting',
            type: 'item',
            item: 'wheel_fitting',
            count: 1,
            text: 'Lass dir in Thorgrims Schmiede (östlich des Marktes) einen Radbeschlag schmieden',
          },
        ],
        next: 'bring_fitting',
      },
      {
        id: 'bring_fitting',
        journal:
          'Thorgrim hat mir einen Radbeschlag geschmiedet, der noch nach Esse riecht. Jetzt muss er nur noch zu Ida auf den Hof.',
        objectives: [
          {
            id: 'give_fitting',
            type: 'flag',
            flag: 'q_mead.fitting_delivered',
            text: 'Bring den Radbeschlag zu Ida auf Hof Grünwiese',
          },
        ],
        next: 'deliver_barrel',
      },
      {
        id: 'deliver_barrel',
        journal:
          'Der Karren rollt wieder, und Ida hat mir ein Fass ihres besten Honigmets anvertraut. Berthold wird es kaum erwarten können – auch wenn sicher mancher im Dorf gut dafür zahlen würde.',
        objectives: [
          {
            id: 'deliver',
            type: 'flag',
            flag: 'q_mead.delivered',
            text: 'Bring das Fass Honigmet zu Berthold in den Goldenen Krug',
          },
        ],
      },
    ],
    endings: {
      delivered: {
        title: 'Der Krug ist wieder voll',
        journal:
          'Berthold hat das Fass umarmt wie einen verlorenen Sohn. Der Met fließt wieder im Goldenen Krug, und ich bin ab sofort Stammgast – mit Rabatt auf Speisen und Zimmer.',
        status: 'completed',
        reward: { gold: 35, xp: 150, flags: ['tavern.regular'] },
      },
      sold: {
        title: 'Ein gutes Geschäft – für manche',
        journal:
          'Ich habe das Fass an Oswin verkauft. Siebzig Goldstücke klimpern in meinem Beutel, doch in Eichenfurt bleibt nichts lange geheim – Berthold wird es erfahren, und Ida auch.',
        status: 'failed',
        reward: { gold: 70, xp: 150, flags: ['berthold.angry'] },
      },
    },
  },

  // ───────────────────────────── Quest 2 ─────────────────────────────
  {
    id: 'q_moonwort',
    title: 'Mondkraut für Mirella',
    giver: 'mirella',
    summary:
      'Mirella Tauglanz braucht frisches Mondkraut für ihre Tränke. Es wächst im Schatten der alten Bäume rund um die Mondlichtung im Dämmerwald.',
    stages: [
      {
        id: 'collect',
        journal:
          'Mirella braucht fünf frische Mondkrautpflanzen. Sie wachsen im Schatten der alten Bäume rund um die Mondlichtung im Dämmerwald – in klaren Nächten sollen sie schwach leuchten.',
        objectives: [
          {
            id: 'moonwort',
            type: 'item',
            item: 'herb_moonwort',
            count: 5,
            text: 'Sammle Mondkraut an der Mondlichtung (über die Brücke, dann nach Norden in den Dämmerwald)',
          },
        ],
        next: 'return',
      },
      {
        id: 'return',
        journal:
          'Fünf Mondkrautpflanzen, silbrig und kühl in meiner Tasche. Zeit, sie zu Mirella zu bringen, bevor sie welken.',
        objectives: [
          {
            id: 'bring_moonwort',
            type: 'flag',
            flag: 'q_moonwort.delivered',
            text: 'Bring das Mondkraut zu Mirella in die Kräuterstube (westlich des Marktes)',
          },
        ],
      },
    ],
    endings: {
      gold: {
        title: 'Bezahlt in Gold und Tränken',
        journal:
          'Mirella hat mir 30 Gold und zwei ihrer kräftigen Heiltränke gegeben. Aus dem Mondkraut braut sie nun Reinigungstränke – die gibt es ab sofort in ihrer Kräuterstube.',
        status: 'completed',
        reward: { gold: 30, xp: 100, items: [{ id: 'potion_heal', qty: 2 }], flags: ['mirella.cleanse_unlocked'] },
      },
      cloak: {
        title: 'Der Umhang aus dem Hain',
        journal:
          'Mirella hat mir ihren alten Waldläuferumhang aus dem Elfenhain geschenkt. Aus dem Mondkraut braut sie nun Reinigungstränke – die gibt es ab sofort in ihrer Kräuterstube.',
        status: 'completed',
        reward: { xp: 100, items: [{ id: 'cloak_elven', qty: 1 }], flags: ['mirella.cleanse_unlocked'] },
      },
    },
  },

  // ───────────────────────────── Quest 3 ─────────────────────────────
  {
    id: 'q_ruin',
    title: 'Das Flüstern der Alten Warte',
    giver: 'aldric',
    summary:
      'Seit dem letzten Neumond tanzen blaue Lichter über der Alten Warte im Dämmerwald. Dorfvorsteher Aldric will wissen, was dahintersteckt.',
    stages: [
      {
        id: 'investigate',
        journal:
          'Über der Alten Warte, dem verfallenen Wachturm des Magiers Valdrun, tanzen blaue Lichter. Das ganze Dorf flüstert darüber. Ich will mir die Ruine mit eigenen Augen ansehen.',
        objectives: [
          {
            id: 'reach_ruin',
            type: 'location',
            location: 'loc.ruin',
            text: 'Erkunde die Alte Warte (über die Brücke, an der Mondlichtung vorbei den Hügel hinauf)',
          },
        ],
        next: 'read_tablet',
      },
      {
        id: 'read_tablet',
        journal:
          'Die Alte Warte summt leise – ein Summen, das man mehr in den Zähnen spürt als in den Ohren. Mitten im Hof liegt eine runenverzierte Steinplatte. Vielleicht verrät irgendwo eine Inschrift mehr.',
        objectives: [
          {
            id: 'tablet',
            type: 'flag',
            flag: 'ruin.tablet_read',
            text: 'Finde und lies die Steintafel in der Ruine',
          },
        ],
        next: 'open_seal',
      },
      {
        id: 'open_seal',
        journal:
          'Die Tafel spricht von drei Steinen, die geweckt werden wollen: zuerst der Mond, dann der Fluss, zuletzt die Eiche. „Wer die Ordnung bricht, den weist der Stein zurück.“',
        objectives: [
          {
            id: 'seal',
            type: 'flag',
            flag: 'ruin.seal_open',
            text: 'Berühre die Runensteine in der richtigen Reihenfolge, um das Siegel zu öffnen',
          },
        ],
        next: 'find_source',
      },
      {
        id: 'find_source',
        journal:
          'Mit dumpfem Grollen hat sich das Siegel geöffnet. Eine Treppe führt hinab in die Dunkelheit – und von dort unten kommt das blaue Licht. Valdrun hat seine Gruft sicher nicht unbewacht gelassen. Ich sollte mir den Weg zurück zur Treppe gut merken.',
        objectives: [
          {
            id: 'amulet',
            type: 'item',
            item: 'amulet_star',
            count: 1,
            text: 'Steig in die Gruft hinab und finde die Quelle des Lichts (merk dir den Weg zur Treppe)',
          },
        ],
        next: 'decide',
      },
      {
        id: 'decide',
        journal:
          'Im Steinsarg des Wächters lag ein Amulett, dessen Stein wie ein gefangener Stern glüht. Kaum hatte ich es berührt, kroch mir eisige Kälte in die Knochen – und hinter mir knirschten Gebeine. Die Wächter der Gruft erhoben sich, und ich bin die Treppe hinauf geflohen, so schnell ich konnte. Gegen solche Toten hilft kein Schwert. Was soll nun mit dem Stern geschehen?',
        objectives: [
          {
            id: 'decision',
            type: 'flag',
            flag: 'q_ruin.decided',
            text: 'Entscheide über das Amulett: Schwester Elinor (Tempel) oder Vex (Goldener Krug)',
          },
        ],
        next: 'report',
      },
      {
        id: 'report',
        journal:
          'Das Schicksal des Sternenamuletts ist entschieden. Aldric wartet sicher schon ungeduldig auf meinen Bericht.',
        objectives: [
          {
            id: 'report',
            type: 'flag',
            flag: 'q_ruin.reported',
            text: 'Erstatte Dorfvorsteher Aldric im Rathaus Bericht',
          },
        ],
      },
    ],
    endings: {
      temple: {
        title: 'Im Licht des Morgens',
        journal:
          'Das Sternenamulett ruht nun im Tempel des Morgenlichts, und über der Alten Warte ist es dunkel geworden. Aldric hat mir gedankt, als wäre ihm ein Fels vom Herzen gefallen, und 50 Gold aus der Dorfkasse gezahlt.',
        status: 'completed',
        reward: { gold: 50, xp: 300 },
      },
      vex: {
        title: 'Ein Handel im Schatten',
        journal:
          'Vex hat das Amulett gekauft und zieht mit dem Stern davon. Aldric hat meinen Bericht mit gerunzelter Stirn angehört, mir aber 50 Gold gezahlt. Ob ich je erfahre, was sie damit vorhat?',
        status: 'completed',
        reward: { gold: 50, xp: 300 },
      },
      kept: {
        title: 'Hüter des Sterns',
        journal:
          'Ich trage den Stern nun selbst – gebunden an mein Herz, wie einst Valdrun. Aldric hat mir 50 Gold gezahlt und mich gebeten, gut darauf achtzugeben. Das Tal schläft wieder ruhig.',
        status: 'completed',
        reward: { gold: 50, xp: 300 },
      },
    },
  },

  // ───────────────────────────── Quest 4 ─────────────────────────────
  {
    id: 'q_wool',
    title: 'Wolle für den Winter',
    giver: 'hilde',
    summary: 'Im Weiler Lindenbruch steht der Webstuhl still: Die Herde der Schäferin verläuft sich, seit der Leithammel seine Glocke verloren hat.',
    stages: [
      {
        id: 'bell',
        journal: 'Hilde, die Weberin von Lindenbruch, bekommt keine Wolle mehr. Almas Leithammel hat seine Glocke verloren – Messing, an einem roten Lederband –, irgendwo am Schlehenhag westlich der Weide, Richtung Westhain.',
        objectives: [{ id: 'bell', type: 'item', item: 'sheep_bell', count: 1, text: 'Finde die Glocke des Leithammels am Schlehenhag westlich der Weide' }],
        next: 'alma',
      },
      {
        id: 'alma',
        journal: 'Ich habe die Glocke. Alma ist tagsüber bei ihrer Herde auf der Weide hinter dem Weiler.',
        objectives: [{ id: 'alma', type: 'flag', flag: 'alma.bell_returned', text: 'Bring Alma die Glocke' }],
        next: 'weave',
      },
      {
        id: 'weave',
        journal: 'Hadmar, der Hammel, läutet wieder, und Alma hat mir drei Vliese für Hilde mitgegeben.',
        objectives: [{ id: 'weave', type: 'flag', flag: 'hilde.wool_delivered', text: 'Bring Hilde die Wolle' }],
      },
    ],
    endings: {
      default: {
        title: 'Zweimal gewalkt',
        journal: 'Der Webstuhl von Lindenbruch klappert wieder. Hilde hatte den Umhang schon fertig liegen – moosgrün, schwer, und er riecht nach Weide.',
        status: 'completed',
        reward: { gold: 20, xp: 150, items: [{ id: 'cloak_wool', qty: 1 }] },
      },
    },
  },
  {
    id: 'q_company',
    title: 'Sieben am Feuer',
    giver: 'thorwall',
    summary: 'Östlich der Brücke lagern sieben Reisende am Silberlauf, und das Dorf geht ihnen aus dem Weg. Thorwall bittet darum, mit jedem der sieben zu sprechen – dafür sagt er einen Platz am Feuer zu.',
    stages: [
      {
        id: 'meet',
        journal: 'Östlich der Brücke lagern sieben Reisende am Fluss, und im Dorf weicht man ihnen aus. Wer mit jedem von ihnen einmal spricht, hat abends einen Platz an ihrem Feuer – das sagt Thorwall zu, ihr Wortführer. Tagsüber sind sie im ganzen Tal verstreut: Weststraße, Dämmerwald, Markt, Friedhof, Tempel, Schmiede, Lindenbruch. Abends sitzen sie im Lager.',
        objectives: [
          { id: 'thorwall', type: 'flag', flag: 'met.thorwall', text: 'Thorwall, der Kleriker' },
          { id: 'yaevis', type: 'flag', flag: 'met.yaevis', text: 'Yaevis, die Waldläuferin – tagsüber im Dämmerwald' },
          { id: 'tibba', type: 'flag', flag: 'met.tibba', text: 'Tibba, die Hexenmeisterin – vormittags Markt, nachmittags Friedhof' },
          { id: 'pelaios', type: 'flag', flag: 'met.pelaios', text: 'Pelaios, der Schurke – vormittags im Lager, ab Mittag am Markt' },
          { id: 'milo', type: 'flag', flag: 'met.milo', text: 'Milo, der Schurke – vormittags Markt und Schmiede, nachmittags Lager und Brücke' },
          { id: 'lionora', type: 'flag', flag: 'met.lionora', text: 'Lionora, die Magierin – liest im Tempel oder im Lager' },
          { id: 'allanon', type: 'flag', flag: 'met.allanon', text: 'Allanon, der Druide – morgens an der Weststraße, mittags in Lindenbruch' },
        ],
        next: 'fire',
      },
      {
        id: 'fire',
        journal: 'Ich habe mit allen sieben gesprochen. Thorwall hält Wort – aber am Feuer und vor allen: Abends zwischen halb acht und halb zehn sitzen die sieben vollzählig im Lager östlich der Brücke.',
        objectives: [{ id: 'fire', type: 'flag', flag: 'thorwall.welcomed', text: 'Sprich Thorwall am Feuer an, wenn alle sieben dort sitzen (etwa 19:30 bis 21:30 Uhr)' }],
      },
    ],
    endings: {
      default: {
        title: 'Der achte Platz',
        journal: 'Am Feuer der Gefährten ist ein Platz für mich frei. Milo rückte, Pelaios schob eine Kiste hin, Allanon legte Holz nach. Thorwall hat mir eine gelochte Kupfermünze mit sieben Kerben umgehängt – und gesagt, er stehe in meiner Schuld.',
        status: 'completed',
        reward: { xp: 200, items: [{ id: 'amulet_company', qty: 1 }] },
      },
    },
  },
  // ───────── Rat am Feuer (Version 2.21): die Hauptgeschichte über die Gefährten ─────────
  {
    id: 'q_council',
    title: 'Rat am Feuer',
    giver: 'lionora',
    summary: 'Zwei Sterne fielen in jener Nacht, und einer schläft unter dem Silber. Lionora trägt die Frage an alle sieben heran – beschlossen wird am Feuer.',
    stages: [
      {
        id: 'seat',
        journal: 'Lionora sagt, die Frage nach dem zweiten Stern gehöre ans Feuer der Gefährten. Mitreden kann dort, wer einen Platz hat – den vergibt Thorwall, wenn ich mit allen sieben gesprochen habe („Sieben am Feuer“).',
        objectives: [{ id: 'seat', type: 'flag', flag: 'thorwall.welcomed', text: 'Hab einen Platz am Feuer der Gefährten („Sieben am Feuer“)' }],
        next: 'council',
      },
      {
        id: 'council',
        journal: 'Ich habe einen Platz am Feuer. Wenn alle sieben im Lager sitzen – abends zwischen halb acht und halb zehn –, trage ich Lionoras Frage bei Thorwall vor.',
        objectives: [{ id: 'council', type: 'flag', flag: 'thorwall.council', text: 'Trag Lionoras Frage am Feuer vor, wenn alle sieben dort sitzen (etwa 19:30 bis 21:30 Uhr)' }],
      },
    ],
    endings: {
      default: {
        title: 'Erst fragen, dann graben',
        journal: 'Der Rat hat beschlossen: Zuständig ist der Vorsteher – ich spreche mit Aldric, bevor einer den Hang zum Silberstollen betritt. Milo sucht den Wetterschacht, Yaevis liest das Mundloch, Lionora und Tibba bleiben an der Frage, was im Jahr zwischen Fall und Schließen geschah. Pelaios hält das Seil, Allanon geht voraus. Jeder der sieben hat mir etwas für den Weg nach unten dazugelegt.',
        status: 'completed',
        reward: { xp: 300, items: [{ id: 'smoke_ball', qty: 1 }, { id: 'spark_powder', qty: 1 }, { id: 'linden_tea', qty: 2 }, { id: 'potion_heal_small', qty: 2 }, { id: 'torch', qty: 2 }, { id: 'rope', qty: 1 }] },
      },
    },
  },
  // ───────── Questlinien der sieben Gefährten (Version 2.20) ─────────
  {
    // Folgeaufträge aus dem Rat am Feuer (Version 2.22): Milo sucht den Wetterschacht, Pelaios gibt das Seil
    id: 'q_shaft',
    title: 'Wo die Luft zieht',
    giver: 'milo',
    summary: 'Ein Stollen, den jemand zumacht, hat einen Eingang – und irgendwo zieht die Luft. Milo geht nirgends hinein, wo es nur einen Weg hinaus gibt.',
    stages: [
      {
        id: 'find',
        journal: 'Milo will den Wetterschacht des Silberstollens finden, bevor einer von uns hineingeht. Er liegt irgendwo am Nordhang über dem Mundloch. Die Luft verrät ihn: eine Fackelflamme, die sich neigt, oder ein Auge für das, was im Farn nicht stimmt.',
        objectives: [{ id: 'find', type: 'flag', flag: 'q_shaft.found', text: 'Finde am Nordhang über dem Mundloch die Stelle, an der die Luft aus dem Berg zieht' }],
        next: 'rope',
      },
      {
        id: 'rope',
        journal: 'Unter alten Bohlen im Farn liegt der Wetterschacht: kaum schulterbreit und tiefer, als ein Stein fällt, bis man ihn hört. Ohne ein festes Seil ist das kein Weg. Seile sind Pelaios’ Sache.',
        objectives: [{ id: 'rope', type: 'flag', flag: 'pelaios.rope_given', text: 'Frag Pelaios nach einem Seil für den Schacht' }],
        next: 'anchor',
      },
      {
        id: 'anchor',
        journal: 'Pelaios hat mir ein Knotenseil gegeben, alle zwei Ellen ein Knoten: „Nicht für hinunter. Für hinauf, wenn die Hände nass sind.“ Neben dem Schacht steckt ein alter Eichenpflock im Hang. Dort mache ich es fest.',
        objectives: [{ id: 'anchor', type: 'flag', flag: 'q_shaft.roped', text: 'Mach das Knotenseil am Pflock neben dem Wetterschacht fest' }],
        next: 'tell',
      },
      {
        id: 'tell',
        journal: 'Das Seil hängt im Wetterschacht. Es endet in einer gemauerten Kammer – der Stollen hat jetzt einen zweiten Ausgang. Milo wird das hören wollen.',
        objectives: [{ id: 'tell', type: 'flag', flag: 'milo.shaft_done', text: 'Sag Milo, dass der zweite Ausgang offen ist' }],
      },
    ],
    endings: {
      default: {
        title: 'Zwei Wege hinaus',
        journal: 'Der Silberstollen hat einen zweiten Ausgang: den Wetterschacht am Nordhang, mit Pelaios’ Knotenseil am Eichenpflock. Milo ist danach zum ersten Mal ruhig sitzen geblieben, als vom Hinuntergehen die Rede war.',
        status: 'completed',
        reward: { xp: 260, items: [{ id: 'gem_amber', qty: 1 }, { id: 'torch', qty: 1 }] },
      },
    },
  },
  {
    // Yaevis liest das Mundloch; die dritte Spur führt ins Dorf – zu Aldric
    id: 'q_tracks',
    title: 'Wer vor uns da war',
    giver: 'yaevis',
    summary: 'Am Mundloch des Silberstollens führen Abdrücke hinein und wieder heraus. Yaevis will wissen, wer dort ein und aus geht, bevor einer von uns es tut.',
    stages: [
      {
        id: 'read',
        journal: 'Yaevis hat mir gezeigt, wie man eine Spur liest: erst die Ränder, dann die Tiefe, dann das, was fehlt. Am Mundloch des Silberstollens soll ich drei Stellen ansehen – am Gleis, an der Halde und unten am Pfad.',
        objectives: [
          { id: 'in', type: 'flag', flag: 'q_tracks.in', text: 'Lies die Abdrücke am Gleis vor dem Mundloch' },
          { id: 'out', type: 'flag', flag: 'q_tracks.out', text: 'Lies die Abdrücke östlich der Abraumhalde' },
          { id: 'boots', type: 'flag', flag: 'q_tracks.boots', text: 'Lies die Abdrücke unten am Pfad' },
        ],
        next: 'tell',
      },
      {
        id: 'tell',
        journal: 'Drei Spuren: kleine nackte Füße am Gleis, dieselben mit Last an der Halde – und unten am Pfad Stiefel und ein Stock. Wer immer das war, ist stehen geblieben und hat zurückgeschaut. Yaevis soll hören, was ich gesehen habe.',
        objectives: [{ id: 'tell', type: 'flag', flag: 'yaevis.tracks_read', text: 'Berichte Yaevis, was du am Mundloch gelesen hast' }],
        next: 'aldric',
      },
      {
        id: 'aldric',
        journal: 'Yaevis sagt: Die Stiefel kommen aus dem Dorf. Jemand geht nachts bis ans Tor des Stollens, bleibt stehen, sieht zurück zu den Lichtern und kehrt um – jede Nacht, immer mit Stock. Thorwall wollte ohnehin, dass ich mit dem Vorsteher spreche, bevor einer von uns den Hang betritt.',
        objectives: [{ id: 'aldric', type: 'flag', flag: 'aldric.night_admitted', text: 'Sprich mit Dorfvorsteher Aldric über die Spur am Mundloch' }],
        next: 'back',
      },
      {
        id: 'back',
        journal: 'Es war Aldric. Er geht jede Nacht bis ans Tor und horcht – aus Sorge um das Dorf, nicht aus Angst vor dem Stollen. Die Sieben haben seinen Segen für den Hang. Das richte ich Yaevis aus.',
        objectives: [{ id: 'back', type: 'flag', flag: 'yaevis.tracks_done', text: 'Richte Yaevis aus, was Aldric gesagt hat' }],
      },
    ],
    endings: {
      default: {
        title: 'Der zurückschaut',
        journal: 'Yaevis hat am Mundloch drei Spuren gelesen, und die dritte führte ins Rathaus: Aldric horcht jede Nacht am Stollentor. Er hat den Gefährten den Hang freigegeben. Yaevis wacht seither nachts dort, wo er stand – damit er schlafen kann.',
        status: 'completed',
        reward: { xp: 260, gold: 15 },
      },
    },
  },
  {
    // Lionoras Frage aus dem Rat: Was geschah im Jahr zwischen dem Fall und dem Schließen? (mit Thorwall und Tibba)
    id: 'q_year',
    title: 'Das Jahr dazwischen',
    giver: 'lionora',
    summary: 'Im Jahr 97 fielen zwei Sterne, im Jahr 98 ließ Valdrun den Stollen schließen. Lionora will wissen, was in dem Jahr dazwischen geschah – vorher ist jede Antwort unter dem Silber geraten.',
    stages: [
      {
        id: 'sources',
        journal: 'Lionora hat drei Kiesel hingelegt: einen für das, was die Zwerge wissen, einen für das, was das Dorf aufgeschrieben hat, und einen für das, was man nur spürt. Die Zwerge haben vor ihrer vermauerten Kammer im Silberstollen etwas in die Wand geschlagen. Das Dorf hat ein Ratsbuch im Archiv über dem Ratssaal. Und Tibba fragt man am besten erst, wenn man selbst dort unten gestanden hat.',
        objectives: [
          { id: 'marks', type: 'flag', flag: 'q_year.marks', text: 'Sieh dir im Silberstollen die Wand der Vorkammer an (vor der Schatzkammer)' },
          { id: 'runes', type: 'flag', flag: 'thorwall.read_marks', text: 'Lass Thorwall die Runenzeile lesen' },
          { id: 'ledger', type: 'flag', flag: 'q_year.ledger', text: 'Lies im Archiv des Rathauses das Ratsbuch der Jahre 97 und 98' },
          { id: 'tibba', type: 'flag', flag: 'tibba.year_seen', text: 'Erzähl Tibba, was du in der Vorkammer gesehen hast' },
        ],
        next: 'answer',
      },
      {
        id: 'answer',
        journal: 'Zwölf Reihen Kerben und ein Hocker unter jeder. Zwölf Laternengänge im Ratsbuch. Und Tibbas Satz: Die Mauer ist für uns, nicht für ihn. Das sind drei Kiesel. Lionora wartet darauf.',
        objectives: [{ id: 'answer', type: 'flag', flag: 'lionora.year_answered', text: 'Bring Lionora die drei Antworten' }],
      },
    ],
    endings: {
      default: {
        title: 'Er ist hingegangen',
        journal: 'Valdrun hätte den zweiten Stern heraufholen können. Er wollte nicht: Zwei an einem Ort halten einander wach. Stattdessen ging er ein Jahr lang zu jedem dunklen Mond in den Stollen und saß die Nacht bei ihm, bis er schlief. Dann erst mauerten die Zwerge – ohne Hammer. Das ist die Antwort auf Lionoras Frage, und sie ist nicht geraten.',
        status: 'completed',
        reward: { xp: 300, items: [{ id: 'linden_tea', qty: 1 }] },
      },
    },
  },
  {
    id: 'q_thorwall',
    title: 'Die dritte Fuge',
    giver: 'thorwall',
    summary: 'Am Westende der Silberlaufbrücke sitzt eine Fuge anders als alle übrigen. Thorwall will wissen, was die Zwerge vom Grauen Joch dahinter verschlossen haben.',
    stages: [
      {
        id: 'joint',
        journal: 'Thorwall hat eine klare Abmachung getroffen: Ich sehe mir die dritte Fuge von unten am westlichen Widerlager der Brücke an (flussaufwärts, an der Nordseite) und bringe ihm, was darin liegt; er sagt mir, was es ist. Mit Gewalt geht sie nicht auf – Milo weiß, wie man so etwas öffnet.',
        objectives: [{ id: 'joint', type: 'flag', flag: 'q_thorwall.opened', text: 'Öffne die dritte Fuge am Westende der Brücke (Milo kennt den Griff)' }],
        next: 'show',
      },
      {
        id: 'show',
        journal: 'Hinter dem Stein lag ein Keil aus dunkler Bronze, in Wachstuch gewickelt und voller Zeichen.',
        objectives: [{ id: 'show', type: 'flag', flag: 'thorwall.vouched', text: 'Bring Thorwall den Bronzekeil' }],
      },
    ],
    endings: {
      default: {
        title: 'Für die, die nach dem Wächter kommen',
        journal: 'Ein Schlusskeil der Baumeister vom Grauen Joch: „Gebaut für die, die nach dem Wächter kommen.“ Die Zwerge wussten, dass Valdrun nicht ewig wachen würde. Thorwall hält Wort – der Schmied kommt mir fortan beim Preis entgegen.',
        status: 'completed',
        reward: { gold: 25, xp: 180 },
      },
    },
  },
  {
    id: 'q_milo',
    title: 'Der zweite Vorschlag',
    giver: 'milo',
    summary: 'Brakk braucht einen Tragriemen, Hilde will Salz, und jeder will zuerst haben und dann geben. Milo sucht jemanden, der beide fragt.',
    stages: [
      {
        id: 'hilde',
        journal: 'Milo vermittelt ein Geschäft: Hilde in Lindenbruch soll dem Hausierer Brakk einen Tragriemen weben und will dafür Steinsalz. Ich frage beide, was jeder zuerst will – und verspreche nichts, bevor ich wieder bei Milo war.',
        objectives: [{ id: 'hilde', type: 'flag', flag: 'hilde.strap_asked', text: 'Frag Hilde, die Weberin (vormittags Markt, sonst Lindenbruch)' }],
        next: 'brakk',
      },
      {
        id: 'brakk',
        journal: 'Hilde webt den Riemen, will aber zuerst das Salz für ihr Färbebad.',
        objectives: [{ id: 'brakk', type: 'flag', flag: 'brakk.strap_asked', text: 'Frag Brakk, den Hausierer (Linde, Markt, Wegkreuz, abends im Krug)' }],
        next: 'second',
      },
      {
        id: 'second',
        journal: 'Brakk gibt das Salz erst her, wenn der Riemen da ist. Es steckt fest – genau, wie Milo gewettet hat.',
        objectives: [{ id: 'second', type: 'flag', flag: 'milo.deal_done', text: 'Geh zurück zu Milo: Was ist der zweite Vorschlag?' }],
      },
    ],
    endings: {
      advance: {
        title: 'Ausgelegt',
        journal: 'Ich habe das Salz ausgelegt. Brakk mag keine Schulden und hat gut gezahlt; Hilde webt, und Milo hat nur Bescheid gesagt.',
        status: 'completed',
        reward: { gold: 35, xp: 160 },
      },
      fence: {
        title: 'Auf dem Weidezaun',
        journal: 'Beide legen ihre Ware mittags bei Alma auf den Zaun, gleichzeitig. Keiner schuldet keinem etwas – und Alma hat etwas zu erzählen.',
        status: 'completed',
        reward: { gold: 15, xp: 160, items: [{ id: 'salt_pretzel', qty: 3 }] },
      },
    },
  },
  {
    id: 'q_pelaios',
    title: 'Quitt',
    giver: 'pelaios',
    summary: 'Pelaios nennt, was zu tun ist, was es bringt und wann man quitt ist: drei Heringe, ein Seil, zwölf Gold.',
    stages: [
      {
        id: 'pegs',
        journal: 'Abgemacht mit Pelaios: An jedem der drei Zelte im Lager den Hering auf der Wetterseite nachschlagen und ein Seil besorgen (Krämer oder Hausierer). Lohn zwölf Gold. Quitt sind wir, wenn der dritte Hering sitzt und das Seil bei ihm liegt.',
        objectives: [
          { id: 'peg1', type: 'flag', flag: 'q_pelaios.peg1', text: 'Hering am südlichen Zelt nachschlagen' },
          { id: 'peg2', type: 'flag', flag: 'q_pelaios.peg2', text: 'Hering am östlichen Zelt nachschlagen' },
          { id: 'peg3', type: 'flag', flag: 'q_pelaios.peg3', text: 'Hering am westlichen Zelt nachschlagen' },
          { id: 'rope', type: 'item', item: 'rope', count: 1, text: 'Ein Seil besorgen' },
        ],
        next: 'report',
      },
      {
        id: 'report',
        journal: 'Alle drei Heringe sitzen, das Seil habe ich.',
        objectives: [{ id: 'report', type: 'flag', flag: 'pelaios.quitt', text: 'Bring Pelaios das Seil' }],
      },
    ],
    endings: {
      default: {
        title: 'Nicht elf, nicht dreizehn',
        journal: 'Pelaios hat jeden Hering mit dem Fuß geprüft und das Seil Elle für Elle. Zwölf Gold, wie abgemacht. Wir sind quitt – und er weiß jetzt, dass ich nicht nachverhandle.',
        status: 'completed',
        reward: { gold: 12, xp: 140, items: [{ id: 'smoke_ball', qty: 1 }] },
      },
    },
  },
  {
    id: 'q_tibba',
    title: 'Selbst gesehen',
    giver: 'tibba',
    summary: 'Der halbe Markt weiß, dass es an der Alten Warte flüstert – gesehen hat es keiner. Tibba will einen Zeugen, der selbst dort stand.',
    stages: [
      {
        id: 'see',
        journal: 'Ich gehe selbst zur Alten Warte im Dämmerwald. Tibba wird mich ausfragen: wo ich stand, was ich zuerst gehört und was ich zuerst gesehen habe. Der Aufgang genügt ihr; hinein muss ich nicht.',
        objectives: [{ id: 'see', type: 'location', location: 'loc.ruin', text: 'Geh zur Alten Warte und sieh selbst nach' }],
        next: 'tell',
      },
      {
        id: 'tell',
        journal: 'Ich stand am Aufgang zur Alten Warte. Das Flüstern kam nicht aus den Mauern.',
        objectives: [{ id: 'tell', type: 'flag', flag: 'tibba.told_ruin', text: 'Berichte Tibba, was du selbst gesehen hast' }],
        next: 'mark',
      },
      {
        id: 'mark',
        journal: 'Tibba hat mir ein Stück Kreide mit ihrem eigenen Zeichen gegeben. Ich soll es am ersten Stein des Aufgangs zur Alten Warte in einem Zug nachziehen und zusehen, was damit geschieht.',
        objectives: [{ id: 'mark', type: 'flag', flag: 'q_tibba.marked', text: 'Zieh Tibbas Zeichen am ersten Stein des Aufgangs nach' }],
        next: 'answer',
      },
      {
        id: 'answer',
        journal: 'Die Kreidelinie ist an einer einzigen Stelle von selbst verblasst – oben links, wo zwei Striche sich kreuzen.',
        objectives: [{ id: 'answer', type: 'flag', flag: 'tibba.answered', text: 'Sag Tibba, was mit dem Zeichen geschehen ist' }],
      },
    ],
    endings: {
      default: {
        title: 'An einer Stelle',
        journal: 'Was an der Alten Warte liegt, bricht keine Bindung – es lockert sie, an genau einem Punkt. Tibba wurde schneller, dann sehr still. „Sie hat es auch gesehen. Es gefällt ihr nicht“, sagte sie. „Das ist die beste Nachricht seit dem Pass.“',
        status: 'completed',
        reward: { xp: 200, items: [{ id: 'spark_powder', qty: 2 }] },
      },
    },
  },
  {
    id: 'q_yaevis',
    title: 'Fyras Spur',
    giver: 'yaevis',
    summary: 'Fyra war am Morgen nicht am Ufer. Yaevis nimmt den Waldrand und bittet darum, das Flussufer südlich des Lagers abzusuchen.',
    stages: [
      {
        id: 'track',
        journal: 'Yaevis war sehr genau: Fyra lag zuletzt bei Milo am Feuer, vor der Dämmerung. Pelaios hörte auf Wache ein Schnappen, flussabwärts. Ein erschrockener Fuchs läuft am Wasser entlang, nie über offenes Gras. Ich suche das Ostufer ab, vom Lager nach Süden. Wenn ich sie finde: erst hinsetzen. Fyra zu mir kommen lassen.',
        objectives: [
          { id: 't1', type: 'flag', flag: 'q_yaevis.track1', text: 'Suche am Ufer südwestlich des Lagers nach Spuren' },
          { id: 't2', type: 'flag', flag: 'q_yaevis.track2', text: 'Folge der Spur weiter flussabwärts' },
        ],
        next: 'snare',
      },
      {
        id: 'snare',
        journal: 'Die Spur verlässt das Ufer und führt nach Südosten, auf den Rand des Südforsts zu. Die Abdrücke stehen jetzt weit auseinander – sie ist gerannt.',
        objectives: [{ id: 'snare', type: 'flag', flag: 'q_yaevis.freed', text: 'Finde Fyra am Rand des Südforsts' }],
        next: 'return',
      },
      {
        id: 'return',
        journal: 'Fyra hing mit einer Vorderpfote in einer Hasenschlinge. Ich habe mich hingesetzt und gewartet, bis sie kam. Dann war die Schlinge schnell gelöst – und Fyra schneller fort als ich.',
        objectives: [{ id: 'return', type: 'flag', flag: 'yaevis.fyra_home', text: 'Sag Yaevis, dass Fyra frei ist' }],
      },
    ],
    endings: {
      default: {
        title: 'Erst hinsetzen',
        journal: 'Fyra liegt wieder auf Lionoras Büchern, als wäre nichts gewesen. Yaevis hat ausgeatmet – zum ersten Mal, seit ich sie kenne – und mir einen Fuchs aus Eschenholz gegeben, den sie im ersten Winter geschnitzt hat.',
        status: 'completed',
        reward: { xp: 220, items: [{ id: 'amulet_fox', qty: 1 }] },
      },
    },
  },
  {
    id: 'q_lionora',
    title: 'Die ungestellte Frage',
    giver: 'lionora',
    summary: 'Alle im Tal wissen, wo der Stern gefallen ist. Lionora fragt, wer eigentlich gesehen hat, dass es ein Stern war.',
    stages: [
      {
        id: 'sources',
        journal: 'Lionora will nicht wissen, was die Texte sagen, sondern wer in ihnen spricht. Zwei genügen ihr: die Chronik im Rathaus und die Steintafel am Aufgang zur Alten Warte. Ich soll sie selbst lesen.',
        objectives: [
          { id: 'chronicle', type: 'flag', flag: 'main.chronicle_read', text: 'Lies die Chronik von Eichenfurt im Rathaus' },
          { id: 'tablet', type: 'flag', flag: 'ruin.tablet_read', text: 'Lies die verwitterte Steintafel an der Alten Warte' },
        ],
        next: 'answer',
      },
      {
        id: 'answer',
        journal: 'Beide Texte gelesen. In beiden spricht Valdrun – und am Rand der Chronik steht etwas in anderer Tinte.',
        objectives: [{ id: 'answer', type: 'flag', flag: 'lionora.answered', text: 'Berichte Lionora, wer in den Texten spricht' }],
      },
    ],
    endings: {
      default: {
        title: 'Wo ist der zweite?',
        journal: 'Es gibt nur einen Zeugen: Valdrun. Alle anderen haben abgeschrieben. Aber am Rand der Chronik steht „Zwei fielen in jener Nacht“. Lionora hat drei Kiesel nebeneinandergelegt und lange den dritten angesehen. Die Frage ist nicht mehr, ob es ein Stern war – sondern wo der zweite ist.',
        status: 'completed',
        reward: { gold: 20, xp: 220 },
      },
    },
  },
  {
    id: 'q_allanon',
    title: 'Was ich übersehe',
    giver: 'allanon',
    summary: 'Almas Schafe stehen nachts am Zaun und sehen nach Norden. Allanon hat am Wolfspfad eine Wölfin gesehen – und traut seinem eigenen Blick nicht.',
    stages: [
      {
        id: 'watch',
        journal: 'Allanon war am Morgen am Wolfspfad und ist umgekehrt. „Bei Wölfen sehe ich nur den Wolf“, sagt er. Ich soll hingehen, am Wegrand bleiben – nicht den Pfad hinauf – und ihm sagen, was er übersehen hat. Der Pfad zweigt nördlich von der Weststraße ab, ein Stück hinter dem Wegweiser nach Lindenbruch.',
        objectives: [{ id: 'watch', type: 'flag', flag: 'q_allanon.watched', text: 'Beobachte den Wolfspfad vom Wegrand aus' }],
        next: 'talk',
      },
      {
        id: 'talk',
        journal: 'Die Wölfin lahmt auf der linken Vorderpfote. Hinter ihr, im Farn, sind zwei Welpen. Sie hat nicht die Schafe angesehen – sie stand zwischen dem Pfad und ihren Jungen.',
        objectives: [{ id: 'talk', type: 'flag', flag: 'allanon.corrected_path', text: 'Sag Allanon, was du gesehen hast' }],
      },
    ],
    endings: {
      default: {
        title: 'Lass sie erst zeigen, was sie will',
        journal: 'Allanon hat sich auf die Bank gesetzt und eine Weile nichts gesagt. Dann: „Ich habe mich geirrt, und zwar gründlich.“ Er spricht mit Alma, damit sie den Zaun nachts nicht mit Feuer sichert – das triebe eine lahme Wölfin nur näher an ihre Jungen.',
        status: 'completed',
        reward: { xp: 200, items: [{ id: 'linden_tea', qty: 3 }] },
      },
    },
  },
  {
    id: 'q_reply',
    title: 'Antwort aus dem Archiv',
    giver: 'marek',
    summary: 'Das Archiv von Hohenstein hat auf Gundulas Brief geantwortet – mit drei Siegeln.',
    stages: [
      {
        id: 'deliver',
        journal: 'Marek hat mir einen dicken Brief aus dem Archiv von Hohenstein gegeben. Er ist für Gundula – und Marek möchte ihn ihr lieber nicht selbst bringen.',
        objectives: [{ id: 'letter', type: 'flag', flag: 'gundula.read_reply', text: 'Bring Gundula den Brief aus dem Archiv' }],
        next: 'tell',
      },
      {
        id: 'tell',
        journal: 'Der Vertrag hat eine zweite Hälfte: Im Archiv liegt die bergseitige Abschrift, und sie nennt einen zweiten Steinkreis jenseits des Passes, über den Salzstollen. Niemand hält ihn. Ilvara muss das erfahren.',
        objectives: [{ id: 'tell', type: 'flag', flag: 'ilvara.knows_second', text: 'Sag Ilvara am Steinkreis, was im Archiv liegt' }],
      },
    ],
    endings: {
      default: {
        title: 'Die andere Hälfte',
        journal: 'Ilvara wusste von dem zweiten Kreis – und dachte, ihre Geschwister vom Berg schwiegen nur. Die talseitige Hälfte des Vertrags ist gehalten. Die andere liegt hinter dem Pass, bei Hohenstein. Wenn die Straße frei ist, führt dort ein Weg weiter.',
        status: 'completed',
        reward: { gold: 15, xp: 180 },
      },
    },
  },
  {
    id: 'q_salt',
    title: 'Salz für das Tal',
    giver: 'marek',
    summary: 'Die Salzstraße ist wieder offen, aber niemand weiß mehr, was das Tal braucht. Marek will Bestellungen aus dem Dorf.',
    stages: [
      {
        id: 'ask',
        journal:
          'Marek Salzfuhr will wissen, welches Salz die nächsten Wagen laden sollen. Ich frage im Dorf: den Schmied Thorgrim, die Kräuterfrau Mirella und Schwester Elinor im Tempel.',
        objectives: [
          { id: 'smith', type: 'flag', flag: 'thorgrim.salt_order', text: 'Frag Thorgrim in der Schmiede' },
          { id: 'herbs', type: 'flag', flag: 'mirella.salt_order', text: 'Frag Mirella in der Kräuterstube' },
          { id: 'temple', type: 'flag', flag: 'elinor.salt_order', text: 'Frag Schwester Elinor im Tempel' },
        ],
        next: 'report',
      },
      {
        id: 'report',
        journal: 'Härtesalz für die Esse, grobes Salz und Salzblüte für die Kräuterstube, feines weißes für die Tempelschwelle. Marek wartet am Alten Zollhaus.',
        objectives: [{ id: 'report', type: 'flag', flag: 'marek.orders_reported', text: 'Bring Marek die Bestellungen' }],
      },
    ],
    endings: {
      default: {
        title: 'Steht an der Bordwand',
        journal: 'Marek hat die drei Bestellungen mit Kreide an die Bordwand geschrieben. Die nächsten Wagen laden richtig – und ich zahle bei ihm ab heute, was ein Fuhrmann zahlt.',
        status: 'completed',
        reward: { gold: 25, xp: 140, items: [{ id: 'rock_salt', qty: 2 }] },
      },
    },
  },
  {
    id: 'q_oath',
    title: 'Was Hadmar versprach',
    giver: 'ilvara',
    summary: 'Der Grenzvertrag zwischen Dorf und Wald ist vergessen worden. Am Steinkreis wartet jemand darauf, dass er erneuert wird.',
    stages: [
      {
        id: 'gather',
        journal:
          'Am Steinkreis steht Ilvara, die für „die unter den Kronen“ spricht. Seit niemand mehr die Steine pflegt, hält der Wald nichts mehr, was auf der Seite der Menschen liegt – auch nicht den Hang am Pass. Um den Vertrag zu erneuern, müssen drei Dinge im Kreis liegen: Glut aus Ruprechts Meiler, das Siegel von Hadmars Erben Aldric und eine saubere Abschrift von Gundula.',
        objectives: [
          { id: 'fire', type: 'item', item: 'ember_pot', count: 1, text: 'Feuer: Glut aus Ruprechts Meiler' },
          { id: 'word', type: 'item', item: 'council_seal', count: 1, text: 'Wort: Hadmars Siegel von Aldric im Rathaus' },
          { id: 'script', type: 'item', item: 'oath_copy', count: 1, text: 'Schrift: Abschrift des Vertrags von Gundula' },
        ],
        next: 'renew',
      },
      {
        id: 'renew',
        journal: 'Feuer, Wort und Schrift sind beisammen. Ilvara wartet am Steinkreis – und will über die Bedingungen reden.',
        objectives: [{ id: 'renew', type: 'flag', flag: 'ilvara.oath_done', text: 'Erneuere den Vertrag mit Ilvara am Steinkreis' }],
      },
    ],
    endings: {
      renewed: {
        title: 'Wie Hadmar ihn schloss',
        journal:
          'Die Glut steht in der Mitte des Kreises, das gesiegelte Blatt liegt unter dem Stein. Der Vertrag gilt wieder, wie er war: bis zu den Steinen Feuer und Axt, dahinter der Wald. Ruprecht geht im Frühjahr mit der Bürste hinauf, und am Pass soll es bis zum Herbst still werden.',
        status: 'completed',
        reward: { gold: 60, xp: 260 },
      },
      yielded: {
        title: 'Mehr, als verlangt war',
        journal:
          'Die Glut steht in der Mitte des Kreises, das gesiegelte Blatt liegt unter dem Stein – und der Hang zwischen Kreis und Meiler gehört wieder dem Wald. Ruprecht schlägt sein Holz künftig weiter nördlich. Dafür hält der Wald nun auch, was jenseits des Passes liegt. Ilvara hat mir ein Blatt geschenkt, das nicht welkt.',
        status: 'completed',
        reward: { gold: 20, xp: 300, items: [{ id: 'amulet_leaf', qty: 1 }] },
      },
    },
  },
  {
    id: 'q_circle',
    title: 'Die schweigenden Steine',
    giver: 'ruprecht',
    summary: 'Im Südforst steht ein Steinkreis, älter als das Dorf. Auf dem Mittelstein ist etwas eingeschlagen, das niemand mehr lesen kann.',
    stages: [
      {
        id: 'find',
        journal:
          'Ruprecht meidet den Steinkreis im Südforst, wie schon sein Vater. Auf dem Mittelstein sollen Zeichen stehen. Er hat mir Kohle und Pergament mitgegeben; der Pfad beginnt hinter seiner Hütte und führt den Hügel hinauf.',
        objectives: [{ id: 'reach', type: 'location', location: 'loc.stonecircle', text: 'Finde den Steinkreis im Südforst (Pfad hinter der Köhlerhütte)' }],
        next: 'rub',
      },
      {
        id: 'rub',
        journal: 'Acht Steine im Kreis, einer in der Mitte. Die Inschrift ist zu verwittert, um sie zu lesen – aber abreiben lässt sie sich.',
        objectives: [{ id: 'rub', type: 'flag', flag: 'q_circle.rubbed', text: 'Reibe die Inschrift des Mittelsteins ab' }],
        next: 'read',
      },
      {
        id: 'read',
        journal: 'Ich habe die Zeichen schwarz auf Pergament. Ruprecht sagt, die Zöllnerin an der Hohensteiner Straße liest alles, was nicht wegläuft.',
        objectives: [{ id: 'read', type: 'flag', flag: 'gundula.translated', text: 'Lass die Abreibung von der Zöllnerin im Alten Zollhaus lesen' }],
      },
    ],
    endings: {
      archive: {
        title: 'Nummer eins im Verzeichnis',
        journal:
          'Ein Grenzvertrag zwischen den ersten Siedlern und dem Wald: bis zu den Steinen Feuer und Axt, dahinter der Wald. Die Abreibung liegt jetzt bei Gundula, bis der Pass frei ist und sie ins Archiv von Hohenstein kann.',
        status: 'completed',
        reward: { gold: 45, xp: 150 },
      },
      oath: {
        title: 'Wer den Kreis hält',
        journal:
          'Ein Grenzvertrag zwischen den ersten Siedlern und dem Wald: „Wer den Kreis hält, dem geht das Feuer nicht aus.“ Ruprecht hat ihn über den Kamin gehängt und will im Frühjahr wieder das Moos von den Steinen bürsten, wie sein Vater.',
        status: 'completed',
        reward: { gold: 10, xp: 170, items: [{ id: 'honey_cake', qty: 2 }, { id: 'torch', qty: 1 }] },
      },
    },
  },
  {
    id: 'q_delivery',
    title: 'Kohle für die Esse',
    giver: 'ruprecht',
    summary: 'Der erste Sack Holzkohle aus Ruprechts neu entzündetem Meiler muss zu Thorgrim in die Schmiede.',
    stages: [
      {
        id: 'deliver',
        journal: 'Ruprecht hat mir den ersten Sack Kohle mitgegeben – aufrecht tragen, sonst zerbröselt die Hälfte. Thorgrim wartet in der Schmiede am Markt seit Wochen darauf.',
        objectives: [{ id: 'coal', type: 'flag', flag: 'thorgrim.coal_delivered', text: 'Bring den Sack Holzkohle zu Thorgrim in die Schmiede' }],
      },
    ],
    endings: {
      default: {
        title: 'Die Esse brennt',
        journal: 'Thorgrim hat ein Stück Kohle angeschlagen, genickt und mir den Botenlohn in die Hand gezählt. Ruprecht bekommt ein neues Türband – geschmiedet mit seiner eigenen Kohle.',
        status: 'completed',
        reward: { gold: 30, xp: 110 },
      },
    },
  },
  {
    id: 'q_coal',
    title: 'Kalter Meiler',
    giver: 'ruprecht',
    summary: 'Der Meiler des Köhlers Ruprecht am Südforst geht jede Nacht aus. Ohne Holzkohle bleibt bald auch die Schmiede kalt.',
    stages: [
      {
        id: 'gather',
        journal:
          'Ruprecht Schwarzhand, der Köhler am Südforst, bekommt seinen Meiler nicht mehr in Gang – nasser Sommer, nasses Holz. Er braucht Zunderschwamm: graue, hufförmige Pilze an den Birken südlich seiner Hütte. Drei Stück.',
        objectives: [{ id: 'tinder', type: 'item', item: 'tinder', count: 3, text: 'Sammle 3 Zunderschwämme an den Birken im Südforst' }],
        next: 'light',
      },
      {
        id: 'light',
        journal: 'Ich habe drei Zunderschwämme. Der Zündschacht ist die Luke auf der Windseite des Meilers.',
        objectives: [{ id: 'lit', type: 'flag', flag: 'q_coal.lit', text: 'Entzünde den Kohlenmeiler neu' }],
        next: 'report',
      },
      {
        id: 'report',
        journal: 'Aus den Rauchlöchern steigt dünner, weißer Rauch. Der Meiler zieht wieder.',
        objectives: [{ id: 'report', type: 'flag', flag: 'ruprecht.kiln_reported', text: 'Sag Ruprecht Bescheid' }],
      },
    ],
    endings: {
      default: {
        title: 'Weißer Rauch',
        journal:
          'Ruprecht hat lange in den Rauch gesehen und dann tatsächlich gelächelt. In einer Woche bekommt Thorgrim seine Kohle – und ich habe zwei Fackeln, die angeblich nie ausgehen.',
        status: 'completed',
        reward: { gold: 35, xp: 130, items: [{ id: 'torch', qty: 2 }] },
      },
    },
  },
  {
    id: 'q_letter',
    title: 'Ein Brief für die Brückenwache',
    giver: 'aldric',
    summary: 'Dorfvorsteher Aldric hat einen versiegelten Brief für Rhogar, den Wächter an der Silberlaufbrücke.',
    stages: [
      {
        id: 'deliver',
        journal:
          'Aldric hat mir einen versiegelten Brief für Rhogar Flammenschild anvertraut, den Wächter an der Silberlaufbrücke. Was drinsteht, geht mich nichts an – sagt zumindest das Siegel.',
        objectives: [
          {
            id: 'letter',
            type: 'flag',
            flag: 'q_letter.delivered',
            text: 'Bring den Brief zu Rhogar (tagsüber an der Brücke, abends auf Streife im Dorf)',
          },
        ],
      },
    ],
    endings: {
      default: {
        title: 'Botengang erledigt',
        journal:
          'Rhogar hat den Brief gelesen, knapp genickt und mir zehn Goldstücke in die Hand gedrückt. Für seine Verhältnisse war das beinahe ein Freudentanz.',
        status: 'completed',
        reward: { gold: 10, xp: 50 },
      },
    },
  },

  // ───────────────────────────── Quest 5 (Helden & Gefahren) ─────────────────────────────
  {
    id: 'q_wolves',
    title: 'Heulen am Waldrand',
    giver: 'ida',
    summary:
      'Auf Hof Grünwiese holen Wölfe Idas Schafe – drei in zwei Wochen. Irgendwo in der Nähe muss das Rudel seinen Bau haben. Ida will die Tiere los sein, aber sie wünscht ihnen nichts Böses.',
    stages: [
      {
        id: 'find_den',
        journal:
          'Drei Schafe in zwei Wochen, jedes Mal nachts von der Weide geholt. Ida ist mit ihren Nerven am Ende und schläft kaum noch. Am Weidezaun soll es Spuren geben – wer Fährten lesen kann oder ein Händchen für Tiere hat, erkennt vielleicht, woher das Rudel kommt. Idas Vater hat sich auch immer seinen Teil gedacht. Zwei Fleischköder hat sie mir mitgegeben.',
        objectives: [
          {
            id: 'den',
            type: 'location',
            location: 'loc.wolfden',
            text: 'Finde den Wolfsbau (Spuren am Weidezaun südlich des Hofs, oder frag Ida nach dem Heulen)',
          },
        ],
        next: 'deal',
      },
      {
        id: 'deal',
        journal:
          'Da ist er: ein dunkles Loch unter einer Felsnase am Westhang, ringsum zertretenes Gras und abgenagte Knochen. Ein grauer Riese von einem Wolf führt das Rudel an. Töten will ich sie nicht. Ich kann sie verscheuchen – mit Lärm, Feuer oder einem Kampfschrei, und zwar dort, wo der Graue es sieht –, ich kann sie mit Liedern oder ruhigen Händen besänftigen, oder ich werfe ihnen Fleischköder vor den Bau, bis sie satt und friedlich sind. Und wenn sie mich bemerken: weglaufen, bis sie aufgeben.',
        objectives: [
          {
            id: 'pack',
            type: 'encounter',
            encounter: 'enc.wolves_den',
            text: 'Vertreibe oder beruhige das Rudel am Wolfsbau (Lärm und Feuer, Köder oder eine sanfte Gabe)',
          },
        ],
        next: 'return',
      },
      {
        id: 'return',
        journal:
          'Am Westhang ist es still geworden. Kein Heulen mehr, nur der Wind in den Tannen. Ida wird es erst glauben, wenn sie es von mir hört.',
        objectives: [
          {
            id: 'report',
            type: 'flag',
            flag: 'wolves.reported',
            text: 'Berichte Ida auf Hof Grünwiese, was am Wolfsbau geschehen ist',
          },
        ],
      },
    ],
    endings: {
      driven: {
        title: 'Das Rudel zieht weiter',
        journal:
          'Ich habe die Wölfe nicht getötet, sondern vertrieben – mit Lärm und einem Blick, dem selbst Graufell ausgewichen ist. Das Rudel ist über die Berge gezogen und kommt nicht wieder. Ida hat vierzig Gold aus ihrem Strumpf geholt und gesagt, ihr Vater hätte es genauso gemacht.',
        status: 'completed',
        reward: { gold: 40, xp: 200 },
      },
      calmed: {
        title: 'Frieden am Westhang',
        journal:
          'Das Rudel ist geblieben – aber satt und friedlich. Graufell liegt jetzt in der Abendsonne am Westhang und schaut den Schafen nicht einmal mehr nach. Ida hat gelacht und geweint zugleich, mir dreißig Gold und drei Honigkuchen in die Hände gedrückt und gesagt, nun habe sie eben Wachhunde, die sie nicht füttern muss.',
        status: 'completed',
        reward: { gold: 30, xp: 250, items: [{ id: 'honey_cake', qty: 3 }] },
      },
    },
  },

  // ───────────────────────────── Quest 6 (Helden & Gefahren) ─────────────────────────────
  {
    id: 'q_goblins',
    title: 'Die Krummzahn-Bande',
    giver: 'rhogar',
    summary:
      'Goblins überfallen Fuhrwerke auf dem Ostweg. Rhogar darf seinen Posten an der Brücke nicht verlassen – und braucht jemanden, der die Bande aufspürt und aus dem Tal schafft.',
    stages: [
      {
        id: 'find_camp',
        journal:
          'Rhogar hat mir aufgetragen, was er selbst nicht darf: die Bande aufspüren, die auf dem Ostweg Karren plündert. Ein überfallener Wagen liegt noch im Graben östlich der Weggabelung. Dort beginnt die Spur – und sie führt, wenn Rhogar recht hat, nach Norden in den Dämmerwald.',
        objectives: [
          {
            id: 'camp',
            type: 'location',
            location: 'loc.goblin_camp',
            text: 'Finde das Lager der Goblins (Spuren am überfallenen Karren am Ostweg)',
          },
        ],
        next: 'camp',
      },
      {
        id: 'camp',
        journal:
          'Zelte aus Flickenleder, ein qualmendes Feuer, Knochen und gestohlenes Gut – das Lager der Bande im Dämmerwald. Aber für eine ganze Bande ist es zu klein. In einer Kiste am Feuer liegt vielleicht ein Hinweis auf ihr eigentliches Versteck. Die Wachen sind wachsam: Ich muss mich vorbeischleichen, sie ablenken oder mit Lärm und Feuer verscheuchen.',
        objectives: [
          {
            id: 'orders',
            type: 'item',
            item: 'goblin_orders',
            count: 1,
            text: 'Hol dir aus dem Goblinlager einen Hinweis auf das Versteck (schleichen, ablenken oder verscheuchen)',
          },
        ],
        next: 'mine',
      },
      {
        id: 'mine',
        journal:
          'Auf dem Zettel aus dem Lager prangt ein krummer Zahn als Siegel: Alles Beutegut soll ins „Silberloch“ geschafft werden. Das kann nur der alte Silberstollen im Nordwesten sein. Ein rostiges Gittertor versperrt den Eingang – Thorgrim soll einen Schlüssel haben, sonst helfen Dietriche oder kräftige Arme. Krummzahn selbst sitzt sicher in der tiefsten Halle. Goblins sind gierig, eitel und feige: Mit Angst, Gold oder Ehre bringt man jeden zum Abziehen.',
        objectives: [
          {
            id: 'boss',
            type: 'encounter',
            encounter: 'enc.mine_boss',
            text: 'Bring Krummzahn im alten Silberstollen zum Abziehen (Schlüssel bei Thorgrim, sonst Dietrich oder Kraft)',
          },
        ],
        next: 'report',
      },
      {
        id: 'report',
        journal:
          'Krummzahns Bande zieht ab – ohne dass ein Tropfen Blut geflossen ist. Rhogar wird es von mir hören wollen, und zwar mit allen Einzelheiten.',
        objectives: [
          {
            id: 'report',
            type: 'flag',
            flag: 'goblins.reported',
            text: 'Erstatte Rhogar an der Silberlaufbrücke Bericht',
          },
        ],
      },
    ],
    endings: {
      parley: {
        title: 'Ein Handel im Dunkeln',
        journal:
          'Kein Blut, keine Schlacht: Krummzahn ist mit seiner Bande über die Berge abgezogen. Rhogar hat lange geschwiegen und dann gesagt, ein Sieg ohne Tote sei der beste Sieg. Achtzig Gold aus der Wachkasse – und ein Nicken, das bei ihm mehr wiegt als jeder Orden.',
        status: 'completed',
        reward: { gold: 80, xp: 450 },
      },
      paid: {
        title: 'Tribut für den Frieden',
        journal:
          'Ich habe Krummzahn Gold gegeben, und er ist mit seiner Bande über die Berge gezogen. Rhogar hat die Stirn gerunzelt, dann aber gesagt, kein Toter auf beiden Seiten sei mehr wert als jede Münze. Sechzig Gold aus der Wachkasse gleichen es wenigstens aus.',
        status: 'completed',
        reward: { gold: 60, xp: 400 },
      },
    },
  },

  // ───────────────────────────── Quest 7 (Helden & Gefahren) ─────────────────────────────
  {
    id: 'q_prisoner',
    title: 'Verschollen im Stollen',
    giver: 'oswin',
    summary:
      'Oswins Neffe Till ist mit einer Wagenladung Waren nach Hohenstein aufgebrochen und nie dort angekommen. Der Händler sorgt sich mehr, als er zugeben will.',
    stages: [
      {
        id: 'search',
        journal:
          'Oswin hat es mir zwischen zwei Preisangaben gestanden: Till, sein Neffe, ist vor zwölf Tagen mit einem Karren voller Kerzen und Eisenwaren über den Ostweg aufgebrochen. In Hohenstein ist er nie angekommen. Oswin tut, als ginge es ihm um die Ware. Seine Hände zittern trotzdem.',
        objectives: [
          {
            id: 'find',
            type: 'flag',
            flag: 'till.found',
            text: 'Finde heraus, was mit Till geschehen ist (er nahm den Ostweg Richtung Hohenstein)',
          },
        ],
        next: 'free',
      },
      {
        id: 'free',
        journal:
          'Ich habe Till gefunden – eingesperrt in einem Käfig tief im alten Silberstollen, mager und verdreckt, aber am Leben. Krummzahn trägt den Schlüssel am Gürtel. Das Schloss ist alt; mit Diebeswerkzeug und geschickten Fingern oder mit sehr viel Kraft bekäme man es vielleicht auch so auf.',
        objectives: [
          {
            id: 'free',
            type: 'flag',
            flag: 'till.freed',
            text: 'Befreie Till aus dem Käfig (Krummzahns Schlüssel, Diebeswerkzeug oder große Kraft)',
          },
        ],
        next: 'return',
      },
      {
        id: 'return',
        journal:
          'Der Käfig ist offen. Till ist frei und rennt nach Hause, schneller, als ich ihm folgen könnte. Oswin sollte es trotzdem von mir hören.',
        objectives: [
          {
            id: 'return',
            type: 'flag',
            flag: 'q_prisoner.reported',
            text: 'Sag Oswin in seinem Laden, dass Till frei ist',
          },
        ],
      },
    ],
    endings: {
      default: {
        title: 'Heimgekehrt',
        journal:
          'Oswin hat versucht, nicht zu weinen, und ist dabei grandios gescheitert. Fünfzig Gold, Dankbarkeitspreise in seinem Laden – und ein Händedruck, der für einen Gnom erstaunlich kräftig war. Till hat mir später verraten, dass sein Onkel ihn noch nie so lange umarmt hat.',
        status: 'completed',
        reward: { gold: 50, xp: 150, flags: ['oswin.grateful'] },
      },
    },
  },

  // ───────────────────────────── Quest 8 (Helden & Gefahren) ─────────────────────────────
  {
    id: 'q_undead',
    title: 'Ruhelose Gebeine',
    giver: 'elinor',
    summary:
      'Seit das Sternenamulett aus Valdruns Sarg genommen wurde, finden die Toten der Alten Warte keine Ruhe mehr. Schwester Elinor bittet um Hilfe – nicht mit dem Schwert, sondern mit einem alten Ritus.',
    stages: [
      {
        // Ehemals „Bezwinge die Untoten“ – die Stufe bleibt für alte Spielstände bestehen und ist erfüllt,
        // sobald die Alte Warte entdeckt ist (das ist sie immer, wenn das Amulett genommen wurde).
        id: 'slay',
        journal:
          'Elinor sagt, Valdruns Wächter hätten geschworen, den Stern über den Tod hinaus zu hüten. Jetzt, da er fort ist, erheben sie sich, wenn die Sonne sinkt, und suchen ihn zwischen den Mauern der Alten Warte. Kein Schwert bringt sie zur Ruhe – nur das geweihte Öl, das sie mir mitgegeben hat, und die Worte der Morgenandacht.',
        objectives: [
          {
            id: 'ruin',
            type: 'location',
            location: 'loc.ruin',
            text: 'Geh zur Alten Warte, in der sich die Toten nachts erheben',
          },
        ],
        next: 'rite',
      },
      {
        id: 'rite',
        journal:
          'Mitten im Ruinenhof liegen die Gebeine von Valdruns Wächtern, und um sie kriecht die Kälte wie Nebel. Dort muss ich nachts das Öl ausgießen und die alten Worte sprechen – das dauert einige Atemzüge, und die Toten werden es nicht wollen. Licht, Weihwasser, ein Gebet oder ungesehene Schritte halten sie auf Abstand. Wenn sie mich erwischen, laufe ich und versuche es noch einmal.',
        objectives: [
          {
            id: 'rite',
            type: 'flag',
            flag: 'undead.rite_done',
            text: 'Vollzieh nachts den Ritus an den Gebeinen im Ruinenhof (geweihtes Öl; halte die Toten auf Abstand)',
          },
        ],
        next: 'return',
      },
      {
        id: 'return',
        journal:
          'Das Öl ist verbrannt, mit einer Flamme, so hell wie der Morgen. Einer nach dem anderen sind Varn und seine Männer in sich zusammengesunken, still und friedlich, als hätten sie nur auf die Worte gewartet. Die Kälte ist aus den Steinen gewichen. Elinor wird wissen wollen, dass Valdruns Wächter endlich schlafen dürfen.',
        objectives: [
          {
            id: 'return',
            type: 'flag',
            flag: 'q_undead.reported',
            text: 'Berichte Schwester Elinor im Tempel vom Ritus',
          },
        ],
      },
    ],
    endings: {
      default: {
        title: 'Der letzte Wachwechsel',
        journal:
          'Elinor hat für Hauptmann Varn und seine Männer eine Kerze entzündet – die erste seit Jahrhunderten. Dann hat sie mir dreißig Gold gegeben und eine Medaille aus Morgenrotgold um den Hals gelegt. „Damit dich der Morgen immer findet“, hat sie gesagt.',
        status: 'completed',
        reward: { gold: 30, xp: 250, items: [{ id: 'amulet_dawn', qty: 1 }] },
      },
    },
  },

  // ───────────────────────────── Hauptgeschichte ─────────────────────────────
  {
    id: 'q_main',
    title: 'Was aus den Sternen fällt',
    giver: 'aldric',
    summary:
      'Die Lichter über der Alten Warte sind erloschen – doch nachts schimmert der Silberlauf, und der alte Stollen summt. Valdrun schrieb: „Der Stern ruft nach seinesgleichen.“ Etwas hat ihm geantwortet.',
    stages: [
      {
        id: 'omen',
        journal:
          'Aldric schläft nicht besser, seit die Warte dunkel ist: Der Fluss schimmert nachts, der Silberstollen summt, und Thorgrims Amboss klingt falsch. In der Chronik von Eichenfurt im Rathaus stehen Randnotizen aus Valdruns Zeit. Dort fange ich an.',
        objectives: [{ id: 'chronicle', type: 'flag', flag: 'main.chronicle_read', text: 'Lies in der Chronik von Eichenfurt nach (Pult im Rathaus)' }],
        next: 'descend',
      },
      {
        id: 'descend',
        journal:
          '„Zwei fielen in jener Nacht. Einer ruht bei mir. Der andere schläft unter dem Silber.“ So steht es am Rand der Chronik. Ein zweiter Stern – im Alten Silberstollen, den Valdrun schließen ließ. Die Zwerge haben dort eine Kammer vermauert. Ich muss sie finden.',
        objectives: [{ id: 'vault', type: 'location', location: 'loc.mine_vault', text: 'Finde im Alten Silberstollen die Kammer, in der das Silber singt' }],
        next: 'prepare',
      },
      {
        id: 'prepare',
        journal:
          'In der Schatzkammer der Zwerge wächst eine Stufe aus blauem Kristall aus der Silberader und summt, dass mir die Zähne klingen: das Sternenherz. Mit bloßen Händen richte ich hier nichts aus. Elinor kennt die Riten des Morgenlichts, Thorgrim das Mauerwerk der Zwerge – und Vex weiß mehr über gefallene Sterne, als sie zugibt.',
        objectives: [{ id: 'ready', type: 'flag', flag: 'main.ready', text: 'Finde einen Weg, das Sternenherz zur Ruhe zu bringen (Elinor, Thorgrim, Vex – oder die Gefährten am Feuer)' }],
        next: 'rest',
      },
      {
        id: 'rest',
        journal:
          'Ich weiß nun, wie man einen Stern zur Ruhe bringt – vielleicht sogar auf mehr als eine Weise. Was ich in der Schatzkammer tue, lässt sich nicht zurücknehmen. Wer mir noch einen anderen Weg zeigen kann, den sollte ich vorher fragen.',
        objectives: [{ id: 'heart', type: 'flag', flag: 'main.heart_resting', text: 'Kehre in die Schatzkammer zurück und bring das Sternenherz zur Ruhe' }],
        next: 'report',
      },
      {
        id: 'report',
        journal: 'In der Schatzkammer ist es still. Zum ersten Mal seit dreihundert Jahren singt das Silber nicht mehr. Aldric wird wissen wollen, wie es ausgegangen ist.',
        objectives: [{ id: 'report', type: 'flag', flag: 'main.reported', text: 'Berichte Dorfvorsteher Aldric' }],
      },
    ],
    endings: {
      dawn: {
        title: 'Der erste Morgen',
        journal:
          'Ich habe dem Sternenherz zugesprochen, bis es glaubte, es sei Tag geworden. Es schläft nun im Licht einer Kerze, die nicht herunterbrennt. Aldric hat meinen Namen in die Chronik von Eichenfurt geschrieben.',
        status: 'completed',
        reward: { gold: 80, xp: 500 },
      },
      sealed: {
        title: 'Kaltes Eisen, stiller Stein',
        journal:
          'Sechs Keile, von unten nach oben, jeder nur einmal geschlagen. Die Zwergenmauer ist dicht, und kein Ton dringt mehr aus dem Berg. Aldric hat aufgeschrieben, wo der Stern liegt – und meinen Namen dazu.',
        status: 'completed',
        reward: { gold: 80, xp: 500 },
      },
      sold: {
        title: 'Zweihundert Gold und eine offene Frage',
        journal:
          'Das Sternenherz liegt in Vex’ Bleikassette und ist auf dem Weg nach Süden. Das Tal ist still, mein Beutel schwer. Aldric hat es in die Chronik geschrieben, wie es war – mit meinem Namen.',
        status: 'completed',
        reward: { gold: 280, xp: 450 },
      },
      vigil: {
        title: 'Sieben Wachen und eine',
        journal:
          'Wir haben nichts vermauert, nichts verkauft und nichts vorgetäuscht. Sieben Nächte saß je einer der Gefährten beim Sternenherz, wie Valdrun es ein Jahr lang tat. In der achten saß ich dort, und es schlief ein. Aldric hat es in die Chronik geschrieben – mit acht Namen.',
        status: 'completed',
        reward: { gold: 80, xp: 500 },
      },
      keeper: {
        title: 'Hüter zweier Sterne',
        journal:
          'Der zweite Stern hat den ersten gehört und ist ihm gefolgt – zu mir. Mir ist nicht kalt geworden. Valdrun brauchte einen Turm; ich habe nur mich. Aldric hat es in die Chronik geschrieben, mit meinem Namen.',
        status: 'completed',
        reward: { gold: 80, xp: 500 },
      },
    },
  },
];

export const QUEST_MAP: Record<string, QuestDef> = Object.fromEntries(QUESTS.map((q) => [q.id, q]));

/**
 * Hilfsfunktion für Dialoge: Bedingungen „Quest ist aktiv UND steht auf (einer) dieser Stufe(n)“.
 * Der Status wird mitgeprüft, damit abgeschlossene Quests (deren letzte Stufe erhalten bleibt)
 * keine Stufen-Optionen mehr zeigen.
 */
export function atStage(quest: string, ...stages: string[]): Condition[] {
  return [
    { quest, status: 'active' },
    { quest, stage: stages.length === 1 ? stages[0] : stages },
  ];
}
