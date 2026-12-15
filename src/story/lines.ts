// All radio lines, log entries, order thanks and credits (plan 03, section 1.3). EN and DE side by side.
// Pure data. The director (director.ts) decides when a line is shown.
import type { StoryLine, Trigger } from "./types.ts";

type Row = [id: string, voice: StoryLine["voice"], prio: 1 | 2 | 3, trigger: Trigger, en: string, de: string, extra?: Partial<StoryLine>];

const after = (line: string, ms: number): Trigger => ({ kind: "after", line, ms });
const power = (w: number): Trigger => ({ kind: "power", w });
const phase = (p: 1 | 2 | 3 | 4 | 5): Trigger => ({ kind: "phase", phase: p });
const owned = (id: string): Trigger => ({ kind: "owned", id });
const afford = (id: string, share: number): Trigger => ({ kind: "affordable", id, share });
const count = (building: string, n: number): Trigger => ({ kind: "count", building, n });
const ev = (type: Extract<Trigger, { kind: "event" }>["type"], auto?: boolean): Trigger => (auto === undefined ? { kind: "event", type } : { kind: "event", type, auto });
const ring = (n: number): Trigger => ({ kind: "ring", ring: n });

/** build rows of one section; `star1` marks phase lines that only run on star 1 (plan 1.2 rule 4) */
function section(year: number | undefined, star1: boolean, rows: Row[]): StoryLine[] {
  return rows.map(([id, voice, prio, trigger, en, de, extra]) => {
    const l: StoryLine = { id, voice, prio, trigger, en, de };
    if (year !== undefined) l.year = year;
    if (star1) l.star = 1;
    return Object.assign(l, extra);
  });
}

// ---------- Opening and phase 1 (2049) ----------
const OPENING = section(2049, true, [
  ["open.1", "ground", 3, { kind: "start" }, "SAIL-1, Kiruna here. Our grid is failing. Tap your panel.", "SAIL-1, hier Kiruna. Unser Netz fällt aus. Tipp aufs Paneel.", { sets: "opened" }],
  ["open.2", "ground", 3, after("open.1", 6000), "The mission: one watt today. One day, a swarm around the whole Sun.", "Der Auftrag: heute ein Watt. Eines Tages ein Schwarm um die ganze Sonne."],
  ["open.nudge", "ground", 3, { kind: "idle", flagMissing: "panelUnfolded", ms: 9000 }, "Tap the panel. It folds out.", "Tipp aufs Paneel. Es klappt aus."],
]);

const PHASE1 = section(2049, true, [
  ["p1.unfold", "ground", 3, { kind: "flag", flag: "panelUnfolded" }, "Panel open. One watt. Enough for a nightlight.", "Paneel offen. Ein Watt. Reicht für ein Nachtlicht."],
  ["p1.tap", "ground", 3, { kind: "idle", flagMissing: "firstBuy", ms: 7000 }, "Tap the panel to tilt it sunward. Every tap counts.", "Tipp aufs Paneel, dann kippt es zur Sonne. Jeder Tipp zählt."],
  ["p1.buy", "ground", 3, afford("cell", 1), "10 joules. Build a second cell.", "10 Joule. Bau eine zweite Zelle."],
  ["p1.first", "ground", 2, { kind: "flag", flag: "firstBuy" }, "Two cells. Keep building. Every watt reaches us.", "Zwei Zellen. Bau weiter. Jedes Watt kommt bei uns an."],
  ["mark.beam", "ground", 1, power(5), "Beam received. The radio room has light again.", "Strahl empfangen. Der Funkraum hat wieder Licht.", { sets: "beam" }],
  ["mark.lamp", "ines", 2, power(10), "10 watts: a reading lamp. I'm Ines, by the way.", "10 Watt: eine Leselampe. Ich bin übrigens Ines."],
  ["p1.wing", "ines", 3, afford("wing", 0.5), "Panel wings carry six cells each. Worth it.", "Paneelflügel tragen je sechs Zellen. Lohnt sich."],
  ["mark.fridge", "ines", 1, power(100), "100 watts. The canteen fridge is humming.", "100 Watt. Der Kühlschrank in der Kantine brummt."],
  ["p1.flare", "ines", 3, ev("flareSpawned"), "Solar flare! Tap it before it fades.", "Sonneneruption! Tipp sie an, bevor sie verglüht.", { sets: "firstFlareSeen" }],
  // P 3 instead of 2 (plan): it explains the flare's effect (rule 3 "Erklärungen"), and must not fall behind p1.smallsat
  ["p1.flareOk", "ines", 3, ev("flareCaught"), "Seven times the power for 15 seconds. Spend it!", "Siebenfache Leistung für 15 Sekunden. Gib sie aus!"],
  ["p1.flareMiss", "ines", 2, ev("flareMissed"), "Missed it. There will be more.", "Verpasst. Es kommen weitere."],
  // EN deviates from the plan ("small satellites"): the name test needs the building name "Smallsat"
  ["p1.smallsat", "ines", 3, afford("smallsat", 0.5), "We can launch smallsats now. 35 W each.", "Wir können Kleinsatelliten starten. Je 35 W."],
  ["mark.house", "ines", 1, power(1e3), "One kilowatt. A whole house in Kiruna runs on you.", "Ein Kilowatt. Ein ganzes Haus in Kiruna hängt an dir."],
  ["p1.ghost", "ines", 3, count("smallsat", 1), "One satellite won't save a city. We need a station.", "Ein Satellit rettet keine Stadt. Wir brauchen eine Station.", { sets: "stationGhost" }],
  ["p1.out", "ines", 3, owned("station"), "Station modules are going up. Good work, SAIL-1.", "Die Stationsmodule steigen auf. Gute Arbeit, SAIL-1."],
  ["log.1", "log", 2, after("mark.house", 30000), "Power cut at home again. Slept at the station. – I.", "Zu Hause wieder Stromausfall. Auf der Station geschlafen. – I."],
]);

// ---------- Phase 2 (2050) ----------
const PHASE2 = section(2050, true, [
  ["p2.in", "ines", 3, phase(2), "Station online. From here on we build big.", "Station in Betrieb. Ab jetzt bauen wir groß."],
  ["p2.amount", "ines", 3, after("p2.in", 8000), "Bulk orders approved: ×10, ×100, Max.", "Sammelbestellung freigegeben: ×10, ×100, Max."],
  ["p2.why", "ines", 2, after("p2.in", 40000), "Power plants are closing everywhere. You're the new one.", "Überall gehen Kraftwerke vom Netz. Du bist das neue."],
  ["p2.goal", "ines", 3, after("p2.why", 30000), "Humanity runs on 19 terawatts. That's our first target.", "Die Menschheit braucht 19 Terawatt. Das ist unser erstes Ziel."],
  ["p2.log", "ines", 3, after("p2.goal", 20000), "I log every word. Tap any message to read it all.", "Ich schreibe alles mit. Tipp eine Nachricht an, dann liest du alles."],
  ["mark.street", "ines", 1, power(1e4), "Ten kilowatts. The school is warm today.", "Zehn Kilowatt. Die Schule ist heute warm."],
  ["p2.drone", "ines", 3, afford("drone", 0.5), "A maintenance drone could keep building while we sleep.", "Eine Wartungsdrohne könnte weiterbauen, während wir schlafen."],
  ["p2.droneOk", "ines", 3, owned("drone"), "Drone running. It keeps building when you're away.", "Drohne läuft. Sie baut weiter, auch wenn du weg bist."],
  ["mark.village", "ines", 1, power(1e5), "100 kilowatts. A whole village back on the grid.", "100 Kilowatt. Ein ganzes Dorf wieder am Netz."],
  ["p2.ghost", "ines", 3, afford("moon", 0.1), "Launching from Earth costs too much. The Moon is cheaper.", "Starts von der Erde sind zu teuer. Der Mond ist billiger.", { sets: "moonGhost" }],
  ["p2.out", "ines", 3, owned("moon"), "Moon base approved. I'm on the next shuttle.", "Mondbasis genehmigt. Ich fliege mit dem nächsten Shuttle."],
  ["log.2", "log", 2, owned("drone"), "My neighbour's kid asked if the satellite is lonely.", "Das Nachbarskind fragt, ob der Satellit einsam ist."],
]);

// ---------- System lines: once per campaign, on whichever star the system first appears (plan 1.2 rule 4) ----------
const SYSTEM = section(undefined, false, [
  ["p2.queue", "sys", 3, ev("project", true), "Projects are queued. They buy themselves when affordable.", "Projekte sind vorgemerkt und kaufen sich selbst, sobald möglich."],
  ["p3.plant", "ines", 3, afford("plant", 0.5), "Lunar plants burn energy and mass. Worth every tonne.", "Mondkraftwerke brauchen Energie und Masse. Jede Tonne lohnt.", { year: 2053 }],
  ["p3.auto", "ines", 3, owned("stationControl"), "Station control buys power gear for you now.", "Der Stationsleitstand kauft jetzt Energietechnik für dich.", { year: 2053 }],
  ["p4.calib", "ines", 3, afford("calib", 0.5), "Calibration stations aim every sail a little better.", "Kalibrierstationen richten jedes Segel ein wenig besser aus.", { year: 2061 }],
  ["p4.auto", "ines", 3, owned("logisticsAI"), "The logistics AI runs mining and factories now.", "Die Logistik-KI führt jetzt Bergbau und Fabriken.", { year: 2061 }],
  ["p4.film", "ines", 3, { kind: "visible", id: "thinFilm" }, "Mercury needs thin film first. Thick sails won't do.", "Für Merkur brauchen wir erst Dünnfilm. Dicke Segel reichen nicht.", { year: 2061 }],
  ["p5.auto", "ines", 3, owned("swarmControl"), "Swarm control buys upgrades. The dial stays yours.", "Die Schwarmsteuerung kauft Verbesserungen. Der Regler bleibt deins.", { year: 2068 }],
  ["ring.3", "ines", 3, ring(3), "Ring three. Drag to tilt each new ring. Make it yours.", "Ring drei. Zieh, um jeden neuen Ring zu neigen. Mach ihn zu deinem.", { year: 2074 }],
]);

// ---------- Phase 3 (2053) ----------
const PHASE3 = section(2053, true, [
  ["p3.in", "ines", 3, phase(3), "Ines here, Shackleton Crater. I can see Kiruna's lights.", "Hier Ines, Shackleton-Krater. Ich sehe die Lichter von Kiruna."],
  ["p3.mass", "ines", 3, after("p3.in", 6000), "Rovers dig regolith. Big builds need mass, in tonnes.", "Rover graben Regolith. Große Bauten brauchen Masse, in Tonnen."],
  ["p3.orders", "ines", 3, after("p3.mass", 60000), "Small jobs from me between projects. See the order line.", "Zwischen den Projekten kleine Aufträge von mir. Sieh unten nach.", { sets: "ordersOpen" }],
  ["mark.mw", "ines", 1, power(1e6), "One megawatt. Kiruna hospital is off diesel.", "Ein Megawatt. Das Krankenhaus läuft ohne Diesel."],
  ["p3.driver", "ines", 2, count("driver", 1), "The mass driver throws ore off the Moon. No rockets.", "Der Massentreiber wirft Erz vom Mond. Ohne Raketen."],
  ["mark.town", "ines", 1, power(1e7), "Ten megawatts. A small town runs on sunlight.", "Zehn Megawatt. Eine Kleinstadt läuft mit Sonnenlicht."],
  ["p3.ghost", "ines", 3, afford("belt", 0.1), "The Moon is small. The asteroid belt is not.", "Der Mond ist klein. Der Asteroidengürtel nicht.", { sets: "beltGhost" }],
  ["p3.out", "ines", 3, owned("belt"), "Tugs are heading for the belt. Long trip.", "Schlepper fliegen zum Gürtel. Lange Reise."],
  ["log.3", "log", 2, after("p3.in", 90000), "First night on the Moon. Earth doesn't set here.", "Erste Nacht auf dem Mond. Die Erde geht hier nie unter."],
]);

// ---------- Phase 4 (2061) ----------
const PHASE4 = section(2061, true, [
  ["p4.in", "ines", 3, phase(4), "Belt station. Here we build factories, not panels.", "Gürtelstation. Hier bauen wir Fabriken statt Paneele."],
  ["p4.home", "ines", 2, after("p4.in", 60000), "Back in Kiruna. The Moon is no place to grow old.", "Wieder in Kiruna. Der Mond ist kein Ort zum Altwerden."],
  ["p4.factory", "ines", 3, count("foundry", 1), "Factories make sails: mirrors thinner than paper.", "Fabriken bauen Segel: Spiegel, dünner als Papier."],
  ["mark.city", "ines", 1, power(1e9), "One gigawatt. A city. Stockholm says thank you.", "Ein Gigawatt. Eine Großstadt. Stockholm sagt danke."],
  ["mark.country", "ines", 1, power(1e11), "100 gigawatts. A whole country runs on you.", "100 Gigawatt. Ein ganzes Land läuft mit dir."],
  ["p4.why", "ines", 2, after("mark.country", 20000), "Earth is fine now. This is for whoever comes after.", "Die Erde ist versorgt. Das hier ist für die, die nach uns kommen."],
  ["p4.ghost", "ines", 3, afford("mercury", 0.1), "Next: Mercury. Close to the sun, full of metal.", "Als Nächstes Merkur. Nah an der Sonne, voller Metall.", { sets: "mercuryGhost" }],
  ["p4.out", "ines", 3, owned("mercury"), "Mercury it is. We're taking a planet apart.", "Also Merkur. Wir nehmen einen Planeten auseinander."],
  ["log.4", "log", 2, after("p4.home", 120000), "Kiruna had no outage this winter. First in 14 years.", "Kiruna hatte diesen Winter keinen Ausfall. Erstmals seit 14 Jahren."],
]);

// ---------- Phase 5 (2068) ----------
const PHASE5 = section(2068, true, [
  ["p5.in", "ines", 3, phase(5), "Factories on Mercury. They can build copies of themselves.", "Fabriken auf Merkur. Sie können sich selbst kopieren."],
  ["p5.dial", "ines", 3, after("p5.in", 8000), "The dial splits output: copy factories or launch sails.", "Der Regler teilt: Fabriken kopieren oder Segel starten.", { sets: "dialExplained" }],
  ["p5.dial2", "ines", 3, after("p5.dial", 9000), "More copies now means more sails later. Find the balance.", "Mehr Kopien jetzt heißt mehr Segel später. Finde das Maß."],
  ["log.5", "log", 2, after("p5.dial2", 60000), "We voted on Mercury. 61 to 39. I voted yes.", "Abstimmung über Merkur. 61 zu 39. Ich war dafür."],
  ["mark.humanity", "ines", 2, power(1.9e13), "19 terawatts. Everything humanity uses. All of it.", "19 Terawatt. Alles, was die Menschheit verbraucht. Alles."],
  ["mark.k", "sys", 3, after("mark.humanity", 10000), "Kardashev scale: how much of a world's energy you use.", "Kardaschow-Skala: wie viel Energie einer Welt du nutzt."],
]);

// ---------- Rings ----------
const RINGS: StoryLine[] = [
  ...section(2070, true, [["ring.1", "ines", 2, ring(1), "Ring one closed. A thin band around the sun.", "Ring eins geschlossen. Ein dünnes Band um die Sonne."]]),
  ...section(2072, true, [["ring.2", "ines", 2, ring(2), "Ring two. You can see the swarm from Earth now.", "Ring zwei. Man sieht den Schwarm jetzt von der Erde."]]),
  ...section(2076, true, [["ring.4", "ines", 2, ring(4), "Ring four. I've stopped counting sails.", "Ring vier. Ich zähle die Segel nicht mehr."]]),
  ...section(2079, true, [["log.6", "log", 2, ring(5), "Mika fixed the old antenna. I didn't have to explain.", "Mika hat die alte Antenne repariert. Ich musste nichts erklären."]]),
  ...section(2091, true, [
    ["log.7", "log", 2, ring(6), "Hands too slow for the console now. Still listening. – I.", "Die Hände sind zu langsam fürs Pult. Ich höre noch zu. – I."],
    ["ring.6a", "log", 2, ring(6), "I'm too old for night shifts. Listen to Mika. – Ines", "Ich bin zu alt für Nachtschichten. Hör auf Mika. – Ines"],
    ["ring.6", "mika", 3, ring(6), "Mika here, Kiruna. Ines handed me the headset.", "Hier Mika, Kiruna. Ines hat mir das Headset gegeben."],
  ]),
  ...section(2093, true, [["ring.7", "mika", 2, ring(7), "Ring seven. Night shift in Kiruna. Just me and you.", "Ring sieben. Nachtschicht in Kiruna. Nur du und ich."]]),
  ...section(2095, true, [["ring.8", "mika", 2, ring(8), "Ring eight. Earth has more power than it can use.", "Ring acht. Die Erde hat mehr Energie, als sie braucht."]]),
  ...section(undefined, true, [["mark.earthSun", "mika", 1, power(1.74e17), "We now catch as much sunlight as falls on all of Earth.", "Wir fangen so viel Licht, wie auf die ganze Erde fällt."]]),
  ...section(2097, true, [["ring.9", "mika", 2, ring(9), "Ring nine. Ines still asks for the numbers every morning.", "Ring neun. Ines fragt noch jeden Morgen nach den Zahlen."]]),
  ...section(2099, true, [["ring.10", "mika", 2, ring(10), "Ring ten. The sun looks dimmer. People are asking.", "Ring zehn. Die Sonne wirkt dunkler. Die Leute fragen."]]),
  ...section(2101, true, [
    ["ring.11", "mika", 2, ring(11), "Eleven rings. One left. It will take everything.", "Elf Ringe. Einer fehlt. Er braucht alles."],
    ["ring.11b", "mika", 2, after("ring.11", 20000), "The swarm will leave one gap. It follows Earth.", "Der Schwarm lässt eine Lücke frei. Sie folgt der Erde."],
  ]),
  ...section(undefined, true, [["mark.halfSun", "mika", 1, power(1.9e26), "Half the sun's light is ours. Kardashev Type II.", "Das halbe Sonnenlicht gehört uns. Kardaschow-Typ II."]]),
];

// ---------- Final act (2104) ----------
const FINALE = section(2104, true, [
  ["fin.1", "mika", 3, ev("finalActBegan"), "Last ring. Ines left a log entry for this moment.", "Letzter Ring. Ines hat für diesen Moment einen Eintrag hinterlassen.", { sets: "finalAct" }],
  ["fin.2", "ines", 3, after("fin.1", 90000), "\"If you're reading this, it worked. Don't stop at one star.\"", "„Wenn du das liest, hat es geklappt. Bleib nicht bei einem Stern.“", { readBy: "mika" }],
  ["fin.3", "mika", 3, { kind: "starEnd", star: 1 }, "The sun is wrapped. Only Earth still sees it.", "Die Sonne ist umhüllt. Nur die Erde sieht sie noch."],
]);

// ---------- Star change (2.7). wrap.0 and wrap.1 repeat on every star (per run, not per campaign) ----------
const WRAP = section(undefined, false, [
  ["wrap.0", "mika", 3, after("fin.3", 8000), "Ines planned for this. There are other suns.", "Ines hat das geplant. Es gibt andere Sonnen.", { sets: "starWrapped" }],
  ["wrap.sys", "sys", 3, { kind: "sheet", sheet: "launch" }, "You keep starseeds, the star chart and automation 1 and 2.", "Sternsamen, Sternkarte und Automatik 1 und 2 bleiben.", { sets: "launchSheetSeen" }],
  ["chart.1", "sys", 3, { kind: "sheet", sheet: "chart" }, "Each wrapped star gives one chart point. Spend it here.", "Jeder umhüllte Stern gibt einen Kartenpunkt. Hier ausgeben.", { sets: "chartSeen" }],
  ["wrap.1", "mika", 3, ev("prestige"), "Starseeds loaded. SAIL-1, the next star is yours.", "Sternsamen geladen. SAIL-1, der nächste Stern gehört dir."],
]);

/** line ids that repeat once per run instead of once per campaign */
export const PER_RUN = new Set(["wrap.0", "wrap.1"]);
/** wrap.0 also follows sN.out on stars 2 to 7 (star 7: after the credits) */
export const WRAP_AFTER = ["fin.3", "s2.out", "s3.out", "s4.out", "s5.out", "s6.out"];

// ---------- Stars 2 to 7 and endless ----------
const starRow = (n: number, voice: "mika" | "archive", inEn: string, inDe: string, outEn: string, outDe: string): StoryLine[] => [
  { id: `s${n}.in`, voice, prio: 3, trigger: { kind: "starStart", star: n }, en: inEn, de: inDe, star: n },
  { id: `s${n}.out`, voice, prio: 2, trigger: { kind: "starEnd", star: n }, en: outEn, de: outDe, star: n },
];
const STARS: StoryLine[] = [
  ...starRow(2, "mika", "Red dwarf. Small, angry, constant flares. Catch them.", "Roter Zwerg. Klein, zornig, ständig Eruptionen. Fang sie.", "Red dwarf wrapped. The flares paid off.", "Roter Zwerg umhüllt. Die Eruptionen haben sich gelohnt."),
  ...starRow(3, "mika", "No planets here, only rubble. Mine the belt.", "Keine Planeten hier, nur Geröll. Bau den Gürtel ab.", "Rubble turned into a sphere. Not bad.", "Aus Geröll wurde eine Kugel. Nicht schlecht."),
  ...starRow(4, "mika", "Two suns. A second dial splits the factories.", "Zwei Sonnen. Ein zweiter Regler verteilt die Fabriken.", "Both suns wrapped. Twins, now dark.", "Beide Sonnen umhüllt. Zwillinge, jetzt dunkel."),
  ...starRow(5, "archive", "A white star, far out. The light is thin here.", "Ein weißer Stern, weit draußen. Das Licht ist dünn hier.", "Thin light, wide net. It worked.", "Dünnes Licht, weites Netz. Hat geklappt."),
  ...starRow(6, "archive", "Blue giant. Hard radiation eats copied factories.", "Blauer Riese. Harte Strahlung frisst kopierte Fabriken.", "We outbuilt the radiation. Barely.", "Wir waren schneller als die Strahlung. Knapp."),
  ...starRow(7, "archive", "Red giant. Ore comes from gas giants. Lifting costs power.", "Roter Riese. Erz kommt aus Gasriesen. Heben kostet Energie.", "The giant collapses. A white dwarf, wrapped in sails.", "Der Riese fällt zusammen. Ein Weißer Zwerg in Segeln."),
  { id: "s0.in", voice: "sys", prio: 3, trigger: { kind: "starStart", star: 0 }, en: "Uncharted star. The archive has no notes. Good luck.", de: "Unkartierter Stern. Das Archiv hat keine Notizen. Viel Glück.", star: 0 },
];

// ---------- Delayed messages (M5, K3): dN.1 after sN.in 30 s, dN.2..4 in phases 2..4 ----------
const DELAYED_TEXT: Record<number, [string, string][]> = {
  2: [
    ["Seed launched. Kiruna is quiet without you.", "Saat gestartet. Kiruna ist still ohne dich."],
    ["The winter grid held. Not one outage.", "Das Netz hat den Winter gehalten. Kein Ausfall."],
    ["Ines visits the radio room on Sundays. Asks about you.", "Ines kommt sonntags in den Funkraum. Fragt nach dir."],
    ["The swarm at home still leaves Earth its gap.", "Der Schwarm zu Hause lässt der Erde ihre Lücke."],
  ],
  3: [
    ["We built a bigger dish, just to hear you.", "Wir haben eine größere Schüssel gebaut, nur für dich."],
    ["Kids learn your name at school now. In maths class.", "Die Kinder lernen deinen Namen. Im Matheunterricht."],
    ["Ines turned 100. Cake in the radio room. A slice for you.", "Ines ist 100 geworden. Kuchen im Funkraum. Ein Stück für dich."],
    ["No blackouts anywhere on Earth. Not one this year.", "Kein Stromausfall mehr, nirgends. Nicht einer dieses Jahr."],
  ],
  4: [
    ["Two suns. Ines laughed: of course it had to be two.", "Zwei Sonnen. Ines hat gelacht: Natürlich müssen es zwei sein."],
    ["Ines died this spring. Quietly, at home. Lights on.", "Ines ist im Frühling gestorben. Ruhig, zu Hause. Licht an."],
    ["I read the whole log out loud on the anniversary.", "Am Jahrestag habe ich das ganze Logbuch vorgelesen."],
    ["I'm handing over to the archive. It will keep talking.", "Ich übergebe ans Archiv. Es wird weitersprechen."],
  ],
  5: [
    ["Kiruna archive. This message repeats every year.", "Archiv Kiruna. Diese Nachricht kommt jedes Jahr."],
    ["Earth population stable. Power use: 31 terawatts.", "Erde: Bevölkerung stabil. Verbrauch: 31 Terawatt."],
    ["Mika retired. Last words on air: keep going.", "Mika ist in Rente. Letzte Worte auf Sendung: weiter."],
    ["A new school in Kiruna is named after Ines.", "Eine neue Schule in Kiruna trägt den Namen Ines."],
  ],
  6: [
    ["Others follow your path. Three new seeds launched.", "Andere folgen deinem Weg. Drei neue Saaten gestartet."],
    ["A copy of your panel hangs in the museum.", "Ein Nachbau deines Paneels hängt im Museum."],
    ["Home swarm at 99.9 %. The gap still follows Earth.", "Schwarm zu Hause bei 99,9 %. Die Lücke folgt der Erde."],
    ["Mika died at 96. The headset is in the museum too.", "Mika ist mit 96 gestorben. Das Headset liegt im Museum."],
  ],
  7: [
    ["Ninety years of signal. Still receiving you.", "Neunzig Jahre Funk. Wir empfangen dich noch."],
    ["Children ask if SAIL-1 is lonely. We say no.", "Kinder fragen, ob SAIL-1 einsam ist. Wir sagen nein."],
    ["Every night the lights of Kiruna stay on for you.", "Jede Nacht bleiben die Lichter von Kiruna für dich an."],
    ["Last scheduled message. The archive keeps listening.", "Letzte geplante Nachricht. Das Archiv hört weiter zu."],
  ],
};
const DELAYED: StoryLine[] = Object.entries(DELAYED_TEXT).flatMap(([k, rows]) => {
  const n = Number(k);
  const voice = n >= 5 ? "archive" : "mika";
  const trig: Trigger[] = [after(`s${n}.in`, 30000), phase(2), phase(3), phase(4)];
  return rows.map(([en, de], i): StoryLine => ({ id: `d${n}.${i + 1}`, voice, prio: 2, trigger: trig[i], en, de, star: n }));
});

// ---------- Orders (2.6): thanks lines. The orders themselves are in orders.ts ----------
const THANKS = section(undefined, true, [
  ["o.rovers.ok", "ines", 2, { kind: "order", id: "o.rovers", state: "done" }, "Ten rovers before the dust storm. Thank you.", "Zehn Rover vor dem Staubsturm. Danke.", { year: 2053 }],
  ["o.flare3.ok", "ines", 2, { kind: "order", id: "o.flare3", state: "done" }, "That flare lit half of Europe.", "Die Eruption hat halb Europa beleuchtet.", { year: 2053 }],
  ["o.drivers.ok", "ines", 2, { kind: "order", id: "o.drivers", state: "done" }, "Three drivers. The Moon hums now.", "Drei Treiber. Der Mond summt jetzt.", { year: 2053 }],
  ["o.plants.ok", "ines", 2, { kind: "order", id: "o.plants", state: "done" }, "Five plants. Kiruna stops rationing.", "Fünf Kraftwerke. Kiruna rationiert nicht mehr.", { year: 2053 }],
  ["o.tugs.ok", "ines", 2, { kind: "order", id: "o.tugs", state: "done" }, "The tug fleet is complete. Good.", "Die Schlepperflotte ist komplett. Gut.", { year: 2061 }],
  ["o.foundry.ok", "ines", 2, { kind: "order", id: "o.foundry", state: "done" }, "Five foundries. Sails by the thousand.", "Fünf Fabriken. Segel zu Tausenden.", { year: 2061 }],
  ["o.calib.ok", "ines", 2, { kind: "order", id: "o.calib", state: "done" }, "Every sail a little straighter.", "Jedes Segel ein wenig gerader.", { year: 2061 }],
  ["o.flare4.ok", "ines", 2, { kind: "order", id: "o.flare4", state: "done" }, "Caught it. You're quicker than me.", "Gefangen. Du bist schneller als ich.", { year: 2061 }],
]);

/** all lines with a trigger, in evaluation order (same order = same tie-break in the queue) */
export const LINES: StoryLine[] = [...OPENING, ...PHASE1, ...PHASE2, ...SYSTEM, ...PHASE3, ...PHASE4, ...PHASE5, ...RINGS, ...FINALE, ...WRAP, ...STARS, ...DELAYED, ...THANKS];

/** return after an absence (plan 1.2 rule 9). Not in `seen`, repeatable, voice chosen by the director */
export const BACK = {
  id: "back",
  en: "Dark for {time}.",
  de: "Still seit {time}.",
  en2: "Built: {n} × {thing}.",
  de2: "Gebaut: {n} × {thing}.",
} as const;

/** core hints that keep running as a sys line with the existing i18n text (plan 1.2 rule 6) */
export const CORE_HINTS_SHOWN = ["throttled", "queued", "drag"] as const;

/** credits after star 7, 4 s each, in the radio line's place */
export const CREDITS: { id: string; en: string; de: string }[] = [
  { id: "end.1", en: "Seven stars. Seven spheres of sails.", de: "Sieben Sterne. Sieben Kugeln aus Segeln." },
  { id: "end.2", en: "Kiruna Ground, last entry. Signing off. – Mika", de: "Bodenstation Kiruna, letzter Eintrag. Ende. – Mika" },
  { id: "end.3", en: "For Ines, who left the first light on.", de: "Für Ines, die das erste Licht angelassen hat." },
  { id: "end.4", en: "Solar Sails. Made by Jorven. jorven.de", de: "Sonnensegel. Gemacht von Jorven. jorven.de" },
  { id: "end.5", en: "Endless stars are open. Keep going?", de: "Endlose Sterne sind offen. Weitermachen?" },
];

/** lines that name a building or upgrade -> core ids. The name test checks the i18n names appear in EN and DE (plan 1.4) */
export const NAMED: Record<string, string[]> = {
  "p1.wing": ["wing"],
  "p1.smallsat": ["smallsat"],
  "p2.drone": ["drone"],
  "p3.plant": ["plant"],
  "p3.driver": ["driver"],
  "p3.auto": ["stationControl"],
  "p4.calib": ["calib"],
  "p4.auto": ["logisticsAI"],
  "p4.film": ["thinFilm"],
  "p5.auto": ["swarmControl"],
};

const BY_ID = new Map<string, StoryLine>(LINES.map((l) => [l.id, l]));
export function lineById(id: string): StoryLine | undefined {
  return BY_ID.get(id);
}
