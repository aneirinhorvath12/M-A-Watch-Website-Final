/**
 * Universities the homepage map can place without an administrator entering
 * coordinates, and the grouping of team members by university.
 *
 * Coordinates are campus or city centre positions to about a kilometre, which
 * is far finer than a world map can show. A university missing from this list
 * can still be mapped by entering its latitude and longitude on the team
 * member in the admin area.
 */
export type KnownUniversity = {
  name: string;
  city: string;
  country: string;
  latitude: number;
  longitude: number;
  /** Other names an administrator may type, such as abbreviations. */
  aliases?: readonly string[];
};

function known(
  name: string,
  city: string,
  country: string,
  latitude: number,
  longitude: number,
  ...aliases: string[]
): KnownUniversity {
  return { name, city, country, latitude, longitude, aliases };
}

const UK = "United Kingdom";
const US = "United States";

export const KNOWN_UNIVERSITIES: readonly KnownUniversity[] = [
  // United Kingdom
  known("London School of Economics", "London", UK, 51.5144, -0.1165, "LSE", "London School of Economics and Political Science"),
  known("University College London", "London", UK, 51.5246, -0.134, "UCL"),
  known("King's College London", "London", UK, 51.5115, -0.116, "KCL", "Kings College London", "King's"),
  known("Imperial College London", "London", UK, 51.4988, -0.1749, "Imperial", "Imperial College"),
  known("Queen Mary University of London", "London", UK, 51.5241, -0.0404, "QMUL", "Queen Mary"),
  known("City St George's, University of London", "London", UK, 51.5279, -0.1025, "City University of London", "City, University of London", "City University", "Bayes Business School"),
  known("SOAS University of London", "London", UK, 51.5223, -0.129, "SOAS"),
  known("Royal Holloway, University of London", "Egham", UK, 51.4257, -0.5631, "Royal Holloway", "RHUL"),
  known("London Business School", "London", UK, 51.5263, -0.1608, "LBS"),
  known("University of Oxford", "Oxford", UK, 51.7548, -1.2544, "Oxford", "Oxford University"),
  known("University of Cambridge", "Cambridge", UK, 52.2043, 0.1149, "Cambridge", "Cambridge University"),
  known("University of Warwick", "Coventry", UK, 52.3793, -1.5615, "Warwick", "Warwick University"),
  known("Durham University", "Durham", UK, 54.765, -1.5782, "Durham", "University of Durham"),
  known("University of Bristol", "Bristol", UK, 51.4584, -2.603, "Bristol", "Bristol University"),
  known("University of Bath", "Bath", UK, 51.3782, -2.3264, "Bath", "Bath University"),
  known("University of Exeter", "Exeter", UK, 50.7365, -3.5344, "Exeter", "Exeter University"),
  known("University of Edinburgh", "Edinburgh", UK, 55.9445, -3.1892, "Edinburgh", "Edinburgh University"),
  known("University of St Andrews", "St Andrews", UK, 56.3417, -2.7943, "St Andrews", "St. Andrews"),
  known("University of Glasgow", "Glasgow", UK, 55.8721, -4.2882, "Glasgow", "Glasgow University"),
  known("University of Strathclyde", "Glasgow", UK, 55.8621, -4.2424, "Strathclyde"),
  known("University of Aberdeen", "Aberdeen", UK, 57.1648, -2.1015, "Aberdeen"),
  known("University of Manchester", "Manchester", UK, 53.4668, -2.2339, "Manchester", "Manchester University"),
  known("University of Leeds", "Leeds", UK, 53.8067, -1.555, "Leeds", "Leeds University"),
  known("University of Sheffield", "Sheffield", UK, 53.3811, -1.4883, "Sheffield"),
  known("University of York", "York", UK, 53.9461, -1.0518, "York"),
  known("University of Nottingham", "Nottingham", UK, 52.9388, -1.1966, "Nottingham", "Nottingham University"),
  known("University of Birmingham", "Birmingham", UK, 52.4508, -1.9305, "Birmingham", "Birmingham University"),
  known("University of Liverpool", "Liverpool", UK, 53.4064, -2.9663, "Liverpool"),
  known("Newcastle University", "Newcastle upon Tyne", UK, 54.9792, -1.6147, "Newcastle", "University of Newcastle"),
  known("Lancaster University", "Lancaster", UK, 54.0104, -2.7877, "Lancaster", "University of Lancaster"),
  known("Loughborough University", "Loughborough", UK, 52.765, -1.2321, "Loughborough"),
  known("University of Southampton", "Southampton", UK, 50.9346, -1.3959, "Southampton"),
  known("University of Reading", "Reading", UK, 51.4414, -0.9418, "Reading"),
  known("University of Surrey", "Guildford", UK, 51.2431, -0.5895, "Surrey"),
  known("University of Sussex", "Brighton", UK, 50.8671, -0.0879, "Sussex"),
  known("University of Kent", "Canterbury", UK, 51.2969, 1.0632, "Kent"),
  known("University of East Anglia", "Norwich", UK, 52.6219, 1.2392, "UEA"),
  known("University of Leicester", "Leicester", UK, 52.6211, -1.1246, "Leicester"),
  known("University of Essex", "Colchester", UK, 51.8777, 0.9472, "Essex"),
  known("Cardiff University", "Cardiff", UK, 51.4866, -3.1789, "Cardiff", "University of Cardiff"),
  known("Swansea University", "Swansea", UK, 51.6097, -3.9806, "Swansea"),
  known("Queen's University Belfast", "Belfast", UK, 54.5844, -5.934, "Queen's Belfast", "QUB"),
  // Ireland and continental Europe
  known("Trinity College Dublin", "Dublin", "Ireland", 53.3438, -6.2546, "TCD", "Trinity Dublin"),
  known("University College Dublin", "Dublin", "Ireland", 53.3083, -6.2236, "UCD"),
  known("Bocconi University", "Milan", "Italy", 45.4504, 9.1898, "Bocconi", "Università Bocconi"),
  known("HEC Paris", "Paris", "France", 48.7579, 2.1699, "HEC"),
  known("Sciences Po", "Paris", "France", 48.8541, 2.3284),
  known("ESSEC Business School", "Paris", "France", 49.0333, 2.0777, "ESSEC"),
  known("ESCP Business School", "Paris", "France", 48.8648, 2.3797, "ESCP"),
  known("INSEAD", "Fontainebleau", "France", 48.4053, 2.6852),
  known("Sorbonne University", "Paris", "France", 48.8471, 2.3567, "Sorbonne"),
  known("University of St. Gallen", "St. Gallen", "Switzerland", 47.4317, 9.3747, "St. Gallen", "St Gallen", "HSG"),
  known("ETH Zurich", "Zurich", "Switzerland", 47.3763, 8.5477, "ETH"),
  known("University of Zurich", "Zurich", "Switzerland", 47.3743, 8.551),
  known("University of Amsterdam", "Amsterdam", "Netherlands", 52.3558, 4.9557, "UvA"),
  known("Erasmus University Rotterdam", "Rotterdam", "Netherlands", 51.9173, 4.5256, "Erasmus", "Rotterdam School of Management"),
  known("Maastricht University", "Maastricht", "Netherlands", 50.8472, 5.6866, "Maastricht"),
  known("Leiden University", "Leiden", "Netherlands", 52.1572, 4.4852, "Leiden"),
  known("KU Leuven", "Leuven", "Belgium", 50.8779, 4.7003, "Leuven"),
  known("Copenhagen Business School", "Copenhagen", "Denmark", 55.6816, 12.5299, "CBS"),
  known("Stockholm School of Economics", "Stockholm", "Sweden", 59.3425, 18.0573, "SSE"),
  known("WHU – Otto Beisheim School of Management", "Vallendar", "Germany", 50.3996, 7.6131, "WHU"),
  known("University of Mannheim", "Mannheim", "Germany", 49.4833, 8.4622, "Mannheim"),
  known("Frankfurt School of Finance & Management", "Frankfurt", "Germany", 50.1319, 8.6968, "Frankfurt School"),
  known("Goethe University Frankfurt", "Frankfurt", "Germany", 50.1271, 8.6677, "Goethe University"),
  known("LMU Munich", "Munich", "Germany", 48.1508, 11.5803, "LMU", "Ludwig Maximilian University of Munich"),
  known("Technical University of Munich", "Munich", "Germany", 48.1497, 11.5679, "TUM"),
  known("Humboldt University of Berlin", "Berlin", "Germany", 52.518, 13.3936, "Humboldt"),
  known("Vienna University of Economics and Business", "Vienna", "Austria", 48.2135, 16.4086, "WU Vienna", "WU"),
  known("IE University", "Madrid", "Spain", 40.4381, -3.6892, "IE", "IE Business School"),
  known("ESADE", "Barcelona", "Spain", 41.3945, 2.1126, "ESADE Business School"),
  known("Nova School of Business and Economics", "Lisbon", "Portugal", 38.6787, -9.3261, "Nova SBE"),
  known("Charles University", "Prague", "Czechia", 50.0865, 14.4245),
  known("University of Warsaw", "Warsaw", "Poland", 52.2403, 21.0186),
  known("Central European University", "Vienna", "Austria", 48.1734, 16.3899, "CEU"),
  // North America
  known("Harvard University", "Cambridge, MA", US, 42.377, -71.1167, "Harvard"),
  known("Massachusetts Institute of Technology", "Cambridge, MA", US, 42.3601, -71.0942, "MIT"),
  known("Boston University", "Boston", US, 42.3505, -71.1054, "BU"),
  known("Yale University", "New Haven", US, 41.3163, -72.9223, "Yale"),
  known("Brown University", "Providence", US, 41.8268, -71.4025, "Brown"),
  known("Dartmouth College", "Hanover", US, 43.7044, -72.2887, "Dartmouth"),
  known("Columbia University", "New York", US, 40.8075, -73.9626, "Columbia"),
  known("New York University", "New York", US, 40.7295, -73.9965, "NYU"),
  known("Cornell University", "Ithaca", US, 42.4534, -76.4735, "Cornell"),
  known("Princeton University", "Princeton", US, 40.3431, -74.6551, "Princeton"),
  known("University of Pennsylvania", "Philadelphia", US, 39.9522, -75.1932, "UPenn", "Penn", "Wharton"),
  known("Georgetown University", "Washington, DC", US, 38.9076, -77.0723, "Georgetown"),
  known("Johns Hopkins University", "Baltimore", US, 39.3299, -76.6205, "Johns Hopkins"),
  known("Duke University", "Durham, NC", US, 36.0014, -78.9382, "Duke"),
  known("University of Virginia", "Charlottesville", US, 38.0336, -78.508, "UVA"),
  known("University of Chicago", "Chicago", US, 41.7886, -87.5987, "UChicago"),
  known("Northwestern University", "Evanston", US, 42.0565, -87.6753, "Northwestern"),
  known("University of Michigan", "Ann Arbor", US, 42.278, -83.7382, "Michigan"),
  known("University of Notre Dame", "Notre Dame", US, 41.7052, -86.2353, "Notre Dame"),
  known("Vanderbilt University", "Nashville", US, 36.1447, -86.8027, "Vanderbilt"),
  known("Emory University", "Atlanta", US, 33.7925, -84.324, "Emory"),
  known("University of Texas at Austin", "Austin", US, 30.2849, -97.7341, "UT Austin"),
  known("Stanford University", "Stanford", US, 37.4275, -122.1697, "Stanford"),
  known("University of California, Berkeley", "Berkeley", US, 37.8719, -122.2585, "UC Berkeley", "Berkeley"),
  known("University of California, Los Angeles", "Los Angeles", US, 34.0689, -118.4452, "UCLA"),
  known("University of Southern California", "Los Angeles", US, 34.0224, -118.2851, "USC"),
  known("University of Toronto", "Toronto", "Canada", 43.6629, -79.3957, "Toronto", "U of T"),
  known("McGill University", "Montreal", "Canada", 45.5048, -73.5772, "McGill"),
  known("Queen's University", "Kingston", "Canada", 44.2253, -76.4951, "Queen's University at Kingston"),
  known("Western University", "London, Ontario", "Canada", 43.0096, -81.2737, "Ivey", "University of Western Ontario"),
  known("University of British Columbia", "Vancouver", "Canada", 49.2606, -123.246, "UBC"),
  // Asia and the Middle East
  known("National University of Singapore", "Singapore", "Singapore", 1.2966, 103.7764, "NUS"),
  known("Nanyang Technological University", "Singapore", "Singapore", 1.3483, 103.6831, "NTU"),
  known("Singapore Management University", "Singapore", "Singapore", 1.2963, 103.8502, "SMU"),
  known("University of Hong Kong", "Hong Kong", "Hong Kong", 22.283, 114.1371, "HKU"),
  known("Hong Kong University of Science and Technology", "Hong Kong", "Hong Kong", 22.3364, 114.2655, "HKUST"),
  known("Chinese University of Hong Kong", "Hong Kong", "Hong Kong", 22.4196, 114.2068, "CUHK"),
  known("Peking University", "Beijing", "China", 39.9869, 116.3059, "PKU"),
  known("Tsinghua University", "Beijing", "China", 40.0, 116.3265, "Tsinghua"),
  known("Fudan University", "Shanghai", "China", 31.2974, 121.5036, "Fudan"),
  known("University of Tokyo", "Tokyo", "Japan", 35.7127, 139.762, "Todai"),
  known("Seoul National University", "Seoul", "South Korea", 37.4599, 126.9519, "SNU"),
  known("Indian Institute of Management Ahmedabad", "Ahmedabad", "India", 23.0325, 72.5362, "IIM Ahmedabad", "IIMA"),
  known("University of Delhi", "Delhi", "India", 28.6884, 77.2097, "Delhi University", "DU"),
  known("Ashoka University", "Sonipat", "India", 28.9457, 77.1021, "Ashoka"),
  known("New York University Abu Dhabi", "Abu Dhabi", "United Arab Emirates", 24.5239, 54.4347, "NYU Abu Dhabi", "NYUAD"),
  known("Tel Aviv University", "Tel Aviv", "Israel", 32.1133, 34.8044),
  // Oceania, Africa and South America
  known("University of Sydney", "Sydney", "Australia", -33.8886, 151.1873, "Sydney"),
  known("University of New South Wales", "Sydney", "Australia", -33.9173, 151.2313, "UNSW"),
  known("University of Melbourne", "Melbourne", "Australia", -37.7983, 144.961, "Melbourne"),
  known("Australian National University", "Canberra", "Australia", -35.2777, 149.1185, "ANU"),
  known("University of Auckland", "Auckland", "New Zealand", -36.8523, 174.7691, "Auckland"),
  known("University of Cape Town", "Cape Town", "South Africa", -33.9577, 18.4612, "UCT"),
  known("University of the Witwatersrand", "Johannesburg", "South Africa", -26.1929, 28.0305, "Wits"),
  known("American University in Cairo", "Cairo", "Egypt", 30.0199, 31.4996, "AUC"),
  known("University of Lagos", "Lagos", "Nigeria", 6.5158, 3.3966, "UNILAG"),
  known("University of São Paulo", "São Paulo", "Brazil", -23.5614, -46.7308, "USP", "University of Sao Paulo"),
  known("Fundação Getulio Vargas", "São Paulo", "Brazil", -23.5596, -46.6566, "FGV"),
  known("Pontifical Catholic University of Chile", "Santiago", "Chile", -33.4411, -70.6408, "PUC Chile"),
  known("University of Buenos Aires", "Buenos Aires", "Argentina", -34.5997, -58.3731, "UBA"),
  known("Tecnológico de Monterrey", "Monterrey", "Mexico", 25.6515, -100.2895, "Tec de Monterrey", "ITESM"),
];

/** Folds case, accents, punctuation and a leading "the" so typed names match. */
export function universityKey(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/^the /, "");
}

const KNOWN_BY_KEY: ReadonlyMap<string, KnownUniversity> = (() => {
  const index = new Map<string, KnownUniversity>();
  // Full names first so an alias can never shadow another university's name.
  for (const university of KNOWN_UNIVERSITIES) index.set(universityKey(university.name), university);
  for (const university of KNOWN_UNIVERSITIES) {
    for (const alias of university.aliases ?? []) {
      const key = universityKey(alias);
      if (!index.has(key)) index.set(key, university);
    }
  }
  return index;
})();

export function findKnownUniversity(name: string): KnownUniversity | undefined {
  const key = universityKey(name);
  return key ? KNOWN_BY_KEY.get(key) : undefined;
}

export function isValidCoordinatePair(latitude: number, longitude: number): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
  );
}

export type UniversityInput =
  | { ok: false; error: string }
  | {
      ok: true;
      university: string | null;
      latitude: number | null;
      longitude: number | null;
      /** False when the university cannot be placed on the map yet. */
      mapped: boolean;
    };

/**
 * Validates the admin Team form's university fields. A recognised name is
 * stored in its listed spelling so members group under one dot; entered
 * coordinates always win, which lets an administrator correct a position.
 */
export function resolveUniversityInput(
  university: string,
  latitudeText: string,
  longitudeText: string,
): UniversityInput {
  const name = university.trim().replace(/\s+/g, " ");
  const hasLatitude = latitudeText.trim() !== "";
  const hasLongitude = longitudeText.trim() !== "";
  if (!name) {
    if (hasLatitude || hasLongitude) {
      return { ok: false, error: "Enter the university name before its map position." };
    }
    return { ok: true, university: null, latitude: null, longitude: null, mapped: false };
  }
  if (hasLatitude !== hasLongitude) {
    return { ok: false, error: "Enter both latitude and longitude, or leave both blank." };
  }
  const listed = findKnownUniversity(name);
  const stored = listed?.name ?? name;
  if (!hasLatitude) {
    return { ok: true, university: stored, latitude: null, longitude: null, mapped: Boolean(listed) };
  }
  const latitude = Number(latitudeText.trim());
  const longitude = Number(longitudeText.trim());
  if (!isValidCoordinatePair(latitude, longitude)) {
    return {
      ok: false,
      error: "Latitude must be between -90 and 90, and longitude between -180 and 180.",
    };
  }
  return { ok: true, university: stored, latitude, longitude, mapped: true };
}

/** Tells the administrator when a saved university still needs a map position. */
export function teamMemberSavedMessage(
  saved: string,
  input: Extract<UniversityInput, { ok: true }>,
): string {
  return input.university && !input.mapped
    ? `${saved} ${input.university} is not in the built-in list, so add its latitude and longitude to show it on the homepage map.`
    : saved;
}

export type UniversityMember = {
  name: string;
  role: string;
  university?: string;
  universityLatitude?: number;
  universityLongitude?: number;
};

export type MappedUniversity = {
  id: string;
  name: string;
  /** City and country when the university is in the built-in list. */
  place?: string;
  latitude: number;
  longitude: number;
  members: { name: string; role: string }[];
};

/**
 * Groups members by university and keeps the universities that can be placed.
 * Members keep the order they are given in, and universities are ordered west
 * to east so the list reads across the map.
 */
export function mapUniversities(members: readonly UniversityMember[]): MappedUniversity[] {
  const byKey = new Map<string, MappedUniversity & { located: boolean }>();
  for (const member of members) {
    const typed = member.university?.trim();
    if (!typed) continue;
    const listed = findKnownUniversity(typed);
    const key = universityKey(listed?.name ?? typed);
    if (!key) continue;
    const entered =
      member.universityLatitude !== undefined &&
      member.universityLongitude !== undefined &&
      isValidCoordinatePair(member.universityLatitude, member.universityLongitude)
        ? { latitude: member.universityLatitude, longitude: member.universityLongitude }
        : undefined;
    let entry = byKey.get(key);
    if (!entry) {
      const position = entered ?? listed;
      entry = {
        id: key.replace(/ /g, "-"),
        name: listed?.name ?? typed,
        place: listed
          ? listed.city === listed.country
            ? listed.country
            : `${listed.city}, ${listed.country}`
          : undefined,
        latitude: position?.latitude ?? 0,
        longitude: position?.longitude ?? 0,
        located: Boolean(position),
        members: [],
      };
      byKey.set(key, entry);
    } else if (entered && !entry.located) {
      entry.latitude = entered.latitude;
      entry.longitude = entered.longitude;
      entry.located = true;
    }
    entry.members.push({ name: member.name, role: member.role });
  }
  return [...byKey.values()]
    .filter((entry) => entry.located)
    .map(({ id, name, place, latitude, longitude, members: grouped }) => ({
      id, name, place, latitude, longitude, members: grouped,
    }))
    .sort((a, b) => a.longitude - b.longitude || a.name.localeCompare(b.name, "en-GB"));
}
