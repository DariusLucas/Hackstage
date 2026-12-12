/**
 * The real NIBIRU grounds in Costinești, in two layouts:
 *  - "beach_please": Beach, Please! Festival 2027 (7-11 July 2027) festival days,
 *  - "nibiru": the NIBIRU resort season (RETROGRADE night, summer 2026).
 *
 * Map frame: viewBox 0 0 2000 1050 = the official "NIBIRU · Harta oficiala 2026" map (3840x2016) scaled by 1/1.92.
 * Every x/y below was read off that map (and the Beach, Please! official map crops for festival-only places).
 * North is up, the Black Sea is on the right (east), the Costinești-Constanța railway on the left.
 *
 * Names are the real ones from the official legends. What the organisers do not publish is ESTIMATED and marked so:
 * set times, stage capacities, crowd sizes, toilet cabin / bar counter counts (`estimated: true`), and the names
 * of toilet blocks and bars (the map shows them only as icons, so each is named after the place next to it).
 */
import type { Facility, L10n, LineupSlot, Poi, PoiCategory, Stage, TicketType, VenueId, Zone } from "./types";

export const MAP_W = 2000;
export const MAP_H = 1050;
/** Default camera: the festival grounds (parking and the station are outside it, reachable by zooming out). */
export const SITE_VIEW = { x: 770, y: 200, w: 1120, h: 900 } as const;

const L = (ro: string, en: string, bg: string, hu: string): L10n => ({ ro, en, bg, hu });
const same = (s: string): L10n => ({ ro: s, en: s, bg: s, hu: s });

/** Place phrase in 4 languages, used to build facility names and the "E coadă la baia {landmark}?" questions. */
interface Place { ro: string; en: string; bg: string; hu: string }
const P = (ro: string, en: string, bg: string, hu: string): Place => ({ ro, en, bg, hu });
const proper = (s: string): Place => P(s, s, s, s);

const near = (p: Place) => L(`de lângă ${p.ro}`, `by ${p.en}`, `до ${p.bg}`, `a(z) ${p.hu} mellett`);
const atPlace = (p: Place) => L(`de la ${p.ro}`, `at ${p.en}`, `при ${p.bg}`, `a(z) ${p.hu}`);

const GOLDEN_TICKETS: TicketType[] = ["GOLDEN", "UVIP_GOLDEN"];
const VIP_TICKETS: TicketType[] = ["VIP", "UVIP", "UVIP_GOLDEN"];
const UVIP_TICKETS: TicketType[] = ["UVIP", "UVIP_GOLDEN"];

// ───────────────────────── zones (both layouts share the grounds) ─────────────────────────

const zones = (west: L10n): Zone[] => [
  { id: "north", name: L("Nord · Food Corner", "North · Food Corner", "Север · Food Corner", "Észak · Food Corner"), rect: { x: 780, y: 200, w: 1070, h: 220 } },
  { id: "west", name: west, rect: { x: 780, y: 420, w: 430, h: 590 } },
  { id: "center", name: L("Centru · Piațeta Nibiru", "Center · Piațeta Nibiru", "Център · Piațeta Nibiru", "Központ · Piațeta Nibiru"), rect: { x: 1210, y: 420, w: 430, h: 280 } },
  { id: "east", name: L("Est · Arena, Hype & Lidl", "East · Arena, Hype & Lidl", "Изток · Arena, Hype & Lidl", "Kelet · Arena, Hype & Lidl"), rect: { x: 1210, y: 420, w: 640, h: 590 } },
];

// ───────────────────────── live facilities ─────────────────────────

type Seed = Omit<Facility, "name" | "landmark"> & { place: Place; name?: L10n };
const build = (s: Seed): Facility => {
  const { place, name, ...rest } = s;
  const kindName: Record<Facility["kind"], (p: Place) => L10n> = {
    gate: (p) => L(p.ro, p.en, p.bg, p.hu),
    toilet: (p) => L(`Toaletele de lângă ${p.ro}`, `Toilets by ${p.en}`, `Тоалетни до ${p.bg}`, `Mosdók – ${p.hu}`),
    bar: (p) => L(`Barul de lângă ${p.ro}`, `Bar by ${p.en}`, `Бар до ${p.bg}`, `Bár – ${p.hu}`),
    food: (p) => L(p.ro, p.en, p.bg, p.hu),
    shop: (p) => L(p.ro, p.en, p.bg, p.hu),
    topup: (p) => L(`Top-up lângă ${p.ro}`, `Top-up by ${p.en}`, `Top-up до ${p.bg}`, `Top-up – ${p.hu}`),
  };
  const landmark = rest.kind === "toilet" || rest.kind === "bar" || rest.kind === "topup" ? near(place) : atPlace(place);
  return { ...rest, name: name ?? kindName[rest.kind](place), landmark };
};

const gateNW = build({ id: "gate_nw", kind: "gate", short: "Intrare NV", place: P("intrarea Nord-Vest (Acces rapid)", "the North-West entrance (Fast Lane)", "северозападния вход (бърз достъп)", "északnyugati bejárat (gyorsított)"), x: 814, y: 221, zoneId: "north", servers: 14, serviceRatePerServer: 6, hasPassiveSensor: true, estimated: true });
const gateSE = build({ id: "gate_se", kind: "gate", short: "Intrare SE", place: P("intrarea Sud-Est (Str. Henri Coandă)", "the South-East entrance (Henri Coandă St.)", "югоизточния вход (ул. Анри Коанда)", "délkeleti bejárat (Henri Coandă utca)"), x: 1763, y: 928, zoneId: "east", servers: 12, serviceRatePerServer: 6, hasPassiveSensor: true, estimated: true });

const sharedFacilities = (essenceOrCentral: string): Facility[] => [
  gateNW,
  gateSE,
  // toilets: the three public blocks on the official map
  build({ id: "wc_berarie", kind: "toilet", short: "WC Berărie", place: proper("Berăria Nibiru"), x: 842, y: 372, zoneId: "north", servers: 11, serviceRatePerServer: 0.5, hasPassiveSensor: false, estimated: true }),
  build({ id: "wc_food", kind: "toilet", short: `WC ${essenceOrCentral}`, place: proper(essenceOrCentral), x: 1526, y: 315, zoneId: "north", servers: 12, serviceRatePerServer: 0.5, hasPassiveSensor: false, estimated: true }),
  build({ id: "wc_arena", kind: "toilet", short: "WC Arena", place: proper("Nibiru Arena"), x: 1452, y: 776, zoneId: "east", servers: 14, serviceRatePerServer: 0.5, hasPassiveSensor: false, estimated: true }),
  // bars (cup icons on the official map; passive signal = POS transaction rate)
  build({ id: "bar_berarie", kind: "bar", short: "Bar Berărie", place: proper("Berăria Nibiru"), x: 874, y: 384, zoneId: "north", servers: 10, serviceRatePerServer: 1.2, hasPassiveSensor: true, estimated: true }),
  build({ id: "bar_parc", kind: "bar", short: "Bar Parc distracții", place: P("Parcul de distracții", "the Amusement Park", "увеселителния парк", "vidámpark"), x: 1113, y: 288, zoneId: "north", servers: 6, serviceRatePerServer: 1.2, hasPassiveSensor: true, estimated: true }),
  build({ id: "bar_mitroi", kind: "bar", short: "Bar Mitroi", place: proper("Domeniile Mitroi"), x: 1191, y: 322, zoneId: "north", servers: 6, serviceRatePerServer: 1.2, hasPassiveSensor: true, estimated: true }),
  build({ id: "bar_sport", kind: "bar", short: "Bar Baschet & Padel", place: P("terenurile de baschet și padel", "the basketball and padel courts", "баскетболните и падел игрищата", "kosárlabda- és padelpályák"), x: 1204, y: 401, zoneId: "north", servers: 6, serviceRatePerServer: 1.2, hasPassiveSensor: true, estimated: true }),
  build({ id: "bar_bus", kind: "bar", short: "Bar The Bus", place: proper("The Bus"), x: 1174, y: 516, zoneId: "west", servers: 8, serviceRatePerServer: 1.2, hasPassiveSensor: true, estimated: true }),
  build({ id: "bar_tiroliana", kind: "bar", short: "Bar Tiroliană", place: P("Tiroliana Lidl", "the Lidl zipline", "въжената линия Lidl", "Lidl drótkötélpálya"), x: 1242, y: 556, zoneId: "center", servers: 8, serviceRatePerServer: 1.2, hasPassiveSensor: true, estimated: true }),
  build({ id: "bar_central", kind: "bar", short: `Bar ${essenceOrCentral}`, place: proper(essenceOrCentral), x: 1568, y: 363, zoneId: "north", servers: 12, serviceRatePerServer: 1.2, hasPassiveSensor: true, estimated: true }),
  build({ id: "bar_food", kind: "bar", short: "Bar Food Corner", place: proper("Food Corner"), x: 1438, y: 498, zoneId: "center", servers: 8, serviceRatePerServer: 1.2, hasPassiveSensor: true, estimated: true }),
  build({ id: "bar_fool", kind: "bar", short: "Bar The Fool", place: proper("The Fool"), x: 1481, y: 651, zoneId: "center", servers: 6, serviceRatePerServer: 1.2, hasPassiveSensor: true, estimated: true }),
  build({ id: "bar_lidl", kind: "bar", short: "Bar Lidl", place: proper("Lidl"), x: 1665, y: 459, zoneId: "east", servers: 8, serviceRatePerServer: 1.2, hasPassiveSensor: true, estimated: true }),
  build({ id: "bar_emil", kind: "bar", short: "Bar Emil Costinescu", place: P("aleea Emil Costinescu", "the Emil Costinescu walkway", "алеята Емил Костинеску", "Emil Costinescu sétány"), x: 1683, y: 671, zoneId: "east", servers: 6, serviceRatePerServer: 1.2, hasPassiveSensor: true, estimated: true }),
  build({ id: "bar_arena", kind: "bar", short: "Bar Arena", place: proper("Nibiru Arena"), x: 1264, y: 743, zoneId: "east", servers: 10, serviceRatePerServer: 1.2, hasPassiveSensor: true, estimated: true }),
  // the big food brands from the Food Corner legend (number = legend number)
  build({ id: "food_kfc", kind: "food", short: "KFC", code: "20", place: proper("KFC"), x: 1426, y: 450, zoneId: "center", servers: 12, serviceRatePerServer: 0.7, hasPassiveSensor: true, estimated: true }),
  build({ id: "food_tacobell", kind: "food", short: "Taco Bell", code: "21", place: proper("Taco Bell"), x: 1459, y: 446, zoneId: "center", servers: 10, serviceRatePerServer: 0.7, hasPassiveSensor: true, estimated: true }),
  build({ id: "food_dominos", kind: "food", short: "Domino's", code: "14", place: proper("Domino's"), x: 1242, y: 392, zoneId: "north", servers: 8, serviceRatePerServer: 0.7, hasPassiveSensor: true, estimated: true }),
  build({ id: "food_shaorma", kind: "food", short: "Shaormeria Băneasa", code: "16", place: proper("Shaormeria Băneasa"), x: 1350, y: 389, zoneId: "north", servers: 8, serviceRatePerServer: 0.7, hasPassiveSensor: true, estimated: true }),
  build({ id: "food_lamici", kind: "food", short: "La Mici", code: "10", place: proper("La Mici"), x: 1402, y: 318, zoneId: "north", servers: 6, serviceRatePerServer: 0.7, hasPassiveSensor: true, estimated: true }),
  build({ id: "food_pizzamafia", kind: "food", short: "Pizza Mafia", code: "17", place: proper("Pizza Mafia"), x: 886, y: 360, zoneId: "north", servers: 6, serviceRatePerServer: 0.7, hasPassiveSensor: true, estimated: true }),
  // Lidl store and top-up points
  build({ id: "shop_lidl", kind: "shop", short: "Magazin Lidl", place: P("Magazinul Lidl", "the Lidl store", "магазина Lidl", "Lidl üzlet"), name: L("Magazinul Lidl", "Lidl store", "Магазин Lidl", "Lidl üzlet"), x: 1740, y: 439, zoneId: "east", servers: 8, serviceRatePerServer: 1.5, hasPassiveSensor: true, estimated: true }),
  build({ id: "topup_nw", kind: "topup", short: "Top-up NV", place: P("intrarea Nord-Vest", "the North-West entrance", "северозападния вход", "északnyugati bejárat"), x: 955, y: 252, zoneId: "north", servers: 4, serviceRatePerServer: 2, hasPassiveSensor: true, estimated: true }),
  build({ id: "topup_food", kind: "topup", short: `Top-up ${essenceOrCentral}`, place: proper(essenceOrCentral), x: 1523, y: 353, zoneId: "north", servers: 4, serviceRatePerServer: 2, hasPassiveSensor: true, estimated: true }),
  build({ id: "topup_se", kind: "topup", short: "Top-up SE", place: P("aleea Emil Costinescu", "the Emil Costinescu walkway", "алеята Емил Костинеску", "Emil Costinescu sétány"), x: 1668, y: 745, zoneId: "east", servers: 4, serviceRatePerServer: 2, hasPassiveSensor: true, estimated: true }),
];

const beachPleaseFacilities: Facility[] = [
  ...sharedFacilities("Essence Stage").filter((f) => f.id !== "bar_fool"),
  // Golden Circle: both areas in front of the Beach, Please! Stage, entered from the stage sides
  build({ id: "gate_gc_w", kind: "gate", short: "Golden Circle V", place: P("accesul Golden Circle Vest", "the Golden Circle West entrance", "входа Golden Circle Запад", "Golden Circle nyugati bejárat"), name: L("Acces Golden Circle Vest", "Golden Circle access (West)", "Достъп Golden Circle (Запад)", "Golden Circle bejárat (Nyugat)"), x: 878, y: 770, zoneId: "west", servers: 4, serviceRatePerServer: 5, hasPassiveSensor: true, ticketsAllowed: GOLDEN_TICKETS, estimated: true }),
  build({ id: "gate_gc_e", kind: "gate", short: "Golden Circle E", place: P("accesul Golden Circle Est", "the Golden Circle East entrance", "входа Golden Circle Изток", "Golden Circle keleti bejárat"), name: L("Acces Golden Circle Est", "Golden Circle access (East)", "Достъп Golden Circle (Изток)", "Golden Circle bejárat (Kelet)"), x: 1178, y: 770, zoneId: "west", servers: 4, serviceRatePerServer: 5, hasPassiveSensor: true, ticketsAllowed: GOLDEN_TICKETS, estimated: true }),
  build({ id: "gate_vip", kind: "gate", short: "Acces VIP", place: P("accesul în zona VIP", "the VIP area entrance", "входа на VIP зоната", "VIP zóna bejárat"), name: L("Acces zona VIP", "VIP area access", "Достъп VIP зона", "VIP zóna bejárat"), x: 928, y: 600, zoneId: "west", servers: 3, serviceRatePerServer: 5, hasPassiveSensor: true, ticketsAllowed: VIP_TICKETS, estimated: true }),
  build({ id: "wc_vip", kind: "toilet", short: "WC VIP", place: P("zona VIP", "the VIP area", "VIP зоната", "VIP zóna"), name: L("Toaletele din zona VIP", "VIP area toilets", "Тоалетни във VIP зоната", "VIP zóna mosdói"), x: 827, y: 641, zoneId: "west", servers: 8, serviceRatePerServer: 0.5, hasPassiveSensor: false, ticketsAllowed: VIP_TICKETS, estimated: true }),
];

const nibiruFacilities: Facility[] = sharedFacilities("Central Stage");

// ───────────────────────── static points of interest (official legends) ─────────────────────────

const poi = (category: PoiCategory, id: string, name: string, x: number, y: number, extra: Partial<Poi> = {}): Poi => ({ id, category, name, x, y, ...extra });

const FOOD_STALLS: [string, string, number, number][] = [
  ["1", "American Ice Cream", 1109, 393], ["2", "Eat Here Donuts", 1122, 394], ["3", "Famous Waffles", 1137, 388],
  ["4", "Pizza Vibe", 1225, 318], ["5", "Nikos Greek Taverna", 1247, 318], ["6", "BURGR Factory", 1274, 318],
  ["7", "August Rumenit", 1326, 318], ["8", "Splendid Chicken", 1350, 318], ["9", "Cartofisserie", 1376, 318],
  ["11", "Treevi & Bao House", 1435, 318], ["12", "The Food Story", 1462, 318], ["13", "Sea You Noodles", 1489, 318],
  ["15", "Trenta Pizza", 1316, 383], ["18", "Burgerini", 1389, 442], ["19", "Dabo", 1407, 437],
  ["22", "Cannoleria", 1505, 427], ["23", "Macaroni", 1517, 437], ["24", "Reina", 1539, 441],
  ["25", "Bulevard Doner", 1543, 461], ["26", "Texas BBQ", 1561, 464], ["27", "Meat Inc", 1580, 503],
  ["28", "Panadrino", 1592, 514], ["29", "Vafe Obraznice", 1561, 530], ["30", "Pure Vibe", 1576, 526],
  ["31", "Pokka Churros", 1606, 527], ["32", "Buzz Over", 1582, 569], ["33", "Ruby", 1582, 583],
  ["34", "Kranz", 1593, 560], ["35", "Lotto", 1610, 580], ["36", "Dooz", 1599, 611],
  ["37", "Vitium Burgers", 1565, 616], ["38", "Boutique Sweet", 1546, 624], ["39", "La Balci", 1552, 639],
  ["40", "Galactic Popcorn", 1071, 324], ["41", "Japanos", 1325, 515], ["42", "Gold Baklava", 1331, 527],
  ["43", "Sombrero", 1346, 520], ["44", "Ikaria", 1416, 521], ["45", "Le Jambon", 1432, 521],
  ["46", "Transalpina", 1445, 521], ["47", "Krust", 1459, 526], ["48", "Plescavita", 908, 325],
];
const CAFES: [string, string, number, number][] = [
  ["49", "5 To Go", 1366, 445], ["50", "Pick Up Coffee", 1561, 544], ["51", "Tanz", 1462, 466], ["52", "KAF", 1186, 395],
  ["53", "Daiana Dines", 1479, 436], ["54", "Book Zone + Cafenea", 1314, 409], ["55", "Domeniile Ostrov", 1348, 502], ["56", "Altos Bar", 1367, 461],
];
const FASHION_BRANDS = "PORC, BOGAS, Neovista, Made by Society, Noriel, Young Rich White, Ice Concept, Eau Dubai, Flash Art, Secret Fashion Society, Signature by G, Modish, Lainer, FDA, Party Shop, Urban Brands, Maws Shop, Waves, Girl Code, Hamza, Miniso, Dahlia, Art Area, Southside, Barner, Grim, Nibiru Merch Store";

const sharedPois = (): Poi[] => [
  ...FOOD_STALLS.map(([code, name, x, y]) => poi("food", `stall_${code}`, name, x, y, { code })),
  ...CAFES.map(([code, name, x, y]) => poi("cafe", `cafe_${code}`, name, x, y, { code })),
  poi("fashion", "fashion_street", "Fashion Street", 1452, 472, { detail: FASHION_BRANDS, label: L("Fashion Street · magazine", "Fashion Street · shops", "Fashion Street · магазини", "Fashion Street · üzletek") }),
  // facilities from the legend icons
  poi("medical", "hospital", "Spital", 836, 497, { label: L("Spital (punct medical)", "Hospital (first aid)", "Болница (първа помощ)", "Kórház (elsősegély)") }),
  poi("medical", "medics_n", "Caravana cu medici", 1608, 313, { label: L("Caravana cu medici", "Medical caravan", "Медицински караван", "Orvosi karaván") }),
  poi("medical", "medics_c", "Caravana cu medici", 1259, 697, { label: L("Caravana cu medici", "Medical caravan", "Медицински караван", "Orvosi karaván") }),
  poi("medical", "medics_e", "Caravana cu medici", 1688, 731, { label: L("Caravana cu medici", "Medical caravan", "Медицински караван", "Orvosi karaván") }),
  poi("medical", "medics_se", "Caravana cu medici", 1686, 818, { label: L("Caravana cu medici", "Medical caravan", "Медицински караван", "Orvosi karaván") }),
  poi("info", "help_desk", "Help Desk", 1697, 516, { label: L("Help Desk · informații", "Help Desk · information", "Help Desk · информация", "Help Desk · információ") }),
  poi("info", "tickets_se", "Bilete", 1704, 971, { label: L("Bilete", "Tickets", "Билети", "Jegyek") }),
  poi("info", "checkin_bus", "Check-in", 660, 160, { label: L("Check-in (stația de autobuz)", "Check-in (bus stop)", "Чек-ин (автобусна спирка)", "Check-in (buszmegálló)") }),
  poi("deposit", "sgr_lidl_w", "Sistem de garanție-returnare", 1720, 469, { label: L("Sistem de garanție-returnare", "Deposit-return point", "Връщане на опаковки", "Visszaváltó pont") }),
  poi("deposit", "sgr_lidl_e", "Sistem de garanție-returnare", 1793, 475, { label: L("Sistem de garanție-returnare", "Deposit-return point", "Връщане на опаковки", "Visszaváltó pont") }),
  poi("money", "atm_nw", "ATM", 1030, 326),
  poi("money", "atm_se", "ATM", 1670, 795),
  poi("money", "topup_w", "Top-up", 1702, 499),
  poi("money", "topup_c", "Top-up", 1269, 681),
  poi("locker", "lockers_nw", "Locker - Fanbox", 880, 302, { label: L("Lockere Fanbox", "Fanbox lockers", "Шкафчета Fanbox", "Fanbox csomagmegőrző") }),
  poi("locker", "lockers_se", "Locker - Fanbox", 1663, 959, { label: L("Lockere Fanbox", "Fanbox lockers", "Шкафчета Fanbox", "Fanbox csomagmegőrző") }),
  poi("safety", "mai_nw", "MAI", 939, 318, { label: L("MAI · Poliție", "MAI · Police", "МВР · Полиция", "MAI · Rendőrség") }),
  poi("safety", "mai_se", "MAI", 1703, 852, { label: L("MAI · Poliție", "MAI · Police", "МВР · Полиция", "MAI · Rendőrség") }),
  poi("shop", "sexshop", "Sex Shop by Love Beach", 1559, 639),
  // outside the gates
  poi("transport", "parking", "Parcare", 200, 130, { label: L("Parcare", "Car park", "Паркинг", "Parkoló") }),
  poi("transport", "bus", "Stație autobuz", 560, 170, { label: L("Stație autobuz", "Bus stop", "Автобусна спирка", "Buszmegálló") }),
  poi("transport", "heliport", "Heliport", 400, 195),
  poi("transport", "train", "Gara Costinești", 620, 1015, { label: L("Gara Costinești", "Costinești train station", "Гара Костинещи", "Costinești vasútállomás") }),
  poi("entrance", "fastlane_nw", "Fast Lane", 860, 240, { label: L("Fast Lane (Acces rapid)", "Fast Lane", "Fast Lane (бърз достъп)", "Fast Lane (gyorsított)") }),
  poi("entrance", "fastlane_se", "Fast Lane", 1720, 905, { label: L("Fast Lane (Acces rapid)", "Fast Lane", "Fast Lane (бърз достъп)", "Fast Lane (gyorsított)") }),
];

const nibiruPois: Poi[] = [
  ...sharedPois(),
  // Experiente (legend E-N)
  poi("experience", "hype_play", "Hype Play", 1582, 733, { code: "E" }),
  poi("experience", "amusement", "Parc de distracții", 1078, 286, { code: "F", label: L("Parc de distracții", "Amusement park", "Увеселителен парк", "Vidámpark") }),
  poi("experience", "planets", "Muzeul Planetelor", 1167, 703, { code: "G", label: L("Muzeul Planetelor", "Planet Museum", "Музей на планетите", "Bolygómúzeum") }),
  poi("experience", "ferris", "Roata panoramică", 1047, 464, { code: "H", label: L("Roata panoramică", "Ferris wheel", "Виенско колело", "Óriáskerék") }),
  poi("experience", "space_theatre", "Nibiru Space Theatre", 1495, 560, { code: "I" }),
  poi("experience", "zipline", "Tiroliana Lidl", 1232, 608, { code: "J", label: L("Tiroliana Lidl", "Lidl zipline", "Въжена линия Lidl", "Lidl drótkötélpálya") }),
  poi("experience", "internet_cafe", "Internet Cafe: Aryo Gaming / No Name Lounge", 1580, 544, { code: "K" }),
  poi("experience", "reptiles", "Expo Reptile", 1030, 575, { code: "L" }),
  poi("experience", "tattoo", "Soundwaves Tattoo", 1615, 564, { code: "M" }),
  poi("experience", "afro", "Codițe afro by Nazra", 1452, 508, { code: "N" }),
  // Sport (O-Q)
  poi("sport", "basket", "Teren de baschet by BT", 1204, 430, { code: "O" }),
  poi("sport", "padel", "Terenuri de padel by Lidl", 1257, 431, { code: "P" }),
  poi("sport", "roller", "Roller Rink by Energy Games", 910, 530, { code: "Q" }),
  // Music spots (R-V)
  poi("music", "eclipse", "Eclipse Music Spot", 1377, 472, { code: "R" }),
  poi("music", "mitroi", "Domeniile Mitroi", 1172, 323, { code: "S" }),
  poi("music", "the_bus", "The Bus", 1093, 527, { code: "T" }),
  poi("music", "piateta", "Piațeta Nibiru", 1459, 586, { code: "V" }),
  // Parteneri (A-Y, pink letters)
  poi("partner", "p_ursus_cooler", "Ursus Cooler", 1162, 397, { code: "A" }),
  poi("partner", "p_ursus_sports", "Ursus Sports Bar", 1223, 399, { code: "B" }),
  poi("partner", "p_ursus_remix", "Ursus Remix", 1704, 544, { code: "C" }),
  poi("partner", "p_lidl", "Lidl", 1119, 501, { code: "D" }),
  poi("partner", "p_cocacola", "Coca-Cola", 961, 509, { code: "F" }),
  poi("partner", "p_glo", "Glo Hilo · Join the Circle", 1251, 785, { code: "G" }),
  poi("partner", "p_bt", "BT", 1038, 522, { code: "H" }),
  poi("partner", "p_emag", "eMAG", 1046, 415, { code: "J" }),
  poi("partner", "p_essence", "Essence", 1034, 436, { code: "K" }),
  poi("partner", "p_sprite", "Sprite", 1063, 431, { code: "L" }),
  poi("partner", "p_bump", "Bump App", 1099, 446, { code: "M" }),
  poi("partner", "p_takis", "Takis", 1085, 464, { code: "N" }),
  poi("partner", "p_bumbu", "Bumbu", 1121, 470, { code: "O" }),
  poi("partner", "p_oppo", "Oppo", 1149, 474, { code: "P" }),
  poi("partner", "p_velo", "Velo", 1130, 414, { code: "Q" }),
  poi("partner", "p_hs", "Head & Shoulders + Old Spice", 1155, 426, { code: "R" }),
  poi("partner", "p_jager", "Jägermeister", 1257, 591, { code: "S" }),
  poi("partner", "p_stayfit", "Stay Fit", 1263, 613, { code: "T" }),
  poi("partner", "p_redbull", "Red Bull", 1260, 667, { code: "U" }),
  poi("partner", "p_kent", "Kent", 1483, 621, { code: "V" }),
  poi("partner", "p_promotors", "Promotors", 1523, 460, { code: "Y" }),
  // VIP boxes at the Arena
  poi("vip", "uvip_arena", "Ultra VIP", 1251, 808, { ticketsAllowed: UVIP_TICKETS }),
  poi("vip", "vip_arena", "VIP", 1434, 799, { ticketsAllowed: VIP_TICKETS }),
];

const beachPleasePois: Poi[] = [
  ...sharedPois(),
  // Experiences (Beach, Please! legend E-M)
  poi("experience", "hype_play", "Hype Play", 1582, 733, { code: "E" }),
  poi("experience", "amusement", "Amusement Park", 1078, 286, { code: "F" }),
  poi("experience", "dinner_sky", "Dinner in the Sky", 947, 446, { code: "G" }),
  poi("experience", "ferris", "Ferris Wheel", 1047, 464, { code: "H" }),
  poi("experience", "space_theatre", "Nibiru Space Theatre", 1495, 560, { code: "I" }),
  poi("experience", "lidl_tower", "Lidl Tower", 1242, 608, { code: "J" }),
  poi("experience", "internet_cafe", "Internet Cafe: Aryo Gaming", 1577, 534, { code: "K" }),
  poi("experience", "tattoo", "Soundwaves Tattoo", 1612, 554, { code: "L" }),
  poi("experience", "afro", "Afro Braids by Nazra", 1452, 508, { code: "M" }),
  // Sports (N-P)
  poi("sport", "basket", "Basket Court by BT", 1204, 424, { code: "N" }),
  poi("sport", "padel", "Padel Courts by Lidl", 1257, 424, { code: "O" }),
  poi("sport", "roller", "Roller Rink by Energy Games", 912, 526, { code: "P" }),
  // Music spots (Q-S)
  poi("music", "eclipse", "Eclipse Music Spot", 1377, 472, { code: "Q" }),
  poi("music", "mitroi", "Domeniile Mitroi", 1172, 323, { code: "R" }),
  poi("music", "the_bus", "The Bus", 1094, 521, { code: "S" }),
  // Partners (A-W)
  poi("partner", "p_lidl", "Lidl", 1117, 497, { code: "A" }),
  poi("partner", "p_cocacola", "Coca-Cola", 962, 499, { code: "C" }),
  poi("partner", "p_bt", "BT", 1039, 502, { code: "D" }),
  poi("partner", "p_emag", "eMAG", 1052, 415, { code: "E" }),
  poi("partner", "p_essence", "Essence", 1041, 435, { code: "F" }),
  poi("partner", "p_glo", "Glo Hilo · Join the Circle", 1241, 769, { code: "G" }),
  poi("partner", "p_sprite", "Sprite", 1069, 432, { code: "H" }),
  poi("partner", "p_bump", "Bump App", 1094, 425, { code: "I" }),
  poi("partner", "p_henkel", "Henkel", 1117, 441, { code: "J" }),
  poi("partner", "p_takis", "Takis", 1081, 461, { code: "K" }),
  poi("partner", "p_asap", "ASAP Romania", 1106, 469, { code: "L" }),
  poi("partner", "p_bumbu", "Bumbu", 1133, 461, { code: "M" }),
  poi("partner", "p_oppo", "Oppo", 1161, 463, { code: "N" }),
  poi("partner", "p_velo", "Velo", 1135, 410, { code: "O" }),
  poi("partner", "p_hs", "Head & Shoulders + Old Spice", 1161, 425, { code: "P" }),
  poi("partner", "p_jager", "Jägermeister", 1259, 577, { code: "Q" }),
  poi("partner", "p_tuborg", "Tuborg", 1233, 580, { code: "R" }),
  poi("partner", "p_hama", "Hama", 1258, 601, { code: "S" }),
  poi("partner", "p_redbull", "Red Bull", 1254, 653, { code: "T" }),
  poi("partner", "p_kent", "Kent", 1468, 594, { code: "U" }),
  poi("partner", "p_promotors", "Promotors", 1518, 474, { code: "V" }),
  poi("partner", "p_tacobell", "Taco Bell", 1712, 560, { code: "W" }),
  // Bar icons on the official Beach, Please! map that have no live queue yet (positions read off the map;
  // the map prints only a cup icon, so each is named after the place next to it: names ESTIMATED like the live bars)
  poi("bar", "bar_vip_n", "Bar VIP", 928, 627, { ticketsAllowed: VIP_TICKETS, label: L("Barul VIP (nord)", "VIP bar (north)", "VIP бар (север)", "VIP bár (észak)") }),
  poi("bar", "bar_vip_s", "Bar VIP", 928, 658, { ticketsAllowed: VIP_TICKETS, label: L("Barul VIP (sud)", "VIP bar (south)", "VIP бар (юг)", "VIP bár (dél)") }),
  poi("bar", "bar_lidl_tower", "Bar Lidl Tower", 1237, 659, { label: L("Barul de lângă Lidl Tower", "Bar by the Lidl Tower", "Бар до Lidl Tower", "Bár – Lidl Tower") }),
  poi("bar", "bar_space_theatre", "Bar Nibiru Space Theatre", 1489, 635, { label: L("Barul de lângă Nibiru Space Theatre", "Bar by the Nibiru Space Theatre", "Бар до Nibiru Space Theatre", "Bár – Nibiru Space Theatre") }),
  poi("bar", "bar_food_se", "Bar Food Corner Sud", 1589, 626, { label: L("Barul din sudul Food Corner", "Bar at the south of the Food Corner", "Бар в южния Food Corner", "Bár – Food Corner dél") }),
  poi("bar", "bar_tattoo", "Bar Soundwaves Tattoo", 1618, 581, { label: L("Barul de lângă Soundwaves Tattoo", "Bar by Soundwaves Tattoo", "Бар до Soundwaves Tattoo", "Bár – Soundwaves Tattoo") }),
  // VIP, Ultra VIP and Golden Circle areas
  poi("vip", "vip_zone", "VIP Zone", 866, 690, { ticketsAllowed: VIP_TICKETS, label: L("Zona VIP · bar și toalete private", "VIP area · private bar and toilets", "VIP зона · частен бар и тоалетни", "VIP zóna · saját bár és mosdó") }),
  poi("vip", "uvip_w", "Ultra VIP", 1252, 781, { ticketsAllowed: UVIP_TICKETS, label: L("Ultra VIP · bar privat", "Ultra VIP · private bar", "Ultra VIP · частен бар", "Ultra VIP · saját bár") }),
  poi("vip", "uvip_e", "Ultra VIP", 1452, 790, { ticketsAllowed: UVIP_TICKETS, label: L("Ultra VIP · bar privat", "Ultra VIP · private bar", "Ultra VIP · частен бар", "Ultra VIP · saját bár") }),
  poi("vip", "gc_west", "Golden Circle", 955, 725, { ticketsAllowed: GOLDEN_TICKETS, label: L("Golden Circle · Vest", "Golden Circle · West", "Golden Circle · Запад", "Golden Circle · Nyugat") }),
  poi("vip", "gc_east", "Golden Circle", 1101, 725, { ticketsAllowed: GOLDEN_TICKETS, label: L("Golden Circle · Est", "Golden Circle · East", "Golden Circle · Изток", "Golden Circle · Kelet") }),
];

// ───────────────────────── stages and lineups ─────────────────────────
// t = festival minutes since 18:00. Set times are ESTIMATES: neither event has published a daily schedule.

const beachPleaseStages: Stage[] = [
  { id: "main", code: "A", name: "Beach, Please! Stage", x: 1028, y: 812, capacity: 60000, zoneId: "west" },
  { id: "second", code: "B", name: "Essence Stage", x: 1667, y: 348, capacity: 15000, zoneId: "north" },
  { id: "third", code: "C", name: "Nibiru Arena", x: 1347, y: 840, capacity: 10000, zoneId: "east" },
  // The Fool Stand-Up Comedy is NIBIRU only (Mihai, 2026-12-12)
];
/** Beach, Please! 2027: the five confirmed headliners (Nov 2026) + real Beach, Please! 2026 acts on the other slots. */
const beachPleaseLineup: LineupSlot[] = [
  { id: "m1", stageId: "main", artist: "Killa Fonic", start: 0, end: 60, expectedCrowd: 15000 },
  { id: "m2", stageId: "main", artist: "Swae Lee", start: 75, end: 135, expectedCrowd: 30000 },
  { id: "m3", stageId: "main", artist: "Yeat", start: 150, end: 225, expectedCrowd: 45000 },
  { id: "m4", stageId: "main", artist: "Lil Uzi Vert", start: 245, end: 335, expectedCrowd: 60000, headliner: true },
  { id: "m5", stageId: "main", artist: "Ken Carson", start: 350, end: 420, expectedCrowd: 40000 },
  { id: "r1", stageId: "second", artist: "Albert NBN", start: 30, end: 95, expectedCrowd: 5000 },
  { id: "r2", stageId: "second", artist: "Nemzzz", start: 105, end: 165, expectedCrowd: 8000 },
  { id: "r3", stageId: "second", artist: "Trippie Redd", start: 180, end: 240, expectedCrowd: 12000 },
  { id: "r4", stageId: "second", artist: "Bvcovia", start: 345, end: 420, expectedCrowd: 6000 },
  { id: "c1", stageId: "third", artist: "Deliric", start: 120, end: 200, expectedCrowd: 4000 },
  { id: "c2", stageId: "third", artist: "B.U.G. Mafia", start: 210, end: 330, expectedCrowd: 8000 },
];

const nibiruStages: Stage[] = [
  { id: "main", code: "A", name: "Nibiru Arena", x: 1347, y: 840, capacity: 12000, zoneId: "east" },
  { id: "second", code: "B", name: "Nibiru Central Stage", x: 1667, y: 348, capacity: 15000, zoneId: "north" },
  { id: "third", code: "C", name: "Berăria Nibiru by Ursus", x: 923, y: 382, capacity: 3000, zoneId: "north" },
  { id: "fool", code: "D", name: "The Fool Stand-Up Comedy", x: 1532, y: 672, capacity: 600, zoneId: "center" },
];
/** NIBIRU 2026: RETROGRADE (end of August 2026) at Nibiru Arena + Central Stage Romanian acts. */
const nibiruLineup: LineupSlot[] = [
  { id: "m1", stageId: "main", artist: "EVE", start: 0, end: 60, expectedCrowd: 6000 },
  { id: "m2", stageId: "main", artist: "Keri Hilson", start: 75, end: 135, expectedCrowd: 9000 },
  { id: "m3", stageId: "main", artist: "Fat Joe", start: 150, end: 225, expectedCrowd: 11000 },
  { id: "m4", stageId: "main", artist: "Busta Rhymes", start: 245, end: 335, expectedCrowd: 12000, headliner: true },
  { id: "m5", stageId: "main", artist: "Timbaland", start: 350, end: 420, expectedCrowd: 10000 },
  { id: "r1", stageId: "second", artist: "A.S.I.A.", start: 30, end: 95, expectedCrowd: 5000 },
  { id: "r2", stageId: "second", artist: "Andreea Bălan", start: 105, end: 165, expectedCrowd: 8000 },
  { id: "r3", stageId: "second", artist: "Corina", start: 180, end: 240, expectedCrowd: 8000 },
  { id: "r4", stageId: "second", artist: "L.A.", start: 345, end: 420, expectedCrowd: 6000 },
  { id: "c1", stageId: "third", artist: "La Familia", start: 120, end: 200, expectedCrowd: 2500 },
];

// ───────────────────────── layouts ─────────────────────────

export interface VenueLayout {
  id: VenueId;
  name: string;
  /** Shown under the name, e.g. dates. */
  tagline: L10n;
  zones: Zone[];
  stages: Stage[];
  facilities: Facility[];
  pois: Poi[];
  lineup: LineupSlot[];
}

export const VENUES: Record<VenueId, VenueLayout> = {
  beach_please: {
    id: "beach_please", name: "Beach, Please!",
    tagline: L("7–11 iulie 2027 · NIBIRU, Costinești", "7–11 July 2027 · NIBIRU, Costinești", "7–11 юли 2027 · NIBIRU, Костинещи", "2027. július 7–11. · NIBIRU, Costinești"),
    zones: zones(L("Vest · Beach, Please! Stage", "West · Beach, Please! Stage", "Запад · Beach, Please! Stage", "Nyugat · Beach, Please! Stage")),
    stages: beachPleaseStages, facilities: beachPleaseFacilities, pois: beachPleasePois, lineup: beachPleaseLineup,
  },
  nibiru: {
    id: "nibiru", name: "NIBIRU",
    tagline: L("Sezonul 2026 · RETROGRADE · Costinești", "2026 season · RETROGRADE · Costinești", "Сезон 2026 · RETROGRADE · Костинещи", "2026-os szezon · RETROGRADE · Costinești"),
    zones: zones(L("Vest · Parcul planetelor", "West · Planet park", "Запад · Парк на планетите", "Nyugat · Bolygópark")),
    stages: nibiruStages, facilities: nibiruFacilities, pois: nibiruPois, lineup: nibiruLineup,
  },
};
export const VENUE_IDS = Object.keys(VENUES) as VenueId[];
export const DEFAULT_VENUE: VenueId = "beach_please";

// Live bindings: every importer sees the active layout. Switch with setVenue() (the server then rebuilds its world).
export let VENUE_ID: VenueId = DEFAULT_VENUE;
export let VENUE: VenueLayout = VENUES[DEFAULT_VENUE];
export let ZONES: Zone[] = VENUE.zones;
export let STAGES: Stage[] = VENUE.stages;
export let FACILITIES: Facility[] = VENUE.facilities;
export let POIS: Poi[] = VENUE.pois;
export let LINEUP: LineupSlot[] = VENUE.lineup;

const listeners = new Set<(id: VenueId) => void>();
export function setVenue(id: VenueId) {
  if (!VENUES[id] || id === VENUE_ID) return false;
  VENUE_ID = id; VENUE = VENUES[id];
  ZONES = VENUE.zones; STAGES = VENUE.stages; FACILITIES = VENUE.facilities; POIS = VENUE.pois; LINEUP = VENUE.lineup;
  for (const fn of listeners) fn(id);
  return true;
}
export function onVenueChange(fn: (id: VenueId) => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
export const isVenueId = (id: unknown): id is VenueId => typeof id === "string" && id in VENUES;

/** t = festival minutes since 18:00. Demo clock starts at DEMO_START_T, 10 min before the 2nd main-stage set ends (135). */
export const DEMO_START_T = 125;

export const facilityById = (id: string) => FACILITIES.find((f) => f.id === id);
export const stageById = (id: string) => STAGES.find((s) => s.id === id);
