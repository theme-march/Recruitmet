import test from "node:test";
import assert from "node:assert/strict";
import { parseWorkflowText, type WorkflowOCRField } from "../src/lib/ocr/workflow-fields.ts";
const fields: WorkflowOCRField[] = ["airline", "flightNumber", "pnr", "ticketNumber", "departureAirport", "destination", "departureDate", "arrivalDate", "connections", "baggage", "flightSegments"].map(name => ({ name, label: name, type: /Date$/.test(name) ? "datetime-local" : "text" }));

const itinerary = `Itinerary
Airline PNR   Date of Issue
ABC123   31Jan26
Itinerary Information
Flight #   From   To   Depart   Arrive   Seat Info
Baggage :
Tue,   Tue,   Class : Economy
Dhaka -
Bahrain -   03 Mar 26   03 Mar 26   Duration : 6h 35m
Gulf Air   Bahrain Intl   Status :
Intl Arpt   09:40   13:15
GF 251   Industrie A321 NEO
Special Svc :
Baggage :
Wed,   Wed,   Class : Economy
Bahrain -   Moscow -   04 Mar 26   04 Mar 26
Gulf Air   Bahrain Intl   Domodedovo   Status :
GF 12   01:35   07:55`;

test("connecting itineraries use first departure and final arrival, preserving both flight segments", () => {
  const result = parseWorkflowText(itinerary, fields);
  assert.equal(result.airline, "Gulf Air");
  assert.equal(result.flightNumber, "GF 251");
  assert.equal(result.pnr, "ABC123");
  assert.equal(result.departureAirport, "Dhaka");
  assert.equal(result.destination, "Moscow");
  assert.equal(result.departureDate, "2026-03-03T09:40");
  assert.equal(result.arrivalDate, "2026-03-04T07:55");
  assert.match(result.connections, /GF 251.*Dhaka → Bahrain/);
  assert.match(result.connections, /GF 12.*Bahrain → Moscow/);
  assert.equal(result.baggage, undefined);
  assert.equal(result.ticketNumber, undefined);
});

test("common labelled airline tickets keep PNR and e-ticket number separate", () => {
  const result = parseWorkflowText(`Airline: Example Airways
Flight No: XY-123
Booking Reference: TEST99
Ticket Number: 123-4567890123
From: Dhaka (DAC)
To: Dubai (DXB)
Departure: 25 DEC 26 18:45
Arrival: 25 DEC 26 22:15
Baggage: 30 kg`, fields);
  assert.equal(result.airline, "Example Airways");
  assert.equal(result.flightNumber, "XY-123");
  assert.equal(result.pnr, "TEST99");
  assert.equal(result.ticketNumber, "123-4567890123");
  assert.equal(result.departureDate, "2026-12-25T18:45");
  assert.equal(result.arrivalDate, "2026-12-25T22:15");
  assert.equal(result.baggage, "30 kg");
});

test("headers, issue dates and missing times never become flight data", () => {
  const result = parseWorkflowText(`Airline PNR   Date of Issue
Flight #
Date of Issue: 31Jan26
Departure Date: 03 Mar 26
Baggage:
Class: Economy`, fields);
  assert.equal(result.airline, undefined);
  assert.equal(result.flightNumber, undefined);
  assert.equal(result.departureDate, undefined);
  assert.equal(result.baggage, undefined);
});

test("ISO local datetimes survive normalization without a time-zone shift", () => {
  const result = parseWorkflowText("Flight No: GF 251\nDeparture: 2026-03-03T09:40", fields);
  assert.equal(result.departureDate, "2026-03-03T09:40");
});

 test("OCR returns an editable row for every itinerary leg with its own arrival", () => {
  const result = parseWorkflowText(itinerary, fields);
  const rows = JSON.parse(result.flightSegments);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { airline: "Gulf Air", flight: "GF 251", from: "Dhaka", to: "Bahrain", departure: "2026-03-03T09:40", arrival: "2026-03-03T13:15" });
  assert.deepEqual(rows[1], { airline: "Gulf Air", flight: "GF 12", from: "Bahrain", to: "Moscow", departure: "2026-03-04T01:35", arrival: "2026-03-04T07:55" });
});
