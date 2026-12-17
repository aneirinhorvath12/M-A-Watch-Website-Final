/**
 * Universities shown on the Team page map.
 *
 * Sample list. In the long run this should come from a university field on
 * team member records in the admin area, so the map follows the team.
 */
export type Continent = "Africa" | "Asia" | "Europe" | "North America" | "Oceania" | "South America";

export type University = {
  id: string;
  name: string;
  shortName: string;
  city: string;
  country: string;
  continent: Continent;
  latitude: number;
  longitude: number;
};

export const UNIVERSITIES: readonly University[] = [
  {
    id: "berkeley",
    name: "University of California, Berkeley",
    shortName: "UC Berkeley",
    city: "Berkeley",
    country: "United States",
    continent: "North America",
    latitude: 37.8719,
    longitude: -122.2585,
  },
  {
    id: "penn",
    name: "University of Pennsylvania",
    shortName: "UPenn",
    city: "Philadelphia",
    country: "United States",
    continent: "North America",
    latitude: 39.9522,
    longitude: -75.1932,
  },
  {
    id: "lse",
    name: "London School of Economics",
    shortName: "LSE",
    city: "London",
    country: "United Kingdom",
    continent: "Europe",
    latitude: 51.5144,
    longitude: -0.1165,
  },
  {
    id: "oxford",
    name: "University of Oxford",
    shortName: "Oxford",
    city: "Oxford",
    country: "United Kingdom",
    continent: "Europe",
    latitude: 51.7548,
    longitude: -1.2544,
  },
  {
    id: "nus",
    name: "National University of Singapore",
    shortName: "NUS",
    city: "Singapore",
    country: "Singapore",
    continent: "Asia",
    latitude: 1.2966,
    longitude: 103.7764,
  },
];
