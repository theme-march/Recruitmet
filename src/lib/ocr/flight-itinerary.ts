import { normalizeDate, isValidISODate } from "./viz.ts";

const datePattern = /\b(?:\d{4}[-/]\d{2}[-/]\d{2}|\d{1,2}\s*[A-Za-z]{3,9}\s*\d{2,4}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4})\b/g;
function flightDate(value: string): string | undefined {
  const compact = value.match(/^(\d{1,2})\s*([A-Za-z]{3,9})\s*(\d{2}|\d{4})$/);
  if (compact) value = `${compact[1]} ${compact[2].slice(0, 3)} ${compact[3].length === 2 ? "20" + compact[3] : compact[3]}`;
  const date = normalizeDate(value);
  return date && isValidISODate(date) ? date : undefined;
}

/** Read common labels and itinerary-table rows without inventing dates, times or airlines. */
export function extractFlightItinerary(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  const lines = text.replace(/\r/g, "").split("\n").map(line => line.trim()).filter(Boolean);
  const pnrIndex = lines.findIndex(line => /^Airline\s+PNR\b/i.test(line));
  if (pnrIndex >= 0) {
    const inline = lines[pnrIndex].match(/^Airline\s+PNR\s*[:=]\s*([A-Z0-9]{5,8})\b/i)?.[1];
    const next = lines[pnrIndex + 1]?.replace(/^[^A-Z0-9]+/i, "").match(/^([A-Z0-9]{5,8})\b/i)?.[1];
    if (inline || next) result.pnr = inline || next!;
  }
  for (const [name, labels] of [["departureDate", "Departure(?: Date(?: and Time| & Time)?)?|Depart"], ["arrivalDate", "Arrival(?: Date(?: and Time| & Time)?)?|Arrive"]]) {
    for (let index = 0; index < lines.length; index++) {
      const match = lines[index].match(new RegExp(`^(?:${labels})\\s*[:=]?\\s*(.*)$`, "i"));
      if (!match) continue;
      const value = [match[1], ...lines.slice(index + 1, index + 3).filter(line => !/^(?:Arrival|Departure|PNR|Flight|From|To)\b/i.test(line))].join(" ");
      const date = value.match(datePattern)?.map(flightDate).find(Boolean);
      const time = value.match(/\b(?:[01]?\d|2[0-3]):[0-5]\d\b/)?.[0];
      if (date && time) { result[name] = `${date}T${time.padStart(5, "0")}`; break; }
    }
  }
  const header = lines.findIndex(line => /Flight\s*(?:#|No|Number).*\bFrom\b.*\bTo\b|^Flight\s*#\s*$/i.test(line));
  if (header < 0) return result;
  const table = lines.slice(header + 1);
  type Segment = { flight: string; from?: string; to?: string; departure?: string; arrival?: string; airline?: string };
  const segments: Segment[] = [];
  let start = 0;
  for (let index = 0; index < table.length; index++) {
    const flight = table[index].match(/^(?:Flight\s*(?:#|No\.?|Number)?\s*[:=-]?\s*)?([A-Z0-9]{2})[ -]?(\d{1,4}[A-Z]?)(?=\s|$)/);
    if (!flight) continue;
    const block = table.slice(start, index + 1).join("\n");
    const dates = [...block.matchAll(datePattern)].map(match => flightDate(match[0])).filter((date): date is string => Boolean(date));
    const times = [...block.matchAll(/\b(?:[01]?\d|2[0-3]):[0-5]\d\b/g)].map(match => match[0].padStart(5, "0"));
    const cities = [...block.matchAll(/(?<![A-Za-z])([A-Z][A-Za-z .']{1,45}?)\s*-(?=\s|$)/g)].map(match => match[1].trim().replace(/^[A-Z]\s+(?=[A-Z][a-z])/, ""));
    const airline = block.split("\n").map(line => line.match(/^([A-Z][A-Za-z'-]*(?:\s+[A-Z][A-Za-z'-]*){0,3}\s+(?:Air(?:lines?)?|Airways))\b/)?.[1]).find(Boolean);
    segments.push({ flight: `${flight[1]} ${flight[2]}`, from: cities[0], to: cities[1],
      departure: dates[0] && times[0] ? `${dates[0]}T${times[0]}` : undefined,
      arrival: dates[1] && times[1] ? `${dates[1]}T${times[1]}` : undefined, airline });
    start = index + 1;
  }
  if (!segments.length) return result;
  const first = segments[0], last = segments[segments.length - 1];
  result.flightNumber = first.flight;
  if (first.airline) result.airline = first.airline;
  if (first.from) result.departureAirport = first.from;
  if (last.to) result.destination = last.to;
  if (first.departure) result.departureDate = first.departure;
  if (last.arrival) result.arrivalDate = last.arrival;
  result.flightSegments = JSON.stringify(segments.map(segment => ({ airline: segment.airline || "", flight: segment.flight, from: segment.from || "", to: segment.to || "", departure: segment.departure || "", arrival: segment.arrival || "" })));
  if (segments.length > 1) result.connections = segments.map(segment => [segment.flight, [segment.from, segment.to].filter(Boolean).join(" → "), segment.departure, segment.arrival].filter(Boolean).join(" | ")).join("\n");
  return result;
}
