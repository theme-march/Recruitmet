"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Plane, Plus, Trash2 } from "lucide-react";

type Leg = { airline: string; flight: string; from: string; to: string; departure: string; arrival: string };
const emptyLeg = (): Leg => ({ airline: "", flight: "", from: "", to: "", departure: "", arrival: "" });
const summaryNames = ["airline", "flightNumber", "departureAirport", "destination", "departureDate", "arrivalDate"] as const;

export function FlightRouteFields() {
  const root = useRef<HTMLDivElement>(null);
  const [legs, setLegs] = useState<Leg[]>([emptyLeg()]);
  const read = (name: string) => (root.current?.querySelector(`[name="${name}"]`) as HTMLInputElement | HTMLTextAreaElement | null)?.value || "";
  function write(name: string, value: string) {
    const control = root.current?.querySelector(`[name="${name}"]`) as HTMLInputElement | HTMLTextAreaElement | null;
    if (control) control.value = value;
  }
  function update(next: Leg[]) {
    setLegs(next);
    const first = next[0], last = next[next.length - 1];
    const summary = [first.airline, first.flight, first.from, last.to, first.departure, last.arrival];
    summaryNames.forEach((name, index) => write(name, summary[index]));
    write("connections", next.map(leg => [leg.flight, `${leg.from} → ${leg.to}`, leg.departure, leg.arrival].join(" | ")).join("\n"));
    write("flightSegments", JSON.stringify(next));
  }
  useEffect(() => {
    const form = root.current?.closest("form");
    if (!form) return;
    function load(event: Event) {
      const ocrValues = (event as CustomEvent).detail?.source === "ocr" ? (event as CustomEvent).detail.values as Record<string, string> : undefined;
      if (ocrValues && ![...summaryNames, "connections", "flightSegments"].some(name => name in ocrValues)) return;
      let next: Leg[] = [];
      try {
        const parsed = JSON.parse(ocrValues ? ocrValues.flightSegments || "" : read("flightSegments"));
        if (Array.isArray(parsed)) next = parsed.map(item => Object.fromEntries(Object.keys(emptyLeg()).map(key => [key, typeof item?.[key] === "string" ? item[key] : ""])) as Leg);
      } catch { /* Older records store the route as connection lines. */ }
      if (!next.length) next = (ocrValues ? ocrValues.connections || "" : read("connections")).split("\n").filter(line => line.includes(" | ") && line.includes("→")).map(line => {
        const [flight = "", route = "", departure = "", arrival = ""] = line.split(" | ");
        const [from = "", to = ""] = route.split("→").map(value => value.trim());
        return { airline: read("airline"), flight, from, to, departure, arrival };
      });
      if (!next.length) next = [{ airline: read("airline"), flight: read("flightNumber"), from: read("departureAirport"), to: read("destination"), departure: read("departureDate"), arrival: read("arrivalDate") }];
      update(next);
    }
    form.addEventListener("workflow-fields-filled", load);
    return () => form.removeEventListener("workflow-fields-filled", load);
  }, []);
  return <div ref={root} className="pipeline-flight-leg-editor">
    <div hidden aria-hidden="true">
      {summaryNames.map(name => <input key={name} type="text" name={name} tabIndex={-1} />)}
      <textarea name="connections" tabIndex={-1} />
      <textarea name="flightSegments" tabIndex={-1} />
    </div>
    {legs.map((leg, index) => <div className="pipeline-flight-leg" key={index}>
      <div className="pipeline-flight-leg-heading">
        <div className="pipeline-flight-leg-title">
          <span className="pipeline-flight-leg-icon" aria-hidden="true"><Plane size={17} /></span>
          <div>
            <h4>Flight {index + 1}</h4>
            {(leg.from || leg.to) && <p className="pipeline-flight-leg-route"><span>{leg.from || "Departure"}</span><ArrowRight size={13} aria-hidden="true" /><span>{leg.to || "Arrival"}</span></p>}
          </div>
        </div>
        {legs.length > 1 && <button type="button" data-action-ui="danger" data-action-size="compact" aria-label={`Remove flight ${index + 1}`} onClick={() => update(legs.filter((_, position) => position !== index))}><Trash2 size={14} aria-hidden="true" />Remove</button>}
      </div>
      <div className="form-grid pipeline-flight-leg-fields">
        {([
          ["airline", "Airline", "text", "e.g. Gulf Air"],
          ["flight", "Flight Number", "text", "e.g. GF 251"],
          ["from", "From / Departure Airport", "text", "City or airport"],
          ["to", "To / Arrival Airport", "text", "City or airport"],
          ["departure", "Departure Date & Time", "datetime-local", ""],
          ["arrival", "Arrival Date & Time", "datetime-local", ""],
        ] as const).map(([key, label, type, placeholder]) => <label key={key}>
          <span>{label}{["airline", "flight", "departure"].includes(key) && <em> *</em>}</span>
          <input aria-label={`Flight ${index + 1}: ${label}`} type={type} placeholder={placeholder} required={["airline", "flight", "departure"].includes(key)} value={leg[key]} onChange={event => update(legs.map((item, position) => position === index ? { ...item, [key]: event.target.value } : item))} />
        </label>)}
      </div>
    </div>)}
    <button type="button" data-action-ui="secondary" data-action-size="normal" className="pipeline-add-flight" onClick={() => update([...legs, { ...emptyLeg(), airline: legs[legs.length - 1].airline, from: legs[legs.length - 1].to }])}><Plus size={16} aria-hidden="true" />Add connecting flight</button>
  </div>;
}
