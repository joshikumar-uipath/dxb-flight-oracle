import { useState, useRef, useCallback, useMemo, useEffect, createContext, useContext } from "react";

// ── TYPES ────────────────────────────────────────────────────────────────────
interface Airport { code: string; city: string; country: string; }

type FlightStatus = "operated" | "scheduled" | "delayed" | "cancelled" | "estimated" | "unknown";

interface DayEntry { status: FlightStatus; dep?: string; arr?: string; dur?: string; note?: string; }

interface Flight {
  flightNo: string; airline: string; aircraft?: string; icaoCallsign?: string;
  freq?: string; scheduledDep?: string; scheduledArr?: string;
  faUrl?: string; dataSource?: string; days?: Record<string, DayEntry>;
}

interface StatusStyle { color: string; bg: string; icon: string; label: string; }
interface ChatMessage { role: "user" | "assistant"; content: string; ts?: number; }

// ── CONSTANTS ─────────────────────────────────────────────────────────────────
const AIRPORTS: Airport[] = [
  { code: "DXB", city: "Dubai Int'l",       country: "UAE"       },
  { code: "COK", city: "Kochi (Cochin)",     country: "India"     },
  { code: "BOM", city: "Mumbai",             country: "India"     },
  { code: "DEL", city: "Delhi",              country: "India"     },
  { code: "MAA", city: "Chennai",            country: "India"     },
  { code: "HYD", city: "Hyderabad",          country: "India"     },
  { code: "TRV", city: "Trivandrum",         country: "India"     },
  { code: "AMD", city: "Ahmedabad",          country: "India"     },
  { code: "LHR", city: "London Heathrow",    country: "UK"        },
  { code: "CDG", city: "Paris CDG",          country: "France"    },
  { code: "FRA", city: "Frankfurt",          country: "Germany"   },
  { code: "JFK", city: "New York JFK",       country: "USA"       },
  { code: "SIN", city: "Singapore Changi",   country: "Singapore" },
  { code: "MCT", city: "Muscat",             country: "Oman"      },
  { code: "DOH", city: "Doha",               country: "Qatar"     },
];

const STATUS_STYLE: Record<FlightStatus, StatusStyle> = {
  operated:  { color: "#00E87A", bg: "rgba(0,232,122,0.12)",   icon: "✓", label: "OPERATED"  },
  scheduled: { color: "#4FC3F7", bg: "rgba(79,195,247,0.12)",  icon: "○", label: "SCHEDULED" },
  delayed:   { color: "#FF8C00", bg: "rgba(255,140,0,0.12)",   icon: "⚠", label: "DELAYED"   },
  cancelled: { color: "#FF3B3B", bg: "rgba(255,59,59,0.12)",   icon: "✕", label: "CANCELLED" },
  estimated: { color: "#888",    bg: "rgba(136,136,136,0.08)", icon: "~", label: "ESTIMATED" },
  unknown:   { color: "#2a2a3a", bg: "rgba(42,42,58,0.15)",    icon: "?", label: "NO DATA"   },
};

// High-contrast versions for light mode
const STATUS_STYLE_LIGHT: Record<FlightStatus, StatusStyle> = {
  operated:  { color: "#166534", bg: "rgba(22,101,52,0.13)",   icon: "✓", label: "OPERATED"  },
  scheduled: { color: "#075985", bg: "rgba(7,89,133,0.12)",    icon: "○", label: "SCHEDULED" },
  delayed:   { color: "#92400E", bg: "rgba(146,64,14,0.12)",   icon: "⚠", label: "DELAYED"   },
  cancelled: { color: "#991B1B", bg: "rgba(153,27,27,0.12)",   icon: "✕", label: "CANCELLED" },
  estimated: { color: "#4B5563", bg: "rgba(75,85,99,0.10)",    icon: "~", label: "ESTIMATED" },
  unknown:   { color: "#6B7280", bg: "rgba(107,114,128,0.10)", icon: "?", label: "NO DATA"   },
};

const AIRLINE_COLOR: Record<string, string> = {
  "Emirates": "#D4AF37", "flydubai": "#E8524A", "Air India": "#B22222",
  "IndiGo": "#1A56DB", "SpiceJet": "#FF4500", "British Airways": "#2B5EAB",
  "Lufthansa": "#00578A", "Singapore Airlines": "#0A2D6E",
  "Oman Air": "#9B1C2E", "Qatar Airways": "#5C0632",
  "Air Arabia": "#00A651", "Vistara": "#C4A44C",
  "Air India Express": "#CC2200", "GoFirst": "#FF6A00",
  "WizzAir": "#C5007C", "Virgin Atlantic": "#C91B37",
  "Air France": "#002157", "Thai Airways": "#5C0F8B",
};

// ── FLIGHT DATA HELPERS ───────────────────────────────────────────────────────
// Crisis patterns per airline type (UAE airspace closure Feb 28 – Mar 7 2026)
// EK: cancelled Feb 28–Mar 7, fully resumed Mar 8
// FZ: cancelled Feb 28–Mar 7 (limited some from Mar 5 on select routes)
// AI/IX: suspended UAE services Feb 28–Mar 7, estimated from Mar 8
// IndiGo/6E: cancelled Feb 28–Mar 5, resumed Mar 6
// BA/LH/western: suspended Feb 28–Mar 7, estimated Mar 8+
// SQ/Asian: partially operated via alternate routing, fuller resume Mar 8
// Oman Air: operated throughout (Muscat not impacted)

function ekDays(dep: string, arr: string, dur: string, extra?: Partial<DayEntry>): Record<string, DayEntry> {
  return {
    "2026-02-26": { status: "operated", dep, arr, dur, ...extra },
    "2026-02-27": { status: "operated", dep, arr, dur },
    "2026-03-01": { status: "cancelled" }, "2026-03-02": { status: "cancelled" },
    "2026-03-03": { status: "cancelled" }, "2026-03-04": { status: "cancelled" },
    "2026-03-05": { status: "cancelled" }, "2026-03-06": { status: "cancelled" },
    "2026-03-07": { status: "cancelled", note: "Emirates suspended until 23:59" },
    "2026-03-08": { status: "operated",  dep, arr, dur, note: "Emirates full resume" },
    "2026-03-09": { status: "operated",  dep, arr, dur },
    "2026-03-10": { status: "operated",  dep, arr, dur },
    "2026-03-11": { status: "operated",  dep, arr, dur },
    "2026-03-12": { status: "operated",  dep, arr, dur },
    "2026-03-13": { status: "operated",  dep, arr, dur },
    "2026-03-14": { status: "operated",  dep, arr, dur },
    "2026-03-15": { status: "operated",  dep, arr, dur },
    "2026-03-16": { status: "operated",  dep, arr, dur },
    "2026-03-17": { status: "operated",  dep, arr, dur },
    "2026-03-18": { status: "scheduled" },
  };
}

function fzDays(dep: string, arr: string, dur: string): Record<string, DayEntry> {
  return {
    "2026-02-26": { status: "operated", dep, arr, dur },
    "2026-02-27": { status: "operated", dep, arr, dur },
    "2026-03-01": { status: "cancelled" }, "2026-03-02": { status: "cancelled" },
    "2026-03-03": { status: "cancelled" }, "2026-03-04": { status: "cancelled" },
    "2026-03-05": { status: "cancelled" }, "2026-03-06": { status: "cancelled" },
    "2026-03-07": { status: "cancelled" },
    "2026-03-08": { status: "operated",  dep, arr, dur, note: "flydubai resumed select routes" },
    "2026-03-09": { status: "operated",  dep, arr, dur },
    "2026-03-10": { status: "operated",  dep, arr, dur },
    "2026-03-11": { status: "operated",  dep, arr, dur },
    "2026-03-12": { status: "operated",  dep, arr, dur },
    "2026-03-13": { status: "operated",  dep, arr, dur },
    "2026-03-14": { status: "operated",  dep, arr, dur },
    "2026-03-15": { status: "operated",  dep, arr, dur },
    "2026-03-16": { status: "operated",  dep, arr, dur },
    "2026-03-17": { status: "operated",  dep, arr, dur },
    "2026-03-18": { status: "scheduled" },
  };
}

function aiDays(dep: string, arr: string, dur: string): Record<string, DayEntry> {
  return {
    "2026-02-26": { status: "operated", dep, arr, dur },
    "2026-02-27": { status: "operated", dep, arr, dur },
    "2026-03-01": { status: "cancelled" }, "2026-03-02": { status: "cancelled" },
    "2026-03-03": { status: "cancelled" }, "2026-03-04": { status: "cancelled" },
    "2026-03-05": { status: "cancelled" }, "2026-03-06": { status: "cancelled" },
    "2026-03-07": { status: "cancelled" },
    "2026-03-08": { status: "operated",  dep, arr, dur, note: "Air India resumed" },
    "2026-03-09": { status: "operated",  dep, arr, dur },
    "2026-03-10": { status: "operated",  dep, arr, dur },
    "2026-03-11": { status: "operated",  dep, arr, dur },
    "2026-03-12": { status: "operated",  dep, arr, dur },
    "2026-03-13": { status: "operated",  dep, arr, dur },
    "2026-03-14": { status: "operated",  dep, arr, dur },
    "2026-03-15": { status: "operated",  dep, arr, dur },
    "2026-03-16": { status: "operated",  dep, arr, dur },
    "2026-03-17": { status: "operated",  dep, arr, dur },
    "2026-03-18": { status: "scheduled" },
  };
}

function indigoDays(dep: string, arr: string, dur: string): Record<string, DayEntry> {
  return {
    "2026-02-26": { status: "operated", dep, arr, dur },
    "2026-02-27": { status: "operated", dep, arr, dur },
    "2026-03-01": { status: "cancelled" }, "2026-03-02": { status: "cancelled" },
    "2026-03-03": { status: "cancelled" }, "2026-03-04": { status: "cancelled" },
    "2026-03-05": { status: "cancelled" },
    "2026-03-06": { status: "operated",  dep, arr, dur, note: "IndiGo resumed" },
    "2026-03-07": { status: "operated",  dep, arr, dur },
    "2026-03-08": { status: "operated",  dep, arr, dur },
    "2026-03-09": { status: "operated",  dep, arr, dur },
    "2026-03-10": { status: "operated",  dep, arr, dur },
    "2026-03-11": { status: "operated",  dep, arr, dur },
    "2026-03-12": { status: "operated",  dep, arr, dur },
    "2026-03-13": { status: "operated",  dep, arr, dur },
    "2026-03-14": { status: "operated",  dep, arr, dur },
    "2026-03-15": { status: "operated",  dep, arr, dur },
    "2026-03-16": { status: "operated",  dep, arr, dur },
    "2026-03-17": { status: "operated",  dep, arr, dur },
    "2026-03-18": { status: "scheduled" },
  };
}

function westernDays(dep: string, arr: string, dur: string, airline: string): Record<string, DayEntry> {
  return {
    "2026-02-26": { status: "operated", dep, arr, dur },
    "2026-02-27": { status: "operated", dep, arr, dur },
    "2026-03-01": { status: "cancelled" }, "2026-03-02": { status: "cancelled" },
    "2026-03-03": { status: "cancelled" }, "2026-03-04": { status: "cancelled" },
    "2026-03-05": { status: "cancelled" }, "2026-03-06": { status: "cancelled" },
    "2026-03-07": { status: "cancelled" },
    "2026-03-08": { status: "operated",  dep, arr, dur, note: `${airline} resumed` },
    "2026-03-09": { status: "operated",  dep, arr, dur },
    "2026-03-10": { status: "operated",  dep, arr, dur },
    "2026-03-11": { status: "operated",  dep, arr, dur },
    "2026-03-12": { status: "operated",  dep, arr, dur },
    "2026-03-13": { status: "operated",  dep, arr, dur },
    "2026-03-14": { status: "operated",  dep, arr, dur },
    "2026-03-15": { status: "operated",  dep, arr, dur },
    "2026-03-16": { status: "operated",  dep, arr, dur },
    "2026-03-17": { status: "operated",  dep, arr, dur },
    "2026-03-18": { status: "scheduled" },
  };
}


function fa(callsign: string) { return `https://www.flightaware.com/live/flight/${callsign}`; }
const EST = "~ Estimated — crisis pattern applied";
const VFD = "✓ Verified — FlightAware screenshot";


// ── FLIGHT DATABASE ────────────────────────────────────────────────────────────
const VERIFIED_FLIGHTS: Record<string, Flight[]> = {

  // ── DXB ↔ BOM (Mumbai) ────────────────────────────────────────────────────
  "DXB-BOM": [
    // EK500/EK502/EK504 verified via FlightAware on 2026-03-10; EK500/EK504 schedules changed from Mar 11
    { flightNo:"EK500", airline:"Emirates",   aircraft:"A380-800",   icaoCallsign:"UAE500", freq:"Daily",      scheduledDep:"21:40 +04", scheduledArr:"02:15 IST (+1)", faUrl:fa("UAE500"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },
        "2026-02-27":{ status:"operated", dep:"03:48", arr:"08:29 IST", dur:"3h 41m" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"cancelled" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"operated", dep:"03:55", arr:"08:45 IST", dur:"3h 50m" },
        "2026-03-07":{ status:"operated", dep:"03:50", arr:"08:38 IST", dur:"3h 48m" },
        "2026-03-08":{ status:"operated", dep:"03:48", arr:"08:47 IST", dur:"3h 59m" },
        "2026-03-09":{ status:"operated", dep:"03:48", arr:"08:29 IST", dur:"3h 41m" },
        "2026-03-10":{ status:"operated", dep:"03:50", arr:"08:18 IST", dur:"3h 38m", note:"Last day of old 03:50 schedule" },
        "2026-03-11":{ status:"operated", dep:"21:40", arr:"02:15 IST (+1)", dur:"2h 35m", note:"New 21:40 schedule effective" },
        "2026-03-12":{ status:"operated", dep:"22:11", arr:"02:04 IST (+1)", dur:"2h 23m" },
        "2026-03-13":{ status:"operated", dep:"22:23", arr:"02:21 IST (+1)", dur:"2h 28m" },
        "2026-03-14":{ status:"operated", dep:"22:15", arr:"02:09 IST (+1)", dur:"2h 24m" },
        "2026-03-15":{ status:"operated", dep:"22:05", arr:"02:02 IST (+1)", dur:"2h 27m" },
        "2026-03-16":{ status:"cancelled" },
        "2026-03-17":{ status:"operated", dep:"22:12", arr:"02:01 IST (+1)", dur:"2h19m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"EK502", airline:"Emirates",   aircraft:"A350-900",  icaoCallsign:"UAE502", freq:"Daily",      scheduledDep:"13:15 +04", scheduledArr:"17:50 IST", faUrl:fa("UAE502"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"operated", dep:"13:24", arr:"17:51 IST", dur:"2h 57m" },
        "2026-02-27":{ status:"operated", dep:"13:24", arr:"17:52 IST", dur:"2h 58m" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"cancelled" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"operated", dep:"13:54", arr:"18:46 IST", dur:"3h 22m", note:"Partial resume" },
        "2026-03-07":{ status:"operated", dep:"13:25", arr:"17:40 IST", dur:"2h 45m" },
        "2026-03-08":{ status:"operated", dep:"13:15", arr:"17:55 IST", dur:"2h 50m" },
        "2026-03-09":{ status:"operated", dep:"13:15", arr:"17:50 IST", dur:"2h 45m" },
        "2026-03-10":{ status:"operated", dep:"13:15", arr:"17:52 IST", dur:"2h 47m" },
        "2026-03-11":{ status:"operated", dep:"15:30", arr:"19:30 IST", dur:"2h 30m" },
        "2026-03-12":{ status:"operated", dep:"14:54", arr:"19:14 IST", dur:"2h 50m" },
        "2026-03-13":{ status:"operated", dep:"13:20", arr:"17:32 IST", dur:"2h 42m" },
        "2026-03-14":{ status:"operated", dep:"13:34", arr:"17:45 IST", dur:"2h 41m" }, "2026-03-15":{ status:"operated", dep:"13:29", arr:"17:43 IST", dur:"2h 44m" }, "2026-03-16":{ status:"operated", dep:"16:10", arr:"20:47 IST", dur:"3h07m" },
        "2026-03-17":{ status:"operated", dep:"13:45", arr:"17:45 IST", dur:"2h30m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    // EK504 schedule changed to 03:55AM from Mar 11; EK506 & EK508 are new flights verified 2026-03-12
    { flightNo:"EK504", airline:"Emirates",   aircraft:"B777-300ER", icaoCallsign:"UAE504", freq:"Daily",      scheduledDep:"03:55 +04", scheduledArr:"08:25 IST", faUrl:fa("UAE504"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"cancelled" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"operated", dep:"04:29", arr:"08:26 IST", dur:"2h 27m" },"2026-03-07":{ status:"operated", dep:"04:23", arr:"08:19 IST", dur:"2h 26m" },"2026-03-08":{ status:"operated", dep:"04:14", arr:"08:13 IST", dur:"2h 29m" },"2026-03-09":{ status:"operated", dep:"04:19", arr:"08:20 IST", dur:"2h 31m" },
        "2026-03-10":{ status:"operated", dep:"04:14", arr:"08:04 IST", dur:"2h 20m" },
        "2026-03-11":{ status:"operated", dep:"04:18", arr:"08:11 IST", dur:"2h 23m" },
        "2026-03-12":{ status:"operated", dep:"05:15", arr:"09:08 IST", dur:"2h 23m" },
        "2026-03-13":{ status:"operated", dep:"04:09", arr:"08:08 IST", dur:"2h 29m" },
        "2026-03-14":{ status:"operated", dep:"04:35", arr:"08:27 IST", dur:"2h 22m" },
        "2026-03-15":{ status:"operated", dep:"04:09", arr:"08:06 IST", dur:"2h 27m" },
        "2026-03-16":{ status:"operated", dep:"12:01", arr:"16:17 IST", dur:"2h46m" },
        "2026-03-17":{ status:"operated", dep:"08:39", arr:"12:56 IST", dur:"2h47m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"EK506", airline:"Emirates",   aircraft:"A380-800",   icaoCallsign:"UAE506", freq:"Daily",      scheduledDep:"09:25 +04", scheduledArr:"13:55 IST", faUrl:fa("UAE506"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"operated", dep:"09:54", arr:"13:57 IST", dur:"2h 33m" },
        "2026-03-06":{ status:"operated", dep:"09:53", arr:"14:00 IST", dur:"2h 37m" },"2026-03-07":{ status:"operated", dep:"16:12", arr:"20:18 IST", dur:"2h 36m" },"2026-03-08":{ status:"operated", dep:"09:40", arr:"13:45 IST", dur:"2h 35m" },"2026-03-09":{ status:"operated", dep:"09:43", arr:"14:28 IST", dur:"3h 15m" },"2026-03-10":{ status:"operated", dep:"10:07", arr:"14:01 IST", dur:"2h 24m" },
        "2026-03-11":{ status:"operated", dep:"09:44", arr:"13:43 IST", dur:"2h 29m" },
        "2026-03-12":{ status:"operated", dep:"09:54", arr:"13:46 IST", dur:"2h 22m" },
        "2026-03-13":{ status:"operated", dep:"10:09", arr:"14:11 IST", dur:"2h 32m" },
        "2026-03-14":{ status:"operated", dep:"09:40", arr:"13:49 IST", dur:"2h 39m" },
        "2026-03-15":{ status:"operated", dep:"09:57", arr:"13:53 IST", dur:"2h 26m" },
        "2026-03-16":{ status:"cancelled" },
        "2026-03-17":{ status:"operated", dep:"12:17", arr:"16:15 IST", dur:"2h28m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"EK508", airline:"Emirates",   aircraft:"B777-300ER", icaoCallsign:"UAE508", freq:"Daily",      scheduledDep:"15:40 +04", scheduledArr:"20:25 IST", faUrl:fa("UAE508"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"unknown" },"2026-03-07":{ status:"unknown" },"2026-03-08":{ status:"operated", dep:"16:54", arr:"21:10 IST", dur:"2h 46m" },"2026-03-09":{ status:"operated", dep:"15:57", arr:"20:05 IST", dur:"2h 38m" },"2026-03-10":{ status:"operated", dep:"16:06", arr:"20:07 IST", dur:"2h 31m" },
        "2026-03-11":{ status:"operated", dep:"17:02", arr:"21:05 IST", dur:"2h 33m" },
        "2026-03-12":{ status:"operated", dep:"16:32", arr:"20:36 IST", dur:"2h 34m" },
        "2026-03-13":{ status:"operated", dep:"16:19", arr:"20:16 IST", dur:"2h 27m" },
        "2026-03-14":{ status:"operated", dep:"15:55", arr:"20:13 IST", dur:"2h 48m" },
        "2026-03-15":{ status:"operated", dep:"15:56", arr:"20:01 IST", dur:"2h 35m" },
        "2026-03-16":{ status:"cancelled" },
        "2026-03-17":{ status:"operated", dep:"17:25", arr:"21:16 IST", dur:"2h21m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"AI215", airline:"Air India",  aircraft:"B787-8",     icaoCallsign:"AIC215", freq:"Daily",      scheduledDep:"08:00 +04", scheduledArr:"12:40 IST",    faUrl:fa("AIC215"), dataSource:EST,
      days: aiDays("08:00","12:40 IST","2h 50m") },
    { flightNo:"AI217", airline:"Air India",  aircraft:"B787-8",     icaoCallsign:"AIC217", freq:"Daily",      scheduledDep:"17:30 +04", scheduledArr:"22:10 IST",    faUrl:fa("AIC217"), dataSource:EST,
      days: aiDays("17:30","22:10 IST","2h 50m") },
    { flightNo:"6E191", airline:"IndiGo",     aircraft:"A321neo",    icaoCallsign:"IGO191", freq:"Daily",      scheduledDep:"10:45 +04", scheduledArr:"15:15 IST",    faUrl:fa("IGO191"), dataSource:EST,
      days: indigoDays("10:45","15:15 IST","2h 40m") },
    { flightNo:"6E193", airline:"IndiGo",     aircraft:"A321neo",    icaoCallsign:"IGO193", freq:"Daily",      scheduledDep:"23:10 +04", scheduledArr:"03:45 IST (+1)",faUrl:fa("IGO193"), dataSource:EST,
      days: indigoDays("23:10","03:45 IST (+1)","2h 45m") },
    { flightNo:"SG9",   airline:"SpiceJet",   aircraft:"B737-800",   icaoCallsign:"SEJ9",   freq:"4x/week",    scheduledDep:"14:30 +04", scheduledArr:"19:05 IST",    faUrl:fa("SEJ9"),   dataSource:EST,
      days: indigoDays("14:30","19:05 IST","2h 45m") },
    { flightNo:"FZ551", airline:"flydubai",   aircraft:"B737 MAX 8", icaoCallsign:"FDB551", freq:"Daily",      scheduledDep:"02:00 +04", scheduledArr:"06:35 IST",    faUrl:fa("FDB551"), dataSource:EST,
      days: fzDays("02:00","06:35 IST","2h 45m") },
    { flightNo:"IX391", airline:"Air India Express", aircraft:"B737-800", icaoCallsign:"AXB391", freq:"5x/week", scheduledDep:"19:00 +04", scheduledArr:"23:35 IST", faUrl:fa("AXB391"), dataSource:EST,
      days: aiDays("19:00","23:35 IST","2h 45m") },
    // New flights verified via FlightAware findflight OMDB→VABB on 2026-03-12
    { flightNo:"FZ445",  airline:"flydubai",          aircraft:"B737 MAX 8", icaoCallsign:"FDB445",  freq:"Daily",    scheduledDep:"23:35 +04", scheduledArr:"04:15 IST (+1)", faUrl:fa("FDB445"),  dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"operated", dep:"00:05", arr:"04:19 IST", dur:"2h 44m" },
        "2026-03-06":{ status:"operated", dep:"23:51", arr:"04:11 IST (+1)", dur:"2h 50m" },"2026-03-07":{ status:"operated", dep:"01:45", arr:"05:56 IST", dur:"2h 41m" },"2026-03-08":{ status:"operated", dep:"23:49", arr:"04:15 IST (+1)", dur:"2h 56m" },"2026-03-09":{ status:"unknown" },"2026-03-10":{ status:"operated", dep:"23:45", arr:"04:10 IST (+1)", dur:"2h 55m" },
        "2026-03-11":{ status:"unknown" },
        "2026-03-12":{ status:"operated", dep:"23:45", arr:"04:14 IST (+1)", dur:"2h 59m" },
        "2026-03-13":{ status:"operated", dep:"23:50", arr:"03:54 IST (+1)", dur:"2h 34m" },
        "2026-03-14":{ status:"operated", dep:"23:45", arr:"04:04 IST (+1)", dur:"2h 49m" },
        "2026-03-15":{ status:"operated", dep:"23:47", arr:"04:03 IST (+1)", dur:"2h 46m" },
        "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"operated", dep:"23:55", arr:"04:10 IST (+1)", dur:"2h 45m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"IX1118", airline:"Air India Express", aircraft:"B737 MAX 8", icaoCallsign:"AXB1118", freq:"Daily",    scheduledDep:"01:45 +04", scheduledArr:"06:45 IST",       faUrl:fa("AXB1118"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"operated", dep:"08:09", arr:"12:31 GMT", dur:"8h22m" },
        "2026-03-06":{ status:"operated", dep:"02:58", arr:"06:22 IST", dur:"1h 54m", note:"Partial track" },"2026-03-07":{ status:"unknown" },"2026-03-08":{ status:"operated", dep:"06:09", arr:"08:34 IST", dur:"0h 54m", note:"Partial track" },"2026-03-09":{ status:"operated", dep:"06:55", arr:"07:39 IST", dur:"0h 44m", note:"Partial track" },"2026-03-10":{ status:"operated", dep:"01:54", arr:"05:54 IST", dur:"2h 30m" },
        "2026-03-11":{ status:"operated", dep:"01:45", arr:"06:45 IST", dur:"3h 10m" },
        "2026-03-12":{ status:"cancelled" },
        "2026-03-13":{ status:"cancelled" },
        "2026-03-14":{ status:"cancelled" }, "2026-03-15":{ status:"cancelled" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"AI984",  airline:"Air India",         aircraft:"A320neo",    icaoCallsign:"AIC984",  freq:"Daily",    scheduledDep:"23:40 +04", scheduledArr:"04:25 IST (+1)", faUrl:fa("AIC984"),  dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"cancelled" },"2026-03-07":{ status:"cancelled" },"2026-03-08":{ status:"cancelled" },"2026-03-09":{ status:"cancelled" },"2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"unknown" },
        "2026-03-12":{ status:"unknown" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"operated", dep:"19:29", arr:"23:43 IST", dur:"2h44m" }, "2026-03-16":{ status:"cancelled" },
        "2026-03-17":{ status:"cancelled" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"AI4208", airline:"Air India",         aircraft:"A320",       icaoCallsign:"AIC4208", freq:"Daily",    scheduledDep:"23:45 +04", scheduledArr:"04:25 IST (+1)", faUrl:fa("AIC4208"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"unknown" },
        "2026-03-06":{ status:"unknown" },"2026-03-07":{ status:"unknown" },"2026-03-08":{ status:"unknown" },"2026-03-09":{ status:"unknown" },"2026-03-10":{ status:"operated", dep:"23:53", arr:"04:17 IST (+1)", dur:"2h 54m" },
        "2026-03-11":{ status:"operated", dep:"23:45", arr:"04:25 IST (+1)", dur:"2h 40m" },
        "2026-03-12":{ status:"operated", dep:"00:06", arr:"04:28 IST", dur:"2h 52m" },
        "2026-03-13":{ status:"operated", dep:"00:17", arr:"04:24 IST", dur:"2h 37m" },
        "2026-03-14":{ status:"operated", dep:"00:09", arr:"04:06 IST", dur:"2h 27m" }, "2026-03-15":{ status:"operated", dep:"01:21", arr:"04:49 IST", dur:"1h 58m" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"AI4218", airline:"Air India",         aircraft:"A320",       icaoCallsign:"AIC4218", freq:"Daily",    scheduledDep:"19:45 +04", scheduledArr:"00:25 IST (+1)", faUrl:fa("AIC4218"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"unknown" },
        "2026-03-06":{ status:"unknown" },"2026-03-07":{ status:"unknown" },"2026-03-08":{ status:"unknown" },"2026-03-09":{ status:"operated", dep:"20:47", arr:"00:17 IST (+1)", dur:"1h 59m", note:"Partial track from near Gwadar" },"2026-03-10":{ status:"operated", dep:"20:25", arr:"00:40 IST (+1)", dur:"2h 45m" },
        "2026-03-11":{ status:"operated", dep:"19:45", arr:"00:25 IST (+1)", dur:"3h 10m" },
        "2026-03-12":{ status:"operated", dep:"20:30", arr:"00:41 IST (+1)", dur:"2h 41m" },
        "2026-03-13":{ status:"cancelled" },
        "2026-03-14":{ status:"cancelled" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"AI4202", airline:"Air India",         aircraft:"A320neo",    icaoCallsign:"AIC4202", freq:"Daily",    scheduledDep:"19:15 +04", scheduledArr:"23:55 IST",       faUrl:fa("AIC4202"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"unknown" },
        "2026-03-06":{ status:"operated", dep:"20:40", arr:"00:02 IST (+1)", dur:"1h 51m", note:"Partial track" },"2026-03-07":{ status:"operated", dep:"21:55", arr:"04:33 IST (+1)", dur:"1h 07m", note:"Partial track" },"2026-03-08":{ status:"operated", dep:"20:09", arr:"23:46 IST", dur:"2h 07m", note:"Partial track" },"2026-03-09":{ status:"operated", dep:"20:41", arr:"00:53 IST (+1)", dur:"2h 42m" },"2026-03-10":{ status:"operated", dep:"19:52", arr:"00:07 IST (+1)", dur:"2h 45m" },
        "2026-03-11":{ status:"operated", dep:"19:15", arr:"23:55 IST", dur:"2h 50m" },
        "2026-03-12":{ status:"operated", dep:"19:40", arr:"23:50 IST", dur:"2h 40m" },
        "2026-03-13":{ status:"operated", dep:"19:44", arr:"00:10 IST (+1)", dur:"2h 56m" },
        "2026-03-14":{ status:"operated", dep:"19:55", arr:"00:07 IST (+1)", dur:"2h 42m" }, "2026-03-15":{ status:"operated", dep:"19:29", arr:"23:43 IST", dur:"2h44m" }, "2026-03-16":{ status:"cancelled" },
        "2026-03-17":{ status:"cancelled" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"AI2202", airline:"Air India",         aircraft:"A320",       icaoCallsign:"AIC2202", freq:"Daily",    scheduledDep:"19:15 +04", scheduledArr:"23:55 IST",       faUrl:fa("AIC2202"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"cancelled" },"2026-03-07":{ status:"cancelled" },"2026-03-08":{ status:"unknown" },"2026-03-09":{ status:"unknown" },"2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"unknown" },
        "2026-03-12":{ status:"unknown" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"AI2218", airline:"Air India",         aircraft:"A320",       icaoCallsign:"AIC2218", freq:"Daily",    scheduledDep:"18:55 +04", scheduledArr:"23:40 IST",       faUrl:fa("AIC2218"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"cancelled" },"2026-03-07":{ status:"cancelled" },"2026-03-08":{ status:"unknown" },"2026-03-09":{ status:"unknown" },"2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"unknown" },
        "2026-03-12":{ status:"unknown" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"6E1452", airline:"IndiGo",            aircraft:"A321neo",    icaoCallsign:"IGO1452", freq:"Daily",    scheduledDep:"12:15 +04", scheduledArr:"16:50 IST",       faUrl:fa("IGO1452"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"cancelled" },"2026-03-07":{ status:"cancelled" },"2026-03-08":{ status:"cancelled" },"2026-03-09":{ status:"cancelled" },"2026-03-10":{ status:"cancelled" },
        "2026-03-11":{ status:"cancelled" },
        "2026-03-12":{ status:"cancelled" },
        "2026-03-13":{ status:"cancelled" },
        "2026-03-14":{ status:"cancelled" }, "2026-03-15":{ status:"cancelled" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"6E1454", airline:"IndiGo",            aircraft:"A321",       icaoCallsign:"IGO1454", freq:"Daily",    scheduledDep:"18:20 +04", scheduledArr:"23:00 IST",       faUrl:fa("IGO1454"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"operated", dep:"19:34", arr:"23:44 IST", dur:"2h 40m" },"2026-03-07":{ status:"operated", dep:"21:00", arr:"00:42 IST (+1)", dur:"2h 12m" },"2026-03-08":{ status:"operated", dep:"19:30", arr:"23:32 IST", dur:"2h 32m" },"2026-03-09":{ status:"operated", dep:"19:24", arr:"23:42 IST", dur:"2h 48m" },"2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"unknown" },
        "2026-03-12":{ status:"operated", dep:"19:23", arr:"23:20 IST", dur:"2h 27m" },
        "2026-03-13":{ status:"operated", dep:"19:36", arr:"23:52 IST", dur:"2h 46m" },
        "2026-03-14":{ status:"operated", dep:"19:19", arr:"23:34 IST", dur:"2h 45m" }, "2026-03-15":{ status:"operated", dep:"19:16", arr:"23:15 IST", dur:"2h 29m" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"6E1456", airline:"IndiGo",            aircraft:"A321neo",    icaoCallsign:"IGO1456", freq:"Daily",    scheduledDep:"21:25 +04", scheduledArr:"02:20 IST (+1)", faUrl:fa("IGO1456"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"operated", dep:"22:30", arr:"02:40 IST (+1)", dur:"2h 40m" },
        "2026-03-06":{ status:"operated", dep:"21:54", arr:"02:09 IST (+1)", dur:"2h 45m" },"2026-03-07":{ status:"cancelled" },"2026-03-08":{ status:"cancelled" },"2026-03-09":{ status:"cancelled" },"2026-03-10":{ status:"cancelled" },
        "2026-03-11":{ status:"cancelled" },
        "2026-03-12":{ status:"cancelled" },
        "2026-03-13":{ status:"cancelled" },
        "2026-03-14":{ status:"cancelled" }, "2026-03-15":{ status:"cancelled" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"SG14",   airline:"SpiceJet",          aircraft:"B737 MAX 8", icaoCallsign:"SEJ14",   freq:"Daily",    scheduledDep:"01:55 +04", scheduledArr:"06:25 IST",       faUrl:fa("SEJ14"),   dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"unknown" },"2026-03-07":{ status:"cancelled" },"2026-03-08":{ status:"unknown" },"2026-03-09":{ status:"unknown" },"2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"unknown" },
        "2026-03-12":{ status:"unknown" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
  ],

  // ── DXB ↔ COK (Kochi) ─────────────────────────────────────────────────────
  "DXB-COK": [
    // EK530 verified via FlightAware findflight OMDB→VOCI on 2026-03-10; schedule changed to 02:45AM from ~Mar 11
    { flightNo:"EK530", airline:"Emirates",   aircraft:"B777-300ER", icaoCallsign:"UAE530", freq:"Daily",   scheduledDep:"02:45 +04", scheduledArr:"08:05 IST", faUrl:fa("UAE530"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },
        "2026-02-27":{ status:"operated", dep:"10:08", arr:"15:45 IST", dur:"3h 37m" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"cancelled" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"operated", dep:"10:06", arr:"15:43 IST", dur:"3h 37m" },
        "2026-03-07":{ status:"operated", dep:"10:09", arr:"15:46 IST", dur:"3h 37m" },
        "2026-03-08":{ status:"operated", dep:"10:05", arr:"15:40 IST", dur:"3h 35m" },
        "2026-03-09":{ status:"operated", dep:"10:04", arr:"15:42 IST", dur:"3h 38m" },
        "2026-03-10":{ status:"operated", dep:"10:06", arr:"15:41 IST", dur:"3h 35m", note:"Last day of old 10:05 schedule" },
        "2026-03-11":{ status:"operated", dep:"03:03", arr:"07:57 IST", dur:"3h 24m" },
        "2026-03-12":{ status:"operated", dep:"04:04", arr:"08:45 IST", dur:"3h 11m" },
        "2026-03-13":{ status:"operated", dep:"03:04", arr:"07:44 IST", dur:"3h 10m" },
        "2026-03-14":{ status:"operated", dep:"03:15", arr:"07:53 IST", dur:"3h 08m" },
        "2026-03-15":{ status:"operated", dep:"03:14", arr:"07:59 IST", dur:"3h 15m" },
        "2026-03-16":{ status:"operated", dep:"03:07", arr:"07:39 IST", dur:"3h 02m" },
        "2026-03-17":{ status:"operated", dep:"03:26", arr:"08:09 IST", dur:"3h13m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    // EK532 — new Emirates DXB-COK flight verified via FlightAware on 2026-03-12
    { flightNo:"EK532", airline:"Emirates",   aircraft:"B777-300ER", icaoCallsign:"UAE532", freq:"Daily",   scheduledDep:"21:40 +04", scheduledArr:"03:00 IST (+1)", faUrl:fa("UAE532"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"operated", dep:"22:59", arr:"03:54 IST (+1)", dur:"3h 25m" },
        "2026-03-06":{ status:"operated", dep:"22:14", arr:"03:04 IST (+1)", dur:"3h 20m" },"2026-03-07":{ status:"operated", dep:"22:49", arr:"03:34 IST (+1)", dur:"3h 15m" },"2026-03-08":{ status:"operated", dep:"22:31", arr:"03:09 IST (+1)", dur:"3h 08m" },"2026-03-09":{ status:"operated", dep:"21:56", arr:"02:43 IST (+1)", dur:"3h 17m" },"2026-03-10":{ status:"operated", dep:"22:08", arr:"02:55 IST (+1)", dur:"3h 17m" },
        "2026-03-11":{ status:"operated", dep:"21:52", arr:"02:36 IST (+1)", dur:"3h 14m" },
        "2026-03-12":{ status:"operated", dep:"22:04", arr:"02:46 IST (+1)", dur:"3h 12m" },
        "2026-03-13":{ status:"operated", dep:"22:00", arr:"02:36 IST (+1)", dur:"3h 06m" },
        "2026-03-14":{ status:"operated", dep:"21:57", arr:"02:40 IST (+1)", dur:"3h 13m" },
        "2026-03-15":{ status:"operated", dep:"21:59", arr:"02:32 IST (+1)", dur:"3h 03m" },
        "2026-03-16":{ status:"cancelled" },
        "2026-03-17":{ status:"operated", dep:"22:06", arr:"02:35 IST (+1)", dur:"2h59m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    // SG17 verified via FlightAware on 2026-03-10
    { flightNo:"SG17",  airline:"SpiceJet",   aircraft:"B737-800",   icaoCallsign:"SEJ17",  freq:"4x/week", scheduledDep:"12:35 +04", scheduledArr:"17:50 IST", faUrl:fa("SEJ17"),  dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },
        "2026-02-27":{ status:"operated", dep:"17:00", arr:"22:14 IST", dur:"3h 44m" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"cancelled" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"cancelled" },"2026-03-07":{ status:"cancelled" },"2026-03-08":{ status:"cancelled" },"2026-03-09":{ status:"cancelled" },"2026-03-10":{ status:"cancelled" },
        "2026-03-11":{ status:"cancelled" },
        "2026-03-12":{ status:"cancelled" },
        "2026-03-13":{ status:"cancelled" },
        "2026-03-14":{ status:"cancelled" }, "2026-03-15":{ status:"cancelled" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"AI927", airline:"Air India",  aircraft:"B787-8",     icaoCallsign:"AIC927", freq:"Daily",   scheduledDep:"07:30 +04", scheduledArr:"13:00 IST", faUrl:fa("AIC927"), dataSource:EST,
      days: aiDays("07:30","13:00 IST","3h 40m") },
    { flightNo:"IX491", airline:"Air India Express", aircraft:"B737-800", icaoCallsign:"AXB491", freq:"Daily", scheduledDep:"19:50 +04", scheduledArr:"01:15 IST (+1)", faUrl:fa("AXB491"), dataSource:EST,
      days: aiDays("19:50","01:15 IST (+1)","3h 35m") },
    { flightNo:"6E195", airline:"IndiGo",     aircraft:"A320neo",    icaoCallsign:"IGO195", freq:"Daily",   scheduledDep:"22:40 +04", scheduledArr:"04:05 IST (+1)", faUrl:fa("IGO195"), dataSource:EST,
      days: indigoDays("22:40","04:05 IST (+1)","3h 35m") },
    { flightNo:"FZ453", airline:"flydubai",   aircraft:"B737 MAX 8", icaoCallsign:"FDB453", freq:"4x/week", scheduledDep:"19:55 +04", scheduledArr:"01:25 IST (+1)", faUrl:fa("FDB453"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"cancelled" },"2026-03-07":{ status:"cancelled" },"2026-03-08":{ status:"cancelled" },"2026-03-09":{ status:"cancelled" },"2026-03-10":{ status:"cancelled" },
        "2026-03-11":{ status:"unknown" },
        "2026-03-12":{ status:"unknown" },
        "2026-03-13":{ status:"cancelled" },
        "2026-03-14":{ status:"cancelled" }, "2026-03-15":{ status:"cancelled" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"operated", dep:"19:45", arr:"00:32 IST (+1)", dur:"3h 17m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    // New flights verified via FlightAware on 2026-03-12
    { flightNo:"AI2248", airline:"Air India",  aircraft:"A320",       icaoCallsign:"AIC2248", freq:"Daily",  scheduledDep:"13:45 +04", scheduledArr:"19:20 IST", faUrl:fa("AIC2248"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"cancelled" },"2026-03-07":{ status:"cancelled" },"2026-03-08":{ status:"cancelled" },"2026-03-09":{ status:"cancelled" },"2026-03-10":{ status:"cancelled" },
        "2026-03-11":{ status:"cancelled" },
        "2026-03-12":{ status:"cancelled" },
        "2026-03-13":{ status:"cancelled" },
        "2026-03-14":{ status:"cancelled" }, "2026-03-15":{ status:"cancelled" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"6E1476", airline:"IndiGo",    aircraft:"A320neo",    icaoCallsign:"IGO1476", freq:"Daily",  scheduledDep:"11:45 +04", scheduledArr:"17:15 IST", faUrl:fa("IGO1476"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"cancelled" },"2026-03-07":{ status:"cancelled" },"2026-03-08":{ status:"cancelled" },"2026-03-09":{ status:"cancelled" },"2026-03-10":{ status:"cancelled" },
        "2026-03-11":{ status:"cancelled" },
        "2026-03-12":{ status:"cancelled" },
        "2026-03-13":{ status:"cancelled" },
        "2026-03-14":{ status:"cancelled" }, "2026-03-15":{ status:"cancelled" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"IX436", airline:"Air India Express", aircraft:"B737-800", icaoCallsign:"AXB436", freq:"Daily", scheduledDep:"09:55 +04", scheduledArr:"15:30 IST", faUrl:fa("AXB436"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"unknown" },
        "2026-03-06":{ status:"unknown" },"2026-03-07":{ status:"unknown" },"2026-03-08":{ status:"unknown" },"2026-03-09":{ status:"unknown" },"2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"unknown" },
        "2026-03-12":{ status:"unknown" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
  ],

  // ── DXB ↔ MAA (Chennai) ───────────────────────────────────────────────────
  "DXB-MAA": [
    // All 5 flights below verified against FlightAware on 2026-03-10
    { flightNo:"EK544", airline:"Emirates",   aircraft:"B777-300ER", icaoCallsign:"UAE544", freq:"Daily",      scheduledDep:"02:50 +04", scheduledArr:"08:05 IST", faUrl:fa("UAE544"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"operated", dep:"03:09", arr:"08:06 IST", dur:"3h 27m" },
        "2026-02-27":{ status:"operated", dep:"03:42", arr:"08:41 IST", dur:"3h 29m" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },
        "2026-03-04":{ status:"operated", dep:"03:02", arr:"07:56 IST", dur:"3h 24m" },
        "2026-03-05":{ status:"operated", dep:"03:22", arr:"08:23 IST", dur:"3h 31m" },
        "2026-03-06":{ status:"operated", dep:"03:24", arr:"08:23 IST", dur:"3h 29m" },
        "2026-03-07":{ status:"operated", dep:"03:19", arr:"08:10 IST", dur:"3h 21m" },
        "2026-03-08":{ status:"operated", dep:"03:14", arr:"08:10 IST", dur:"3h 26m" },
        "2026-03-09":{ status:"operated", dep:"03:19", arr:"08:11 IST", dur:"3h 22m" },
        "2026-03-10":{ status:"operated", dep:"03:00", arr:"08:03 IST", dur:"3h 33m" },
        "2026-03-11":{ status:"operated", dep:"02:53", arr:"08:25 IST", dur:"4h 02m" },
        "2026-03-12":{ status:"operated", dep:"02:51", arr:"08:07 IST", dur:"3h 26m" },
        "2026-03-13":{ status:"operated", dep:"03:28", arr:"08:17 IST", dur:"3h 19m" },
        "2026-03-14":{ status:"operated", dep:"03:20", arr:"08:05 IST", dur:"3h 15m" },
        "2026-03-15":{ status:"operated", dep:"03:11", arr:"07:50 IST", dur:"3h 09m" },
        "2026-03-16":{ status:"operated", dep:"03:13", arr:"07:54 IST", dur:"3h 11m" },
        "2026-03-17":{ status:"operated", dep:"03:17", arr:"07:55 IST", dur:"3h08m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"EK546", airline:"Emirates",   aircraft:"B777-300ER", icaoCallsign:"UAE546", freq:"Daily",      scheduledDep:"14:45 +04", scheduledArr:"20:10 IST", faUrl:fa("UAE546"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"operated", dep:"14:45", arr:"20:10 IST", dur:"3h 55m" },
        "2026-02-27":{ status:"operated", dep:"14:49", arr:"20:17 IST", dur:"3h 58m" },"2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },
        "2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"cancelled" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"cancelled" },
        "2026-03-07":{ status:"operated", dep:"21:35", arr:"00:50 IST (+1)", dur:"2h 45m", note:"Late dep; first post-crisis flight with special clearance" },
        "2026-03-08":{ status:"operated", dep:"15:22", arr:"19:52 IST", dur:"4h 00m" },
        "2026-03-09":{ status:"operated", dep:"14:52", arr:"18:54 IST", dur:"3h 52m" },
        "2026-03-10":{ status:"operated", dep:"14:44", arr:"18:51 IST", dur:"3h 47m" },
        "2026-03-11":{ status:"operated", dep:"14:47", arr:"18:54 IST", dur:"3h 47m" },
        "2026-03-12":{ status:"operated", dep:"16:10", arr:"21:02 IST", dur:"3h 22m" },
        "2026-03-13":{ status:"operated", dep:"15:02", arr:"19:46 IST", dur:"3h 14m" },
        "2026-03-14":{ status:"operated", dep:"15:54", arr:"20:36 IST", dur:"3h 12m" },
        "2026-03-15":{ status:"operated", dep:"15:04", arr:"19:43 IST", dur:"3h 09m" },
        "2026-03-16":{ status:"operated", dep:"01:01", arr:"05:40 IST", dur:"3h09m" },
        "2026-03-17":{ status:"operated", dep:"15:13", arr:"19:55 IST", dur:"3h12m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"EK542", airline:"Emirates",   aircraft:"B777-300ER", icaoCallsign:"UAE542", freq:"Daily",      scheduledDep:"21:00 +04", scheduledArr:"02:15 IST (+1)", faUrl:fa("UAE542"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"operated", dep:"21:24", arr:"02:15 IST (+1)", dur:"3h 21m" },
        "2026-02-27":{ status:"operated", dep:"21:21", arr:"02:11 IST (+1)", dur:"3h 20m" },"2026-03-01":{ status:"cancelled" },
        "2026-03-02":{ status:"operated", dep:"21:43", arr:"02:18 IST (+1)", dur:"3h 05m", note:"Operated from near Abu Dhabi — special routing" },
        "2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"cancelled" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"operated", dep:"21:28", arr:"02:24 IST (+1)", dur:"3h 26m" },
        "2026-03-07":{ status:"operated", dep:"22:12", arr:"02:29 IST (+1)", dur:"2h 47m" },
        "2026-03-08":{ status:"operated", dep:"21:43", arr:"02:30 IST (+1)", dur:"3h 17m" },
        "2026-03-09":{ status:"operated", dep:"21:17", arr:"02:05 IST (+1)", dur:"3h 18m" },
        "2026-03-10":{ status:"operated", dep:"21:32", arr:"02:48 IST (+1)", dur:"3h 46m", note:"33-min delay" },
        "2026-03-11":{ status:"operated", dep:"21:14", arr:"02:07 IST (+1)", dur:"3h 23m" },
        "2026-03-12":{ status:"operated", dep:"21:19", arr:"02:05 IST (+1)", dur:"3h 16m" },
        "2026-03-13":{ status:"operated", dep:"21:43", arr:"02:28 IST (+1)", dur:"3h 15m" },
        "2026-03-14":{ status:"operated", dep:"21:21", arr:"02:01 IST (+1)", dur:"3h 10m" },
        "2026-03-15":{ status:"operated", dep:"21:18", arr:"02:01 IST (+1)", dur:"3h 13m" },
        "2026-03-16":{ status:"cancelled" },
        "2026-03-17":{ status:"operated", dep:"21:28", arr:"02:04 IST (+1)", dur:"3h06m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"6E1472", airline:"IndiGo",    aircraft:"A320neo",    icaoCallsign:"IGO1472", freq:"Daily",     scheduledDep:"21:00 +04", scheduledArr:"02:10 IST (+1)", faUrl:fa("IGO1472"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"operated", dep:"21:03", arr:"02:11 IST (+1)", dur:"3h 37m" },
        "2026-02-27":{ status:"operated", dep:"20:59", arr:"02:04 IST (+1)", dur:"3h 35m" },"2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },
        "2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"cancelled" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"cancelled" },"2026-03-07":{ status:"cancelled" },"2026-03-08":{ status:"cancelled" },
        "2026-03-09":{ status:"cancelled" },"2026-03-10":{ status:"cancelled" },
        "2026-03-11":{ status:"cancelled", note:"Still cancelled per FlightAware Mar 12 check" },
        "2026-03-12":{ status:"cancelled" },
        "2026-03-13":{ status:"cancelled" },
        "2026-03-14":{ status:"cancelled" }, "2026-03-15":{ status:"cancelled" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"AI2212", airline:"Air India", aircraft:"A320neo",    icaoCallsign:"AIC2212", freq:"Daily",     scheduledDep:"23:10 +04", scheduledArr:"04:35 IST (+1)", faUrl:fa("AIC2212"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"operated", dep:"23:16", arr:"04:25 IST (+1)", dur:"3h 38m" },
        "2026-02-27":{ status:"operated", dep:"23:33", arr:"04:36 IST (+1)", dur:"3h 32m" },"2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },
        "2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"cancelled" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"cancelled" },"2026-03-07":{ status:"cancelled" },
        "2026-03-08":{ status:"unknown" },"2026-03-09":{ status:"unknown" },
        "2026-03-10":{ status:"operated", dep:"23:14", arr:"04:38 IST (+1)", dur:"3h 34m" },
        "2026-03-11":{ status:"operated", dep:"23:10", arr:"04:35 IST (+1)", dur:"3h 35m" },
        "2026-03-12":{ status:"operated", dep:"23:12", arr:"04:37 IST (+1)", dur:"3h 35m" },
        "2026-03-13":{ status:"cancelled" },
        "2026-03-14":{ status:"cancelled" }, "2026-03-15":{ status:"cancelled" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"FZ557", airline:"flydubai",   aircraft:"B737 MAX 8", icaoCallsign:"FDB557", freq:"4x/week",    scheduledDep:"17:15 +04", scheduledArr:"22:40 IST", faUrl:fa("FDB557"), dataSource:EST,
      days: fzDays("17:15","22:40 IST","3h 35m") },
  ],

  // ── DXB ↔ DEL (Delhi) ─────────────────────────────────────────────────────
  "DXB-DEL": [
    // EK510 & EK512 verified via FlightAware on 2026-03-10; schedules changed from ~Mar 10 onward
    { flightNo:"EK510", airline:"Emirates",   aircraft:"B777-300ER", icaoCallsign:"UAE510", freq:"Daily",      scheduledDep:"04:20 +04", scheduledArr:"08:55 IST", faUrl:fa("UAE510"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },
        "2026-02-27":{ status:"operated", dep:"10:33", arr:"15:58 IST", dur:"3h 25m" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"cancelled" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"operated", dep:"10:30", arr:"15:56 IST", dur:"3h 26m" },
        "2026-03-07":{ status:"operated", dep:"10:32", arr:"15:59 IST", dur:"3h 27m" },
        "2026-03-08":{ status:"operated", dep:"10:31", arr:"15:57 IST", dur:"3h 26m" },
        "2026-03-09":{ status:"operated", dep:"10:29", arr:"15:53 IST", dur:"3h 24m", note:"Last day of old 10:30 schedule" },
        "2026-03-10":{ status:"operated", dep:"04:15", arr:"09:03 IST", dur:"3h 14m", note:"New 04:20 schedule effective" },
        "2026-03-11":{ status:"operated", dep:"04:20", arr:"08:55 IST", dur:"3h 05m" },
        "2026-03-12":{ status:"operated", dep:"04:20", arr:"08:55 IST", dur:"3h 05m", note:"Arrived/Delayed" },
        "2026-03-13":{ status:"operated", dep:"04:38", arr:"08:56 IST", dur:"2h 48m" },
        "2026-03-14":{ status:"operated", dep:"04:47", arr:"08:54 IST", dur:"2h 37m" },
        "2026-03-15":{ status:"operated", dep:"04:47", arr:"09:12 IST", dur:"2h 55m" },
        "2026-03-16":{ status:"operated", dep:"13:00", arr:"17:28 IST", dur:"2h58m" },
        "2026-03-17":{ status:"operated", dep:"07:56", arr:"12:11 IST", dur:"2h45m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"EK512", airline:"Emirates",   aircraft:"B777-300ER", icaoCallsign:"UAE512", freq:"Daily",      scheduledDep:"21:30 +04", scheduledArr:"02:10 IST (+1)", faUrl:fa("UAE512"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },
        "2026-02-27":{ status:"operated", dep:"22:16", arr:"03:38 IST (+1)", dur:"3h 22m" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"cancelled" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"operated", dep:"22:14", arr:"03:35 IST (+1)", dur:"3h 21m" },
        "2026-03-07":{ status:"operated", dep:"22:17", arr:"03:38 IST (+1)", dur:"3h 21m" },
        "2026-03-08":{ status:"operated", dep:"22:16", arr:"03:37 IST (+1)", dur:"3h 21m" },
        "2026-03-09":{ status:"operated", dep:"22:14", arr:"03:34 IST (+1)", dur:"3h 20m" },
        "2026-03-10":{ status:"operated", dep:"22:16", arr:"03:37 IST (+1)", dur:"3h 21m", note:"Last day of old 22:15 schedule" },
        "2026-03-11":{ status:"operated", dep:"21:30", arr:"02:10 IST (+1)", dur:"3h 10m", note:"New 21:30 schedule effective" },
        "2026-03-12":{ status:"operated", dep:"21:45", arr:"01:58 IST (+1)", dur:"2h 43m" },
        "2026-03-13":{ status:"operated", dep:"21:52", arr:"02:11 IST (+1)", dur:"2h 49m" },
        "2026-03-14":{ status:"operated", dep:"21:53", arr:"02:00 IST (+1)", dur:"2h 37m" },
        "2026-03-15":{ status:"operated", dep:"22:08", arr:"02:40 IST (+1)", dur:"3h 02m" },
        "2026-03-16":{ status:"cancelled" },
        "2026-03-17":{ status:"operated", dep:"22:00", arr:"02:24 IST (+1)", dur:"2h54m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    // EK514 & EK516 verified via FlightAware on 2026-03-12
    { flightNo:"EK514", airline:"Emirates",   aircraft:"B777-300ER", icaoCallsign:"UAE514", freq:"Daily",      scheduledDep:"15:10 +04", scheduledArr:"19:55 IST", faUrl:fa("UAE514"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"operated", dep:"16:01", arr:"20:49 IST", dur:"3h 18m" },"2026-03-07":{ status:"operated", dep:"22:18", arr:"03:01 IST (+1)", dur:"3h13m" },"2026-03-08":{ status:"operated", dep:"16:12", arr:"20:26 IST", dur:"2h 44m" },"2026-03-09":{ status:"operated", dep:"15:37", arr:"19:55 IST", dur:"2h 48m" },"2026-03-10":{ status:"operated", dep:"15:39", arr:"19:53 IST", dur:"2h 44m" },
        "2026-03-11":{ status:"operated", dep:"16:39", arr:"20:50 IST", dur:"2h 41m" },
        "2026-03-12":{ status:"operated", dep:"16:31", arr:"20:43 IST", dur:"2h 42m" },
        "2026-03-13":{ status:"operated", dep:"15:38", arr:"19:57 IST", dur:"2h 49m" },
        "2026-03-14":{ status:"operated", dep:"15:44", arr:"19:56 IST", dur:"2h 42m" },
        "2026-03-15":{ status:"operated", dep:"15:30", arr:"19:47 IST", dur:"2h 47m" },
        "2026-03-16":{ status:"operated", dep:"21:35", arr:"01:30 IST (+1)", dur:"2h24m" },
        "2026-03-17":{ status:"operated", dep:"18:37", arr:"23:03 IST", dur:"2h56m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"EK516", airline:"Emirates",   aircraft:"B777-300ER", icaoCallsign:"UAE516", freq:"Daily",      scheduledDep:"09:55 +04", scheduledArr:"14:40 IST", faUrl:fa("UAE516"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"operated", dep:"10:23", arr:"15:36 IST", dur:"3h 43m" },
        "2026-03-06":{ status:"operated", dep:"10:25", arr:"15:33 IST", dur:"3h 38m" },"2026-03-07":{ status:"operated", dep:"17:47", arr:"22:56 IST", dur:"3h 39m" },"2026-03-08":{ status:"operated", dep:"10:26", arr:"14:53 IST", dur:"2h 57m" },"2026-03-09":{ status:"operated", dep:"11:27", arr:"15:53 IST", dur:"2h 56m" },"2026-03-10":{ status:"operated", dep:"11:18", arr:"15:38 IST", dur:"2h 50m" },
        "2026-03-11":{ status:"operated", dep:"12:07", arr:"16:07 IST", dur:"2h 30m" },
        "2026-03-12":{ status:"operated", dep:"12:51", arr:"17:11 IST", dur:"2h 50m" },
        "2026-03-13":{ status:"operated", dep:"10:18", arr:"14:31 IST", dur:"2h 43m" },
        "2026-03-14":{ status:"operated", dep:"10:49", arr:"15:01 IST", dur:"2h 42m" }, "2026-03-15":{ status:"operated", dep:"10:17", arr:"14:37 IST", dur:"2h 50m" }, "2026-03-16":{ status:"cancelled" },
        "2026-03-17":{ status:"operated", dep:"10:03", arr:"14:26 IST", dur:"2h53m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"AI213", airline:"Air India",  aircraft:"B787-8",     icaoCallsign:"AIC213", freq:"Daily",      scheduledDep:"06:15 +04", scheduledArr:"11:30 IST", faUrl:fa("AIC213"), dataSource:EST,
      days: aiDays("06:15","11:30 IST","3h 25m") },
    { flightNo:"6E83",  airline:"IndiGo",     aircraft:"A321neo",    icaoCallsign:"IGO83",  freq:"Daily",      scheduledDep:"10:00 +04", scheduledArr:"15:10 IST", faUrl:fa("IGO83"),  dataSource:EST,
      days: indigoDays("10:00","15:10 IST","3h 20m") },
    { flightNo:"6E85",  airline:"IndiGo",     aircraft:"A321neo",    icaoCallsign:"IGO85",  freq:"Daily",      scheduledDep:"21:30 +04", scheduledArr:"02:45 IST (+1)", faUrl:fa("IGO85"), dataSource:EST,
      days: indigoDays("21:30","02:45 IST (+1)","3h 25m") },
    { flightNo:"FZ435", airline:"flydubai",   aircraft:"B737 MAX 8", icaoCallsign:"FDB435", freq:"Daily",      scheduledDep:"03:30 +04", scheduledArr:"08:40 IST", faUrl:fa("FDB435"), dataSource:EST,
      days: fzDays("03:30","08:40 IST","3h 20m") },
    { flightNo:"SG15",  airline:"SpiceJet",   aircraft:"B737-800",   icaoCallsign:"SEJ15",  freq:"5x/week",    scheduledDep:"16:00 +04", scheduledArr:"21:15 IST", faUrl:fa("SEJ15"),  dataSource:EST,
      days: indigoDays("16:00","21:15 IST","3h 25m") },
    // New flights verified via FlightAware findflight OMDB→VIDP on 2026-03-12
    { flightNo:"FZ441",  airline:"flydubai",  aircraft:"B737-800",   icaoCallsign:"FDB441",  freq:"Daily",   scheduledDep:"05:05 +04", scheduledArr:"09:55 IST",       faUrl:fa("FDB441"),  dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"unknown" },
        "2026-03-06":{ status:"unknown" },"2026-03-07":{ status:"unknown" },"2026-03-08":{ status:"unknown" },"2026-03-09":{ status:"unknown" },"2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"operated", dep:"05:05", arr:"09:55 IST", dur:"3h 00m" },
        "2026-03-12":{ status:"operated", dep:"05:05", arr:"09:55 IST", dur:"3h 00m", note:"Arrived/Delayed" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"operated", dep:"16:30", arr:"21:47 IST", dur:"3h 47m" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"AI930",  airline:"Air India", aircraft:"A320neo",    icaoCallsign:"AIC930",  freq:"Daily",   scheduledDep:"09:55 +04", scheduledArr:"14:55 IST",       faUrl:fa("AIC930"),  dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"cancelled" },"2026-03-07":{ status:"cancelled" },"2026-03-08":{ status:"cancelled" },"2026-03-09":{ status:"unknown" },"2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"cancelled" },
        "2026-03-12":{ status:"cancelled" },
        "2026-03-13":{ status:"cancelled" },
        "2026-03-14":{ status:"cancelled" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"AI4206", airline:"Air India", aircraft:"A320neo",    icaoCallsign:"AIC4206", freq:"Daily",   scheduledDep:"13:10 +04", scheduledArr:"18:10 IST",       faUrl:fa("AIC4206"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"unknown" },
        "2026-03-06":{ status:"operated", dep:"14:26", arr:"18:21 IST", dur:"2h 24m", note:"Partial track from near Chah Bahar" },"2026-03-07":{ status:"unknown" },"2026-03-08":{ status:"operated", dep:"17:16", arr:"20:46 IST", dur:"1h 59m", note:"Partial track from near Pasni" },"2026-03-09":{ status:"operated", dep:"14:49", arr:"19:33 IST", dur:"3h 14m" },"2026-03-10":{ status:"operated", dep:"14:31", arr:"19:08 IST", dur:"3h 07m" },
        "2026-03-11":{ status:"operated", dep:"13:20", arr:"19:55 IST", dur:"5h 05m", note:"Extended routing" },
        "2026-03-12":{ status:"operated", dep:"16:19", arr:"20:55 IST", dur:"3h 06m" },
        "2026-03-13":{ status:"operated", dep:"14:03", arr:"18:41 IST", dur:"3h 08m" },
        "2026-03-14":{ status:"operated", dep:"14:38", arr:"19:14 IST", dur:"3h 06m" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"AI918",  airline:"Air India", aircraft:"A320neo",    icaoCallsign:"AIC918",  freq:"Daily",   scheduledDep:"13:10 +04", scheduledArr:"18:10 IST",       faUrl:fa("AIC918"),  dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"cancelled" },"2026-03-07":{ status:"cancelled" },"2026-03-08":{ status:"cancelled" },"2026-03-09":{ status:"unknown" },"2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"cancelled" },
        "2026-03-12":{ status:"cancelled" },
        "2026-03-13":{ status:"cancelled" },
        "2026-03-14":{ status:"cancelled" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"6E1462", airline:"IndiGo",    aircraft:"A321",       icaoCallsign:"IGO1462", freq:"Daily",   scheduledDep:"11:20 +04", scheduledArr:"16:20 IST",       faUrl:fa("IGO1462"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"cancelled" },"2026-03-07":{ status:"cancelled" },"2026-03-08":{ status:"operated", dep:"12:12", arr:"17:32 IST", dur:"3h 50m" },"2026-03-09":{ status:"operated", dep:"12:23", arr:"17:09 IST", dur:"3h 16m" },"2026-03-10":{ status:"operated", dep:"12:00", arr:"16:31 IST", dur:"3h 01m" },
        "2026-03-11":{ status:"operated", dep:"15:55", arr:"20:36 IST", dur:"3h 11m" },
        "2026-03-12":{ status:"operated", dep:"13:28", arr:"18:09 IST", dur:"3h 11m" },
        "2026-03-13":{ status:"operated", dep:"11:35", arr:"16:12 IST", dur:"3h 07m" },
        "2026-03-14":{ status:"operated", dep:"11:43", arr:"16:17 IST", dur:"3h 04m" }, "2026-03-15":{ status:"cancelled" }, "2026-03-16":{ status:"cancelled" },
        "2026-03-17":{ status:"cancelled" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"SG5506", airline:"SpiceJet",  aircraft:"B737-800",   icaoCallsign:"SEJ5506", freq:"Daily",   scheduledDep:"11:10 +04", scheduledArr:"16:40 IST",       faUrl:fa("SEJ5506"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"unknown" },
        "2026-03-06":{ status:"unknown" },"2026-03-07":{ status:"unknown" },"2026-03-08":{ status:"operated", dep:"12:16", arr:"17:02 IST", dur:"3h 15m", note:"Partial track" },"2026-03-09":{ status:"operated", dep:"12:08", arr:"16:58 IST", dur:"3h 20m" },"2026-03-10":{ status:"operated", dep:"11:48", arr:"16:26 IST", dur:"3h 07m" },
        "2026-03-11":{ status:"operated", dep:"14:46", arr:"19:20 IST", dur:"3h 04m" },
        "2026-03-12":{ status:"operated", dep:"15:46", arr:"20:17 IST", dur:"3h 00m" },
        "2026-03-13":{ status:"operated", dep:"11:44", arr:"16:19 IST", dur:"3h 05m" },
        "2026-03-14":{ status:"operated", dep:"13:01", arr:"17:45 IST", dur:"3h 14m" }, "2026-03-15":{ status:"cancelled" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"SG6",    airline:"SpiceJet",  aircraft:"B737-800",   icaoCallsign:"SEJ6",    freq:"Daily",   scheduledDep:"11:10 +04", scheduledArr:"16:40 IST",       faUrl:fa("SEJ6"),    dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"cancelled" },"2026-03-07":{ status:"cancelled" },"2026-03-08":{ status:"cancelled" },"2026-03-09":{ status:"cancelled" },"2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"unknown" },
        "2026-03-12":{ status:"unknown" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"AI916",  airline:"Air India", aircraft:"A320",       icaoCallsign:"AIC916",  freq:"Daily",   scheduledDep:"20:40 +04", scheduledArr:"01:40 IST (+1)", faUrl:fa("AIC916"),  dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"unknown" },
        "2026-03-06":{ status:"unknown" },"2026-03-07":{ status:"cancelled" },"2026-03-08":{ status:"unknown" },"2026-03-09":{ status:"unknown" },"2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"unknown" },
        "2026-03-12":{ status:"unknown" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"operated", dep:"20:50", arr:"00:21 IST (+1)", dur:"2h 01m" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"6E1464", airline:"IndiGo",    aircraft:"A321",       icaoCallsign:"IGO1464", freq:"Daily",   scheduledDep:"19:10 +04", scheduledArr:"23:55 IST",       faUrl:fa("IGO1464"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"operated", dep:"19:40", arr:"01:02 IST (+1)", dur:"3h 52m" },"2026-03-07":{ status:"operated", dep:"19:45", arr:"00:59 IST (+1)", dur:"3h 44m" },"2026-03-08":{ status:"operated", dep:"19:21", arr:"00:19 IST (+1)", dur:"3h 28m" },"2026-03-09":{ status:"operated", dep:"19:16", arr:"23:48 IST", dur:"3h 02m" },"2026-03-10":{ status:"operated", dep:"19:21", arr:"00:00 IST (+1)", dur:"3h 09m" },
        "2026-03-11":{ status:"operated", dep:"19:24", arr:"00:13 IST (+1)", dur:"3h 19m" },
        "2026-03-12":{ status:"operated", dep:"19:35", arr:"00:03 IST (+1)", dur:"2h 58m" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"cancelled" }, "2026-03-16":{ status:"cancelled" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"AI4210", airline:"Air India", aircraft:"A320neo",    icaoCallsign:"AIC4210", freq:"Daily",   scheduledDep:"22:45 +04", scheduledArr:"04:00 IST (+1)", faUrl:fa("AIC4210"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"unknown" },
        "2026-03-06":{ status:"unknown" },"2026-03-07":{ status:"unknown" },"2026-03-08":{ status:"unknown" },"2026-03-09":{ status:"operated", dep:"00:21", arr:"03:43 IST", dur:"1h 44m", note:"Partial track from near Karachi" },"2026-03-10":{ status:"operated", dep:"00:21", arr:"05:00 IST", dur:"3h 09m" },
        "2026-03-11":{ status:"operated", dep:"01:24", arr:"05:58 IST", dur:"3h 04m" },
        "2026-03-12":{ status:"operated", dep:"00:40", arr:"05:06 IST", dur:"2h 56m" },
        "2026-03-13":{ status:"operated", dep:"23:39", arr:"04:11 IST (+1)", dur:"3h 02m" },
        "2026-03-14":{ status:"operated", dep:"23:22", arr:"03:49 IST (+1)", dur:"2h 57m" }, "2026-03-15":{ status:"cancelled" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"SG12",   airline:"SpiceJet",  aircraft:"B737-800",   icaoCallsign:"SEJ12",   freq:"Daily",   scheduledDep:"23:05 +04", scheduledArr:"03:55 IST (+1)", faUrl:fa("SEJ12"),   dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"cancelled" },"2026-03-07":{ status:"cancelled" },"2026-03-08":{ status:"cancelled" },"2026-03-09":{ status:"cancelled" },"2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"unknown" },
        "2026-03-12":{ status:"unknown" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"AI2210", airline:"Air India", aircraft:"B787-9",     icaoCallsign:"AIC2210", freq:"Daily",   scheduledDep:"00:05 +04", scheduledArr:"05:00 IST",       faUrl:fa("AIC2210"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"unknown" },
        "2026-03-06":{ status:"unknown" },"2026-03-07":{ status:"unknown" },"2026-03-08":{ status:"unknown" },"2026-03-09":{ status:"unknown" },"2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"unknown" },
        "2026-03-12":{ status:"unknown" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
  ],

  // ── DXB ↔ HYD (Hyderabad) ────────────────────────────────────────────────
  "DXB-HYD": [
    // EK524 & EK526 verified via FlightAware on 2026-03-10; schedules changed from Mar 11 onward
    { flightNo:"EK524", airline:"Emirates",   aircraft:"B777-300ER", icaoCallsign:"UAE524", freq:"Daily",      scheduledDep:"21:30 +04", scheduledArr:"02:25 IST (+1)", faUrl:fa("UAE524"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },
        "2026-02-27":{ status:"operated", dep:"02:36", arr:"07:37 IST", dur:"3h 01m" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"cancelled" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"operated", dep:"02:34", arr:"07:35 IST", dur:"3h 01m" },
        "2026-03-07":{ status:"operated", dep:"02:36", arr:"07:38 IST", dur:"3h 02m" },
        "2026-03-08":{ status:"operated", dep:"02:35", arr:"07:36 IST", dur:"3h 01m" },
        "2026-03-09":{ status:"operated", dep:"02:34", arr:"07:35 IST", dur:"3h 01m" },
        "2026-03-10":{ status:"operated", dep:"02:33", arr:"07:33 IST", dur:"3h 00m", note:"Last day of old 02:35 schedule" },
        "2026-03-11":{ status:"operated", dep:"21:30", arr:"02:25 IST (+1)", dur:"3h 55m", note:"New 21:30 schedule effective" },
        "2026-03-12":{ status:"operated", dep:"21:43", arr:"02:05 IST (+1)", dur:"2h 52m" },
        "2026-03-13":{ status:"operated", dep:"22:03", arr:"02:23 IST (+1)", dur:"2h 50m" },
        "2026-03-14":{ status:"operated", dep:"21:47", arr:"02:06 IST (+1)", dur:"2h 49m" },
        "2026-03-15":{ status:"operated", dep:"21:50", arr:"02:08 IST (+1)", dur:"2h 48m" },
        "2026-03-16":{ status:"cancelled" },
        "2026-03-17":{ status:"operated", dep:"22:09", arr:"02:40 IST (+1)", dur:"3h01m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"EK526", airline:"Emirates",   aircraft:"B777-300ER", icaoCallsign:"UAE526", freq:"Daily",      scheduledDep:"03:30 +04", scheduledArr:"08:25 IST", faUrl:fa("UAE526"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },
        "2026-02-27":{ status:"operated", dep:"14:27", arr:"19:32 IST", dur:"3h 05m" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"cancelled" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"operated", dep:"14:25", arr:"19:31 IST", dur:"3h 06m" },
        "2026-03-07":{ status:"operated", dep:"14:27", arr:"19:33 IST", dur:"3h 06m" },
        "2026-03-08":{ status:"operated", dep:"14:26", arr:"19:32 IST", dur:"3h 06m" },
        "2026-03-09":{ status:"operated", dep:"14:24", arr:"19:28 IST", dur:"3h 04m" },
        "2026-03-10":{ status:"operated", dep:"14:26", arr:"19:31 IST", dur:"3h 05m", note:"Last day of old 14:25 schedule" },
        "2026-03-11":{ status:"operated", dep:"03:30", arr:"08:25 IST", dur:"3h 55m", note:"New 03:30 schedule effective" },
        "2026-03-12":{ status:"operated", dep:"05:11", arr:"09:33 IST", dur:"2h 52m" },
        "2026-03-13":{ status:"operated", dep:"03:57", arr:"08:20 IST", dur:"2h 53m" },
        "2026-03-14":{ status:"operated", dep:"03:55", arr:"08:14 IST", dur:"2h 49m" },
        "2026-03-15":{ status:"operated", dep:"03:53", arr:"08:06 IST", dur:"2h 43m" },
        "2026-03-16":{ status:"operated", dep:"03:41", arr:"08:15 IST", dur:"3h 04m" },
        "2026-03-17":{ status:"operated", dep:"04:00", arr:"08:21 IST", dur:"2h51m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    // EK528 — new Emirates DXB-HYD flight verified via FlightAware on 2026-03-12
    { flightNo:"EK528", airline:"Emirates",   aircraft:"B777-300ER", icaoCallsign:"UAE528", freq:"Daily",      scheduledDep:"14:45 +04", scheduledArr:"19:45 IST", faUrl:fa("UAE528"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"operated", dep:"15:08", arr:"19:48 IST", dur:"3h 10m" },
        "2026-03-06":{ status:"operated", dep:"15:16", arr:"20:23 IST", dur:"3h 37m" },"2026-03-07":{ status:"operated", dep:"18:05", arr:"22:43 IST", dur:"3h 08m" },"2026-03-08":{ status:"operated", dep:"15:59", arr:"20:29 IST", dur:"3h 00m" },"2026-03-09":{ status:"operated", dep:"15:07", arr:"19:42 IST", dur:"3h 05m" },"2026-03-10":{ status:"operated", dep:"15:30", arr:"19:58 IST", dur:"2h 58m" },
        "2026-03-11":{ status:"operated", dep:"14:27", arr:"19:03 IST", dur:"3h 06m" },
        "2026-03-12":{ status:"operated", dep:"16:29", arr:"20:48 IST", dur:"2h 49m" },
        "2026-03-13":{ status:"operated", dep:"15:23", arr:"19:46 IST", dur:"2h 53m" },
        "2026-03-14":{ status:"operated", dep:"15:37", arr:"20:13 IST", dur:"3h 06m" },
        "2026-03-15":{ status:"operated", dep:"15:09", arr:"19:35 IST", dur:"2h 56m" },
        "2026-03-16":{ status:"operated", dep:"21:03", arr:"00:34 IST (+1)", dur:"2h01m" },
        "2026-03-17":{ status:"operated", dep:"17:01", arr:"21:25 IST", dur:"2h54m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"AI926", airline:"Air India",  aircraft:"B787-8",     icaoCallsign:"AIC926", freq:"Daily",      scheduledDep:"07:00 +04", scheduledArr:"12:05 IST", faUrl:fa("AIC926"), dataSource:EST,
      days: aiDays("07:00","12:05 IST","3h 15m") },
    { flightNo:"6E93",  airline:"IndiGo",     aircraft:"A321neo",    icaoCallsign:"IGO93",  freq:"Daily",      scheduledDep:"11:15 +04", scheduledArr:"16:20 IST", faUrl:fa("IGO93"),  dataSource:EST,
      days: indigoDays("11:15","16:20 IST","3h 15m") },
    { flightNo:"FZ373", airline:"flydubai",   aircraft:"B737-800",   icaoCallsign:"FDB373", freq:"5x/week",    scheduledDep:"14:00 +04", scheduledArr:"19:05 IST", faUrl:fa("FDB373"), dataSource:EST,
      days: fzDays("14:00","19:05 IST","3h 15m") },
    { flightNo:"IX344", airline:"Air India Express", aircraft:"B737-800", icaoCallsign:"AXB344", freq:"Daily", scheduledDep:"22:30 +04", scheduledArr:"03:35 IST (+1)", faUrl:fa("AXB344"), dataSource:EST,
      days: aiDays("22:30","03:35 IST (+1)","3h 15m") },
    // New flights verified via FlightAware on 2026-03-12
    { flightNo:"AI2204", airline:"Air India",  aircraft:"A320neo",    icaoCallsign:"AIC2204", freq:"Daily",      scheduledDep:"23:25 +04", scheduledArr:"04:25 IST (+1)", faUrl:fa("AIC2204"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"unknown" },
        "2026-03-06":{ status:"unknown" },"2026-03-07":{ status:"unknown" },"2026-03-08":{ status:"unknown" },"2026-03-09":{ status:"unknown" },"2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"unknown" },
        "2026-03-12":{ status:"unknown" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"6E1466", airline:"IndiGo",    aircraft:"A320neo",    icaoCallsign:"IGO1466", freq:"Daily",      scheduledDep:"22:45 +04", scheduledArr:"03:45 IST (+1)", faUrl:fa("IGO1466"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"cancelled" },"2026-03-07":{ status:"cancelled" },"2026-03-08":{ status:"cancelled" },"2026-03-09":{ status:"cancelled" },"2026-03-10":{ status:"cancelled" },
        "2026-03-11":{ status:"cancelled" },
        "2026-03-12":{ status:"cancelled" },
        "2026-03-13":{ status:"cancelled" },
        "2026-03-14":{ status:"cancelled" }, "2026-03-15":{ status:"cancelled" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
  ],

  // ── DXB ↔ TRV (Trivandrum) ───────────────────────────────────────────────
  "DXB-TRV": [
    // EK522 & EK520 verified via FlightAware findflight OMDB→VOTV on 2026-03-10
    { flightNo:"EK522", airline:"Emirates",   aircraft:"B777-300ER", icaoCallsign:"UAE522", freq:"Daily",      scheduledDep:"10:15 +04", scheduledArr:"15:55 IST", faUrl:fa("UAE522"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },
        "2026-02-27":{ status:"operated", dep:"10:17", arr:"15:57 IST", dur:"3h 40m" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"cancelled" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"operated", dep:"10:13", arr:"15:53 IST", dur:"3h 40m" },
        "2026-03-07":{ status:"operated", dep:"10:16", arr:"15:56 IST", dur:"3h 40m" },
        "2026-03-08":{ status:"operated", dep:"10:14", arr:"15:53 IST", dur:"3h 39m" },
        "2026-03-09":{ status:"operated", dep:"10:15", arr:"15:54 IST", dur:"3h 39m" },
        "2026-03-10":{ status:"operated", dep:"10:13", arr:"15:52 IST", dur:"3h 39m" },
        "2026-03-11":{ status:"operated", dep:"10:15", arr:"15:54 IST", dur:"3h 39m" },
        "2026-03-12":{ status:"operated", dep:"10:16", arr:"15:55 IST", dur:"3h 39m" },
        "2026-03-13":{ status:"operated", dep:"10:15", arr:"15:55 IST", dur:"3h 40m" },
        "2026-03-14":{ status:"operated", dep:"10:15", arr:"15:55 IST", dur:"3h 40m" },
        "2026-03-15":{ status:"operated", dep:"10:15", arr:"15:55 IST", dur:"3h 40m" },
        "2026-03-16":{ status:"cancelled" },
        "2026-03-17":{ status:"operated", dep:"21:47", arr:"02:31 IST (+1)", dur:"3h14m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"EK520", airline:"Emirates",   aircraft:"B777-300ER", icaoCallsign:"UAE520", freq:"Daily",      scheduledDep:"22:30 +04", scheduledArr:"04:05 IST (+1)", faUrl:fa("UAE520"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },
        "2026-02-27":{ status:"operated", dep:"22:31", arr:"04:06 IST (+1)", dur:"3h 35m" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"cancelled" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"operated", dep:"22:29", arr:"04:04 IST (+1)", dur:"3h 35m" },
        "2026-03-07":{ status:"operated", dep:"22:32", arr:"04:08 IST (+1)", dur:"3h 36m" },
        "2026-03-08":{ status:"operated", dep:"22:31", arr:"04:06 IST (+1)", dur:"3h 35m" },
        "2026-03-09":{ status:"operated", dep:"22:30", arr:"04:04 IST (+1)", dur:"3h 34m" },
        "2026-03-10":{ status:"operated", dep:"22:28", arr:"04:02 IST (+1)", dur:"3h 34m" },
        "2026-03-11":{ status:"operated", dep:"22:30", arr:"04:04 IST (+1)", dur:"3h 34m" },
        "2026-03-12":{ status:"operated", dep:"22:31", arr:"04:05 IST (+1)", dur:"3h 34m" },
        "2026-03-13":{ status:"operated", dep:"22:30", arr:"04:04 IST (+1)", dur:"3h 34m" },
        "2026-03-14":{ status:"operated", dep:"22:30", arr:"04:04 IST (+1)", dur:"3h 34m" },
        "2026-03-15":{ status:"operated", dep:"22:30", arr:"04:04 IST (+1)", dur:"3h 34m" },
        "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"FZ327", airline:"flydubai",   aircraft:"B737-800",   icaoCallsign:"FDB327", freq:"Daily",      scheduledDep:"08:15 +04", scheduledArr:"14:00 IST", faUrl:fa("FDB327"), dataSource:EST,
      days: fzDays("08:15","14:00 IST","3h 55m") },
    { flightNo:"AI929", airline:"Air India",  aircraft:"A320neo",    icaoCallsign:"AIC929", freq:"5x/week",    scheduledDep:"14:30 +04", scheduledArr:"20:15 IST", faUrl:fa("AIC929"), dataSource:EST,
      days: aiDays("14:30","20:15 IST","3h 55m") },
    { flightNo:"IX331", airline:"Air India Express", aircraft:"B737-800", icaoCallsign:"AXB331", freq:"Daily", scheduledDep:"01:45 +04", scheduledArr:"07:30 IST", faUrl:fa("AXB331"), dataSource:EST,
      days: aiDays("01:45","07:30 IST","3h 55m") },
    { flightNo:"6E197", airline:"IndiGo",     aircraft:"A320neo",    icaoCallsign:"IGO197", freq:"4x/week",    scheduledDep:"19:00 +04", scheduledArr:"00:45 IST (+1)", faUrl:fa("IGO197"), dataSource:EST,
      days: indigoDays("19:00","00:45 IST (+1)","3h 55m") },
  ],

  // ── DXB ↔ AMD (Ahmedabad) ────────────────────────────────────────────────
  "DXB-AMD": [
    // EK538 & FZ437 verified via FlightAware findflight OMDB→VAAH on 2026-03-10
    { flightNo:"EK538", airline:"Emirates",   aircraft:"A350-900",   icaoCallsign:"UAE538", freq:"Daily",      scheduledDep:"22:50 +04", scheduledArr:"02:55 IST (+1)", faUrl:fa("UAE538"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },
        "2026-02-27":{ status:"operated", dep:"22:51", arr:"02:57 IST (+1)", dur:"2h 36m" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"cancelled" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"operated", dep:"22:50", arr:"02:56 IST (+1)", dur:"2h 36m" },
        "2026-03-07":{ status:"operated", dep:"22:53", arr:"02:59 IST (+1)", dur:"2h 36m" },
        "2026-03-08":{ status:"operated", dep:"22:51", arr:"02:57 IST (+1)", dur:"2h 36m" },
        "2026-03-09":{ status:"operated", dep:"22:52", arr:"02:58 IST (+1)", dur:"2h 36m" },
        "2026-03-10":{ status:"operated", dep:"22:51", arr:"02:57 IST (+1)", dur:"2h 36m" },
        "2026-03-11":{ status:"operated", dep:"22:50", arr:"02:55 IST (+1)", dur:"2h 35m" },
        "2026-03-12":{ status:"operated", dep:"23:16", arr:"03:01 IST (+1)", dur:"2h 15m" },
        "2026-03-13":{ status:"operated", dep:"23:07", arr:"02:44 IST (+1)", dur:"2h 07m" },
        "2026-03-14":{ status:"operated", dep:"23:07", arr:"02:41 IST (+1)", dur:"2h 04m" },
        "2026-03-15":{ status:"operated", dep:"23:34", arr:"03:12 IST (+1)", dur:"2h 08m" },
        "2026-03-16":{ status:"cancelled" },
        "2026-03-17":{ status:"operated", dep:"23:16", arr:"02:52 IST (+1)", dur:"2h06m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"FZ437", airline:"flydubai",   aircraft:"B737 MAX 8", icaoCallsign:"FDB437", freq:"Mon/Thu",    scheduledDep:"22:35 +04", scheduledArr:"02:40 IST (+1)", faUrl:fa("FDB437"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"operated", dep:"22:41", arr:"02:43 IST (+1)", dur:"2h 32m" },
        "2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"unknown" },
        "2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"operated", dep:"22:47", arr:"03:01 IST (+1)", dur:"2h 44m" },
        "2026-03-06":{ status:"unknown" },"2026-03-07":{ status:"unknown" },"2026-03-08":{ status:"unknown" },
        "2026-03-09":{ status:"operated", dep:"22:39", arr:"02:40 IST (+1)", dur:"2h 31m" },
        "2026-03-10":{ status:"unknown" },"2026-03-11":{ status:"unknown" },
        "2026-03-12":{ status:"operated", dep:"22:38", arr:"02:41 IST (+1)", dur:"2h 33m" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"AI925", airline:"Air India",  aircraft:"A320neo",    icaoCallsign:"AIC925", freq:"5x/week",    scheduledDep:"15:30 +04", scheduledArr:"19:30 IST", faUrl:fa("AIC925"), dataSource:EST,
      days: aiDays("15:30","19:30 IST","2h 10m") },
    { flightNo:"6E55",  airline:"IndiGo",     aircraft:"A320neo",    icaoCallsign:"IGO55",  freq:"Daily",      scheduledDep:"09:15 +04", scheduledArr:"13:15 IST", faUrl:fa("IGO55"),  dataSource:EST,
      days: indigoDays("09:15","13:15 IST","2h 10m") },
    { flightNo:"IX395", airline:"Air India Express", aircraft:"B737-800", icaoCallsign:"AXB395", freq:"4x/week", scheduledDep:"20:00 +04", scheduledArr:"00:00 IST (+1)", faUrl:fa("AXB395"), dataSource:EST,
      days: aiDays("20:00","00:00 IST (+1)","2h 10m") },
    // New flights verified via FlightAware findflight OMDB→VAAH on 2026-03-12
    { flightNo:"6E1478", airline:"IndiGo",    aircraft:"A320neo",    icaoCallsign:"IGO1478", freq:"Daily",    scheduledDep:"05:15 +04", scheduledArr:"09:20 IST", faUrl:fa("IGO1478"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"unknown" },
        "2026-03-06":{ status:"unknown" },"2026-03-07":{ status:"unknown" },"2026-03-08":{ status:"unknown" },"2026-03-09":{ status:"unknown" },
        "2026-03-10":{ status:"cancelled" },
        "2026-03-11":{ status:"cancelled" },
        "2026-03-12":{ status:"cancelled" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"SG16",  airline:"SpiceJet",   aircraft:"B737-800",   icaoCallsign:"SEJ16",   freq:"Daily",    scheduledDep:"19:25 +04", scheduledArr:"23:35 IST", faUrl:fa("SEJ16"),   dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"cancelled" },"2026-03-07":{ status:"cancelled" },"2026-03-08":{ status:"cancelled" },"2026-03-09":{ status:"cancelled" },
        "2026-03-10":{ status:"cancelled" },
        "2026-03-11":{ status:"cancelled" },
        "2026-03-12":{ status:"cancelled" },
        "2026-03-13":{ status:"cancelled" },
        "2026-03-14":{ status:"cancelled" }, "2026-03-15":{ status:"cancelled" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
  ],

  // ── DXB ↔ LHR (London Heathrow) ──────────────────────────────────────────
  "DXB-LHR": [
    { flightNo:"EK7",   airline:"Emirates",       aircraft:"A380-800",   icaoCallsign:"UAE7",   freq:"Daily",      scheduledDep:"03:10 +04", scheduledArr:"07:10 GMT", faUrl:fa("UAE7"),   dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },
        "2026-02-27":{ status:"operated", dep:"03:31", arr:"07:06 GMT", dur:"7h 35m" },
        "2026-03-01":{ status:"cancelled" }, "2026-03-02":{ status:"cancelled" }, "2026-03-03":{ status:"cancelled" },
        "2026-03-04":{ status:"operated", dep:"03:32", arr:"08:42 GMT", dur:"9h 10m", note:"Extended routing due to airspace avoidance" },
        "2026-03-05":{ status:"operated", dep:"02:53", arr:"07:47 GMT", dur:"8h 54m" },
        "2026-03-06":{ status:"operated", dep:"02:55", arr:"07:57 GMT", dur:"9h 02m" },
        "2026-03-07":{ status:"operated", dep:"03:16", arr:"08:20 GMT", dur:"9h 04m" },
        "2026-03-08":{ status:"operated", dep:"02:22", arr:"07:06 GMT", dur:"8h 44m" },
        "2026-03-09":{ status:"operated", dep:"02:19", arr:"07:05 GMT", dur:"8h 46m" },
        "2026-03-10":{ status:"operated", dep:"02:19", arr:"07:10 GMT", dur:"8h 51m" },
        "2026-03-11":{ status:"operated", dep:"02:56", arr:"07:54 GMT", dur:"8h 58m", note:"44-min delay" },
        "2026-03-12":{ status:"operated", dep:"03:14", arr:"08:06 GMT", dur:"8h 52m" },
        "2026-03-13":{ status:"operated", dep:"03:18", arr:"08:05 GMT", dur:"8h 47m" },
        "2026-03-14":{ status:"operated", dep:"03:16", arr:"07:58 GMT", dur:"8h 42m" },
        "2026-03-15":{ status:"operated", dep:"03:12", arr:"07:56 GMT", dur:"8h 44m" },
        "2026-03-16":{ status:"operated", dep:"02:34", arr:"07:05 GMT", dur:"8h31m" },
        "2026-03-17":{ status:"operated", dep:"03:18", arr:"11:32 GMT", dur:"7h07m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"BA106", airline:"British Airways", aircraft:"A380-800",   icaoCallsign:"BAW106", freq:"Daily",      scheduledDep:"02:00 +04", scheduledArr:"06:55 GMT", faUrl:fa("BAW106"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },
        "2026-02-27":{ status:"operated", dep:"03:16", arr:"08:08 GMT", dur:"8h 52m" },
        "2026-03-01":{ status:"cancelled" }, "2026-03-02":{ status:"cancelled" }, "2026-03-03":{ status:"cancelled" },
        "2026-03-04":{ status:"unknown" }, "2026-03-05":{ status:"unknown" }, "2026-03-06":{ status:"unknown" },
        "2026-03-07":{ status:"unknown" }, "2026-03-08":{ status:"unknown" }, "2026-03-09":{ status:"unknown" },
        "2026-03-10":{ status:"operated", dep:"01:57", arr:"07:02 GMT", dur:"9h 05m" },
        "2026-03-11":{ status:"operated", dep:"02:01", arr:"06:58 GMT", dur:"8h 57m" },
        "2026-03-12":{ status:"operated", dep:"02:00", arr:"06:56 GMT", dur:"8h 56m" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    // EK1, EK3, EK5, EK29, EK31, EK41 verified via FlightAware on 2026-03-12
    { flightNo:"EK1",   airline:"Emirates",       aircraft:"A380-800",   icaoCallsign:"UAE1",   freq:"Daily",      scheduledDep:"07:45 +04", scheduledArr:"11:40 GMT", faUrl:fa("UAE1"),   dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"operated", dep:"08:09", arr:"12:31 GMT", dur:"8h22m" },
        "2026-03-06":{ status:"operated", dep:"07:51", arr:"12:22 GMT", dur:"8h 31m" },"2026-03-07":{ status:"operated", dep:"14:18", arr:"18:40 GMT", dur:"8h 22m", note:"~6h delay" },"2026-03-08":{ status:"operated", dep:"07:33", arr:"11:47 GMT", dur:"8h 14m" },"2026-03-09":{ status:"operated", dep:"07:20", arr:"12:03 GMT", dur:"8h 43m" },"2026-03-10":{ status:"operated", dep:"07:36", arr:"13:43 GMT", dur:"10h 07m", note:"Extended routing" },
        "2026-03-11":{ status:"operated", dep:"07:26", arr:"11:49 GMT", dur:"8h 23m" },
        "2026-03-12":{ status:"operated", dep:"07:44", arr:"12:23 GMT", dur:"8h 39m" },
        "2026-03-13":{ status:"operated", dep:"07:24", arr:"11:43 GMT", dur:"8h 19m" },
        "2026-03-14":{ status:"operated", dep:"07:35", arr:"11:43 GMT", dur:"8h 08m" },
        "2026-03-15":{ status:"operated", dep:"07:23", arr:"11:38 GMT", dur:"8h 15m" },
        "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"operated", dep:"07:55", arr:"15:08 GMT", dur:"7h12m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"EK29",  airline:"Emirates",       aircraft:"A380-800",   icaoCallsign:"UAE29",  freq:"Daily",      scheduledDep:"09:40 +04", scheduledArr:"13:50 GMT", faUrl:fa("UAE29"),  dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"unknown" },
        "2026-03-06":{ status:"unknown" },"2026-03-07":{ status:"unknown" },"2026-03-08":{ status:"unknown" },"2026-03-09":{ status:"unknown" },"2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"operated", dep:"09:40", arr:"13:50 GMT", dur:"8h 10m", note:"Arrived/Delayed" },
        "2026-03-12":{ status:"operated", dep:"09:40", arr:"13:50 GMT", dur:"8h 10m", note:"En Route/Delayed" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"cancelled" },
        "2026-03-17":{ status:"operated", dep:"11:07", arr:"15:48 GMT", dur:"8h41m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"EK31",  airline:"Emirates",       aircraft:"A380-800",   icaoCallsign:"UAE31",  freq:"Daily",      scheduledDep:"11:15 +04", scheduledArr:"16:10 GMT", faUrl:fa("UAE31"),  dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"operated", dep:"11:51", arr:"16:10 GMT", dur:"8h 19m" },"2026-03-07":{ status:"operated", dep:"12:20", arr:"22:44 GMT", dur:"14h 24m", note:"Extreme reroute post-crisis" },"2026-03-08":{ status:"operated", dep:"11:44", arr:"16:09 GMT", dur:"8h 25m" },"2026-03-09":{ status:"operated", dep:"12:19", arr:"16:49 GMT", dur:"8h 30m" },"2026-03-10":{ status:"operated", dep:"13:14", arr:"18:07 GMT", dur:"8h 53m" },
        "2026-03-11":{ status:"operated", dep:"11:15", arr:"16:10 GMT", dur:"8h 55m" },
        "2026-03-12":{ status:"operated", dep:"12:10", arr:"16:10 GMT", dur:"8h 00m" },
        "2026-03-13":{ status:"operated", dep:"12:33", arr:"17:00 GMT", dur:"8h 27m" },
        "2026-03-14":{ status:"operated", dep:"11:43", arr:"16:08 GMT", dur:"8h 25m" }, "2026-03-15":{ status:"operated", dep:"11:45", arr:"16:34 GMT", dur:"8h 49m" }, "2026-03-16":{ status:"operated", dep:"13:53", arr:"23:03 GMT", dur:"4h15m" },
        "2026-03-17":{ status:"operated", dep:"11:52", arr:"16:08 GMT", dur:"8h16m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"EK41",  airline:"Emirates",       aircraft:"B777-300ER", icaoCallsign:"UAE41",  freq:"Daily",      scheduledDep:"12:55 +04", scheduledArr:"16:55 GMT", faUrl:fa("UAE41"),  dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"unknown" },
        "2026-03-06":{ status:"unknown" },"2026-03-07":{ status:"unknown" },"2026-03-08":{ status:"unknown" },"2026-03-09":{ status:"unknown" },"2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"unknown" },
        "2026-03-12":{ status:"unknown" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"EK3",   airline:"Emirates",       aircraft:"A380-800",   icaoCallsign:"UAE3",   freq:"Daily",      scheduledDep:"13:25 +04", scheduledArr:"18:20 GMT", faUrl:fa("UAE3"),   dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"operated", dep:"14:22", arr:"18:51 GMT", dur:"8h 29m" },
        "2026-03-06":{ status:"operated", dep:"14:24", arr:"19:10 GMT", dur:"8h 46m" },"2026-03-07":{ status:"operated", dep:"19:57", arr:"00:29 GMT (+1)", dur:"8h 32m" },"2026-03-08":{ status:"operated", dep:"13:53", arr:"19:05 GMT", dur:"9h 12m" },"2026-03-09":{ status:"operated", dep:"13:50", arr:"18:28 GMT", dur:"8h 38m" },"2026-03-10":{ status:"operated", dep:"14:02", arr:"18:43 GMT", dur:"8h 41m" },
        "2026-03-11":{ status:"operated", dep:"14:54", arr:"19:34 GMT", dur:"8h 40m" },
        "2026-03-12":{ status:"operated", dep:"15:13", arr:"20:01 GMT", dur:"8h 48m" },
        "2026-03-13":{ status:"operated", dep:"13:51", arr:"18:20 GMT", dur:"8h 29m" },
        "2026-03-14":{ status:"operated", dep:"13:50", arr:"18:37 GMT", dur:"8h 47m" },
        "2026-03-15":{ status:"operated", dep:"14:11", arr:"18:37 GMT", dur:"8h 26m" },
        "2026-03-16":{ status:"operated", dep:"13:53", arr:"00:12 GMT (+1)", dur:"6h53m" },
        "2026-03-17":{ status:"operated", dep:"13:50", arr:"18:23 GMT", dur:"8h33m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"EK5",   airline:"Emirates",       aircraft:"A380-800",   icaoCallsign:"UAE5",   freq:"Daily",      scheduledDep:"15:05 +04", scheduledArr:"20:00 GMT", faUrl:fa("UAE5"),   dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"operated", dep:"15:56", arr:"20:31 GMT", dur:"8h 35m" },"2026-03-07":{ status:"operated", dep:"16:15", arr:"00:25 GMT (+1)", dur:"12h 10m", note:"Extreme reroute post-crisis" },"2026-03-08":{ status:"operated", dep:"16:11", arr:"20:49 GMT", dur:"8h 38m" },"2026-03-09":{ status:"operated", dep:"15:54", arr:"20:09 GMT", dur:"8h 15m" },"2026-03-10":{ status:"operated", dep:"16:04", arr:"20:32 GMT", dur:"8h 28m" },
        "2026-03-11":{ status:"operated", dep:"15:05", arr:"20:00 GMT", dur:"8h 55m" },
        "2026-03-12":{ status:"operated", dep:"17:25", arr:"23:46 GMT", dur:"10h 21m" },
        "2026-03-13":{ status:"operated", dep:"15:39", arr:"20:14 GMT", dur:"8h 35m" },
        "2026-03-14":{ status:"operated", dep:"15:54", arr:"20:29 GMT", dur:"8h 35m" }, "2026-03-15":{ status:"operated", dep:"15:47", arr:"20:00 GMT", dur:"8h 13m" }, "2026-03-16":{ status:"operated", dep:"14:02", arr:"03:35 GMT (+1)", dur:"6h35m" },
        "2026-03-17":{ status:"operated", dep:"15:20", arr:"20:32 GMT", dur:"9h12m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"BA104", airline:"British Airways", aircraft:"B787-10",    icaoCallsign:"BAW104", freq:"Daily",      scheduledDep:"09:55 +04", scheduledArr:"14:55 GMT", faUrl:fa("BAW104"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"unknown" },
        "2026-03-06":{ status:"unknown" },"2026-03-07":{ status:"unknown" },"2026-03-08":{ status:"unknown" },"2026-03-09":{ status:"unknown" },"2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"cancelled" },
        "2026-03-12":{ status:"unknown" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"BA108", airline:"British Airways", aircraft:"B787-10",    icaoCallsign:"BAW108", freq:"Daily",      scheduledDep:"13:10 +04", scheduledArr:"17:55 GMT", faUrl:fa("BAW108"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"unknown" },
        "2026-03-06":{ status:"unknown" },"2026-03-07":{ status:"unknown" },"2026-03-08":{ status:"unknown" },"2026-03-09":{ status:"unknown" },"2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"cancelled" },
        "2026-03-12":{ status:"cancelled" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"BA107", airline:"British Airways", aircraft:"B777-200",   icaoCallsign:"BAW107", freq:"Daily",      scheduledDep:"09:05 +04", scheduledArr:"13:50 GMT", faUrl:fa("BAW107"), dataSource:EST,
      days: westernDays("09:05","13:50 GMT","8h 15m","British Airways") },
    { flightNo:"RBA97", airline:"Royal Brunei",   aircraft:"B787-8",     icaoCallsign:"RBA97",  freq:"Selected days", scheduledDep:"03:00 +04", scheduledArr:"07:20 GMT", faUrl:fa("RBA97"),  dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"unknown" },
        "2026-03-06":{ status:"unknown" },"2026-03-07":{ status:"unknown" },"2026-03-08":{ status:"unknown" },"2026-03-09":{ status:"unknown" },"2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"unknown" },
        "2026-03-12":{ status:"unknown", note:"Next scheduled Fri Mar 13" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"VS401", airline:"Virgin Atlantic", aircraft:"A350-1000",  icaoCallsign:"VIR401", freq:"Daily",      scheduledDep:"11:20 +04", scheduledArr:"15:20 GMT", faUrl:fa("VIR401"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"unknown" },
        "2026-03-06":{ status:"unknown" },"2026-03-07":{ status:"unknown" },"2026-03-08":{ status:"unknown" },"2026-03-09":{ status:"unknown" },"2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"cancelled" },
        "2026-03-12":{ status:"cancelled" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"cancelled" },
        "2026-03-17":{ status:"cancelled" },
        "2026-03-18":{ status:"scheduled" },
      }},
  ],

  // ── DXB ↔ CDG (Paris CDG) ────────────────────────────────────────────────
  "DXB-CDG": [
    { flightNo:"EK71",  airline:"Emirates",   aircraft:"A380-800",   icaoCallsign:"UAE71",  freq:"Daily",      scheduledDep:"03:20 +04", scheduledArr:"08:00 CET", faUrl:fa("UAE71"),  dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },
        "2026-02-27":{ status:"operated", dep:"03:49", arr:"08:07 CET", dur:"7h 18m" },
        "2026-03-01":{ status:"cancelled" }, "2026-03-02":{ status:"cancelled" }, "2026-03-03":{ status:"cancelled" },
        "2026-03-04":{ status:"cancelled" }, "2026-03-05":{ status:"cancelled" }, "2026-03-06":{ status:"cancelled" },
        "2026-03-07":{ status:"unknown" },
        "2026-03-08":{ status:"operated", dep:"02:32", arr:"08:17 CET", dur:"8h 45m", note:"Extended routing — airspace avoidance" },
        "2026-03-09":{ status:"operated", dep:"02:46", arr:"08:11 CET", dur:"8h 25m" },
        "2026-03-10":{ status:"operated", dep:"02:48", arr:"08:14 CET", dur:"8h 26m" },
        "2026-03-11":{ status:"operated", dep:"02:51", arr:"08:10 CET", dur:"8h 19m" },
        "2026-03-12":{ status:"operated", dep:"03:22", arr:"08:15 CET", dur:"8h 23m" },
        "2026-03-13":{ status:"operated", dep:"02:50", arr:"08:06 CET", dur:"8h 16m" },
        "2026-03-14":{ status:"operated", dep:"02:45", arr:"07:42 CET", dur:"7h 57m" }, "2026-03-15":{ status:"operated", dep:"02:41", arr:"07:35 CET", dur:"7h 54m" }, "2026-03-16":{ status:"operated", dep:"02:52", arr:"08:13 CET", dur:"8h21m" },
        "2026-03-17":{ status:"cancelled" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"AF642", airline:"Air France", aircraft:"B777-200ER", icaoCallsign:"AFR642", freq:"2x/day",     scheduledDep:"10:05 +04", scheduledArr:"15:15 CET", faUrl:fa("AFR642"), dataSource:EST,
      days: westernDays("10:05","15:15 CET","8h 40m","Air France") },
    { flightNo:"AF644", airline:"Air France", aircraft:"A350-900",   icaoCallsign:"AFR644", freq:"2x/day",     scheduledDep:"22:35 +04", scheduledArr:"03:45 CET (+1)", faUrl:fa("AFR644"), dataSource:EST,
      days: westernDays("22:35","03:45 CET (+1)","8h 40m","Air France") },
    // EK73, EK75 verified via FlightAware on 2026-03-12
    { flightNo:"EK73",  airline:"Emirates",   aircraft:"A380-800",   icaoCallsign:"UAE73",  freq:"Daily",      scheduledDep:"07:50 +04", scheduledArr:"12:25 CET", faUrl:fa("UAE73"),  dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"cancelled" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"unknown" },"2026-03-07":{ status:"unknown" },"2026-03-08":{ status:"unknown" },"2026-03-09":{ status:"unknown" },"2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"operated", dep:"07:48", arr:"12:44 CET", dur:"7h 56m" },
        "2026-03-12":{ status:"operated", dep:"07:56", arr:"13:11 CET", dur:"8h 15m" },
        "2026-03-13":{ status:"operated", dep:"07:23", arr:"12:25 CET", dur:"8h 02m" },
        "2026-03-14":{ status:"operated", dep:"07:30", arr:"12:23 CET", dur:"7h 53m" },
        "2026-03-15":{ status:"operated", dep:"07:08", arr:"12:04 CET", dur:"7h 56m" },
        "2026-03-16":{ status:"operated", dep:"22:41", arr:"03:32 CET (+1)", dur:"7h 50m" },
        "2026-03-17":{ status:"operated", dep:"11:50", arr:"16:43 CET", dur:"7h 53m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"EK75",  airline:"Emirates",   aircraft:"A380-800",   icaoCallsign:"UAE75",  freq:"Daily",      scheduledDep:"14:05 +04", scheduledArr:"19:30 CET", faUrl:fa("UAE75"),  dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"cancelled" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"operated", dep:"14:46", arr:"19:53 CET", dur:"8h 07m" },"2026-03-07":{ status:"operated", dep:"15:00", arr:"05:16 CET (+1)", dur:"17h16m", note:"Diverted" },"2026-03-08":{ status:"operated", dep:"15:12", arr:"20:26 CET", dur:"8h 14m" },"2026-03-09":{ status:"operated", dep:"15:16", arr:"20:12 CET", dur:"7h 56m" },
        "2026-03-10":{ status:"operated", dep:"14:05", arr:"19:30 CET", dur:"8h 25m" },
        "2026-03-11":{ status:"operated", dep:"14:05", arr:"19:30 CET", dur:"8h 25m" },
        "2026-03-12":{ status:"operated", dep:"17:03", arr:"22:33 CET", dur:"8h 30m" },
        "2026-03-13":{ status:"operated", dep:"15:00", arr:"19:54 CET", dur:"7h 54m" },
        "2026-03-14":{ status:"operated", dep:"14:31", arr:"19:39 CET", dur:"8h 08m" }, "2026-03-15":{ status:"operated", dep:"15:03", arr:"20:01 CET", dur:"7h 58m" }, "2026-03-16":{ status:"operated", dep:"19:06", arr:"02:26 CET (+1)", dur:"4h51m", note:"Diverted recovery" },
        "2026-03-17":{ status:"operated", dep:"14:47", arr:"19:57 CET", dur:"8h10m" },
        "2026-03-18":{ status:"scheduled" },
      }},
  ],

  // ── DXB ↔ FRA (Frankfurt) ─────────────────────────────────────────────────
  "DXB-FRA": [
    { flightNo:"EK43",  airline:"Emirates",   aircraft:"B777-300ER", icaoCallsign:"UAE43",  freq:"Daily",      scheduledDep:"03:20 +04", scheduledArr:"07:35 CET", faUrl:fa("UAE43"),  dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },
        "2026-02-27":{ status:"operated", dep:"03:23", arr:"07:10 CET", dur:"6h 47m" },
        "2026-03-01":{ status:"cancelled" }, "2026-03-02":{ status:"cancelled" }, "2026-03-03":{ status:"cancelled" },
        "2026-03-04":{ status:"cancelled" }, "2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"operated", dep:"03:30", arr:"08:00 CET", dur:"7h 30m", note:"Extended routing — airspace avoidance" },
        "2026-03-07":{ status:"operated", dep:"03:30", arr:"08:15 CET", dur:"7h 45m" },
        "2026-03-08":{ status:"operated", dep:"02:34", arr:"07:37 CET", dur:"8h 03m" },
        "2026-03-09":{ status:"operated", dep:"02:31", arr:"07:38 CET", dur:"8h 07m" },
        "2026-03-10":{ status:"operated", dep:"02:47", arr:"08:00 CET", dur:"8h 13m" },
        "2026-03-11":{ status:"operated", dep:"02:49", arr:"07:52 CET", dur:"8h 03m" },
        "2026-03-12":{ status:"operated", dep:"04:53", arr:"09:47 CET", dur:"7h 54m" },
        "2026-03-13":{ status:"operated", dep:"02:51", arr:"07:31 CET", dur:"7h 40m" },
        "2026-03-14":{ status:"operated", dep:"03:00", arr:"07:24 CET", dur:"7h 24m" },
        "2026-03-15":{ status:"unknown" },
        "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"LH631", airline:"Lufthansa",  aircraft:"A340-600",   icaoCallsign:"DLH631", freq:"Daily",      scheduledDep:"08:30 +04", scheduledArr:"13:20 CET", faUrl:fa("DLH631"), dataSource:EST,
      days: westernDays("08:30","13:20 CET","8h 20m","Lufthansa") },
    { flightNo:"LH633", airline:"Lufthansa",  aircraft:"B747-8",     icaoCallsign:"DLH633", freq:"Daily",      scheduledDep:"21:00 +04", scheduledArr:"01:50 CET (+1)", faUrl:fa("DLH633"), dataSource:EST,
      days: westernDays("21:00","01:50 CET (+1)","8h 20m","Lufthansa") },
    // EK45, EK47 verified via FlightAware on 2026-03-12
    { flightNo:"EK45",  airline:"Emirates",   aircraft:"B777-300ER", icaoCallsign:"UAE45",  freq:"Daily",      scheduledDep:"08:40 +04", scheduledArr:"12:45 CET", faUrl:fa("UAE45"),  dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"cancelled" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"unknown" },"2026-03-07":{ status:"unknown" },"2026-03-08":{ status:"unknown" },"2026-03-09":{ status:"unknown" },"2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"operated", dep:"08:40", arr:"12:45 CET", dur:"7h 05m", note:"Arrived/Delayed" },
        "2026-03-12":{ status:"operated", dep:"08:40", arr:"12:45 CET", dur:"7h 05m", note:"En Route/Delayed" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"cancelled" },
        "2026-03-17":{ status:"operated", dep:"16:19", arr:"20:46 CET", dur:"7h 27m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"EK47",  airline:"Emirates",   aircraft:"A380-800",   icaoCallsign:"UAE47",  freq:"Daily",      scheduledDep:"14:20 +04", scheduledArr:"19:20 CET", faUrl:fa("UAE47"),  dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"cancelled" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"operated", dep:"15:12", arr:"20:13 CET", dur:"8h 01m" },"2026-03-07":{ status:"unknown" },"2026-03-08":{ status:"operated", dep:"15:24", arr:"20:19 CET", dur:"7h 55m" },"2026-03-09":{ status:"operated", dep:"15:34", arr:"20:21 CET", dur:"7h 47m" },
        "2026-03-10":{ status:"operated", dep:"14:20", arr:"19:20 CET", dur:"8h 00m" },
        "2026-03-11":{ status:"operated", dep:"14:20", arr:"19:20 CET", dur:"8h 00m" },
        "2026-03-12":{ status:"operated", dep:"16:31", arr:"21:09 CET", dur:"7h 38m" },
        "2026-03-13":{ status:"operated", dep:"14:56", arr:"19:26 CET", dur:"7h 30m" },
        "2026-03-14":{ status:"operated", dep:"14:51", arr:"21:57 CET", dur:"9h 06m" }, "2026-03-15":{ status:"operated", dep:"14:48", arr:"19:29 CET", dur:"7h41m" }, "2026-03-16":{ status:"cancelled" },
        "2026-03-17":{ status:"operated", dep:"14:36", arr:"19:15 CET", dur:"7h39m" },
        "2026-03-18":{ status:"scheduled" },
      }},
  ],

  // ── DXB ↔ JFK (New York) ─────────────────────────────────────────────────
  "DXB-JFK": [
    { flightNo:"EK201", airline:"Emirates",   aircraft:"A380-800",   icaoCallsign:"UAE201", freq:"Selected days", scheduledDep:"08:30 +04", scheduledArr:"14:15 EDT", faUrl:fa("UAE201"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },
        "2026-02-27":{ status:"operated", dep:"09:04", arr:"14:26 EST", dur:"14h 22m" },
        "2026-03-01":{ status:"cancelled" }, "2026-03-02":{ status:"cancelled" }, "2026-03-03":{ status:"cancelled" },
        "2026-03-04":{ status:"cancelled" }, "2026-03-05":{ status:"cancelled" }, "2026-03-06":{ status:"cancelled" },
        "2026-03-07":{ status:"unknown" },
        "2026-03-08":{ status:"cancelled" },
        "2026-03-09":{ status:"unknown" }, "2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"operated", dep:"08:42", arr:"14:58 EDT", dur:"14h 16m", note:"EK201 resumed JFK service" },
        "2026-03-12":{ status:"operated", dep:"08:40", arr:"14:58 EDT", dur:"14h 18m" },
        "2026-03-13":{ status:"operated", dep:"08:40", arr:"14:58 EDT", dur:"14h 18m" },
        "2026-03-14":{ status:"operated", dep:"08:40", arr:"14:58 EDT", dur:"14h 18m" },
        "2026-03-15":{ status:"operated", dep:"08:40", arr:"14:58 EDT", dur:"14h 18m" },
        "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"operated", dep:"08:13", arr:"15:13 EST", dur:"15h00m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    // EK203 verified via FlightAware on 2026-03-12
    { flightNo:"EK203", airline:"Emirates",     aircraft:"A380-800",   icaoCallsign:"UAE203", freq:"Daily",      scheduledDep:"02:35 +04", scheduledArr:"08:50 EDT", faUrl:fa("UAE203"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"cancelled" },"2026-03-02":{ status:"cancelled" },"2026-03-03":{ status:"cancelled" },"2026-03-04":{ status:"cancelled" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"operated", dep:"03:12", arr:"09:16 EST", dur:"15h 04m" },"2026-03-07":{ status:"operated", dep:"02:05", arr:"08:10 EST", dur:"15h 05m" },"2026-03-08":{ status:"operated", dep:"01:54", arr:"08:55 EDT", dur:"15h 01m" },"2026-03-09":{ status:"operated", dep:"01:43", arr:"08:44 EDT", dur:"15h 01m" },"2026-03-10":{ status:"operated", dep:"01:44", arr:"08:53 EDT", dur:"15h 09m" },
        "2026-03-11":{ status:"operated", dep:"02:35", arr:"08:50 EDT", dur:"14h 15m" },
        "2026-03-12":{ status:"operated", dep:"02:35", arr:"08:50 EDT", dur:"14h 15m" },
        "2026-03-13":{ status:"operated", dep:"02:06", arr:"09:01 EDT", dur:"14h 55m" },
        "2026-03-14":{ status:"operated", dep:"01:51", arr:"09:14 EDT", dur:"15h 23m" }, "2026-03-15":{ status:"operated", dep:"01:44", arr:"08:48 EDT", dur:"15h 04m" }, "2026-03-16":{ status:"operated", dep:"01:50", arr:"09:08 EST", dur:"15h18m" },
        "2026-03-17":{ status:"operated", dep:"01:44", arr:"14:00 EST", dur:"12h05m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"QR701", airline:"Qatar Airways", aircraft:"B777-300ER", icaoCallsign:"QTR701", freq:"Daily",   scheduledDep:"02:10 +04", scheduledArr:"08:40 EST", faUrl:fa("QTR701"), dataSource:EST,
      days:{
        "2026-02-26":{ status:"operated", dep:"02:10", arr:"08:40 EST", dur:"14h 30m" },
        "2026-02-27":{ status:"operated", dep:"02:10", arr:"08:40 EST", dur:"14h 30m" },
        "2026-03-01":{ status:"estimated", note:"Verify on FA" },"2026-03-02":{ status:"estimated", note:"Verify on FA" },
        "2026-03-03":{ status:"estimated", note:"Verify on FA" },"2026-03-04":{ status:"estimated", note:"Verify on FA" },
        "2026-03-05":{ status:"estimated", note:"Verify on FA" },"2026-03-06":{ status:"estimated", note:"Verify on FA" },
        "2026-03-07":{ status:"estimated", note:"Verify on FA" },
        "2026-03-08":{ status:"operated", dep:"02:10", arr:"08:40 EST", dur:"14h 30m" },
        "2026-03-09":{ status:"operated", dep:"02:10", arr:"08:40 EST", dur:"14h 30m" },
        "2026-03-10":{ status:"operated", dep:"02:10", arr:"08:40 EST", dur:"14h 30m" },
        "2026-03-11":{ status:"operated", dep:"02:10", arr:"08:40 EST", dur:"14h 30m" },
        "2026-03-12":{ status:"operated", dep:"02:10", arr:"08:40 EST", dur:"14h 30m" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
  ],

  // ── DXB ↔ SIN (Singapore) ────────────────────────────────────────────────
  "DXB-SIN": [
    { flightNo:"EK354", airline:"Emirates",   aircraft:"A380-800",   icaoCallsign:"UAE354", freq:"Daily",      scheduledDep:"03:15 +04", scheduledArr:"14:40 SGT", faUrl:fa("UAE354"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },
        "2026-02-27":{ status:"operated", dep:"03:23", arr:"15:26 SGT", dur:"8h 03m" },
        "2026-03-01":{ status:"cancelled" }, "2026-03-02":{ status:"cancelled" }, "2026-03-03":{ status:"cancelled" },
        "2026-03-04":{ status:"cancelled" }, "2026-03-05":{ status:"cancelled" }, "2026-03-06":{ status:"cancelled" },
        "2026-03-07":{ status:"unknown" }, "2026-03-08":{ status:"cancelled" }, "2026-03-09":{ status:"unknown" },
        "2026-03-10":{ status:"operated", dep:"03:28", arr:"14:33 SGT", dur:"11h 05m", note:"EK354 resumed SIN service" },
        "2026-03-11":{ status:"operated", dep:"03:25", arr:"14:30 SGT", dur:"11h 05m" },
        "2026-03-12":{ status:"operated", dep:"03:26", arr:"14:31 SGT", dur:"11h 05m" },
        "2026-03-13":{ status:"operated", dep:"03:25", arr:"14:30 SGT", dur:"11h 05m" },
        "2026-03-14":{ status:"operated", dep:"03:25", arr:"14:30 SGT", dur:"11h 05m" },
        "2026-03-15":{ status:"operated", dep:"03:25", arr:"14:30 SGT", dur:"11h 05m" },
        "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    // EK314, EK348, EK352 verified via FlightAware on 2026-03-12; SQ495 schedule updated
    { flightNo:"EK314", airline:"Emirates",          aircraft:"A380-800",   icaoCallsign:"UAE314", freq:"Daily",   scheduledDep:"21:00 +04", scheduledArr:"08:30 SGT (+1)", faUrl:fa("UAE314"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"unknown" },
        "2026-03-06":{ status:"unknown" },"2026-03-07":{ status:"unknown" },"2026-03-08":{ status:"unknown" },"2026-03-09":{ status:"unknown" },
        "2026-03-10":{ status:"operated", dep:"21:00", arr:"08:30 SGT (+1)", dur:"7h 30m" },
        "2026-03-11":{ status:"operated", dep:"21:00", arr:"08:30 SGT (+1)", dur:"7h 30m" },
        "2026-03-12":{ status:"unknown" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"operated", dep:"22:23", arr:"06:50 IST (+1)", dur:"2h57m", note:"DXB-BLR leg only" },
        "2026-03-17":{ status:"operated", dep:"21:15", arr:"07:38 SGT (+1)", dur:"6h23m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"EK352", airline:"Emirates",          aircraft:"A380-800",   icaoCallsign:"UAE352", freq:"Selected days", scheduledDep:"10:15 +04", scheduledArr:"21:45 SGT", faUrl:fa("UAE352"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"unknown" },
        "2026-03-06":{ status:"cancelled" },"2026-03-07":{ status:"cancelled" },"2026-03-08":{ status:"operated", dep:"10:15", arr:"21:45 SGT", dur:"11h 30m", note:"First post-crisis operation" },
        "2026-03-09":{ status:"unknown" },"2026-03-10":{ status:"unknown" },"2026-03-11":{ status:"unknown" },
        "2026-03-12":{ status:"unknown" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"cancelled" },
        "2026-03-17":{ status:"operated", dep:"10:33", arr:"21:04 SGT", dur:"6h31m" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"EK348", airline:"Emirates",          aircraft:"B777-300ER", icaoCallsign:"UAE348", freq:"Selected days", scheduledDep:"02:30 +04", scheduledArr:"13:35 SGT", faUrl:fa("UAE348"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"cancelled" },"2026-03-07":{ status:"cancelled" },"2026-03-08":{ status:"cancelled" },"2026-03-09":{ status:"unknown" },"2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"unknown" },
        "2026-03-12":{ status:"unknown" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"SQ495", airline:"Singapore Airlines", aircraft:"B777-300ER", icaoCallsign:"SIA495", freq:"Daily", scheduledDep:"19:50 +04", scheduledArr:"07:15 SGT (+1)", faUrl:fa("SIA495"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"estimated", dep:"10:05", arr:"22:15 SGT", dur:"8h 10m" },
        "2026-02-27":{ status:"estimated", dep:"10:05", arr:"22:15 SGT", dur:"8h 10m" },
        "2026-03-01":{ status:"estimated", note:"Verify on FA" },"2026-03-02":{ status:"estimated", note:"Verify on FA" },
        "2026-03-03":{ status:"estimated", note:"Verify on FA" },"2026-03-04":{ status:"estimated", note:"Verify on FA" },
        "2026-03-05":{ status:"estimated", note:"Verify on FA" },"2026-03-06":{ status:"estimated", note:"Verify on FA" },
        "2026-03-07":{ status:"estimated", note:"Verify on FA" },
        "2026-03-08":{ status:"estimated", dep:"10:05", arr:"22:15 SGT", dur:"8h 10m" },
        "2026-03-09":{ status:"estimated", dep:"10:05", arr:"22:15 SGT", dur:"8h 10m" },
        "2026-03-10":{ status:"estimated", dep:"10:05", arr:"22:15 SGT", dur:"8h 10m" },
        "2026-03-11":{ status:"estimated", note:"Schedule changed — verify on FA; new dep ~19:50" },
        "2026-03-12":{ status:"unknown" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"SQ497", airline:"Singapore Airlines", aircraft:"A350-900", icaoCallsign:"SIA497", freq:"Daily", scheduledDep:"22:30 +04", scheduledArr:"10:35 SGT (+1)", faUrl:fa("SIA497"), dataSource:EST,
      days: westernDays("22:30","10:35 SGT (+1)","8h 05m","Singapore Airlines") },
  ],

  // ── DXB ↔ MCT (Muscat) ───────────────────────────────────────────────────
  "DXB-MCT": [
    // EK866 schedule changed to 02:40AM; EK862 is new Emirates MCT flight verified 2026-03-12
    { flightNo:"EK866", airline:"Emirates",   aircraft:"A350-900",   icaoCallsign:"UAE866", freq:"Sun/Tue/Wed/Thu/Fri", scheduledDep:"02:40 +04", scheduledArr:"03:55 +04", faUrl:fa("UAE866"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },
        "2026-02-27":{ status:"operated", dep:"02:48", arr:"03:57 +04", dur:"1h 09m" },
        "2026-03-01":{ status:"cancelled" }, "2026-03-02":{ status:"cancelled" }, "2026-03-03":{ status:"cancelled" },
        "2026-03-04":{ status:"cancelled" }, "2026-03-05":{ status:"cancelled" }, "2026-03-06":{ status:"cancelled" },
        "2026-03-07":{ status:"unknown" }, "2026-03-08":{ status:"cancelled" },
        "2026-03-09":{ status:"unknown" }, "2026-03-10":{ status:"operated", dep:"02:25", arr:"03:20 +04", dur:"0h 55m" },
        "2026-03-11":{ status:"operated", dep:"02:26", arr:"03:21 +04", dur:"0h 55m" },
        "2026-03-12":{ status:"operated", dep:"02:28", arr:"03:23 +04", dur:"0h 55m" },
        "2026-03-13":{ status:"operated", dep:"02:30", arr:"03:25 +04", dur:"0h 55m" },
        "2026-03-14":{ status:"operated", dep:"02:30", arr:"03:25 +04", dur:"0h 55m" },
        "2026-03-15":{ status:"operated", dep:"02:30", arr:"03:25 +04", dur:"0h 55m" },
        "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"EK862", airline:"Emirates",   aircraft:"A350-900",   icaoCallsign:"UAE862", freq:"Daily",             scheduledDep:"08:20 +04", scheduledArr:"09:35 +04", faUrl:fa("UAE862"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"unknown" },"2026-03-07":{ status:"unknown" },"2026-03-08":{ status:"unknown" },"2026-03-09":{ status:"unknown" },"2026-03-10":{ status:"unknown" },
        "2026-03-11":{ status:"unknown" },
        "2026-03-12":{ status:"operated", dep:"08:20", arr:"09:35 +04", dur:"1h 15m" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"FZ45",  airline:"flydubai",   aircraft:"B737 MAX 8", icaoCallsign:"FDB45",  freq:"Daily",      scheduledDep:"07:10 +04", scheduledArr:"08:20 +04", faUrl:fa("FDB45"),  dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },
        "2026-02-27":{ status:"operated", dep:"07:02", arr:"08:11 +04", dur:"1h 09m" },
        "2026-03-01":{ status:"unknown" }, "2026-03-02":{ status:"cancelled" }, "2026-03-03":{ status:"cancelled" },
        "2026-03-04":{ status:"cancelled" }, "2026-03-05":{ status:"cancelled" }, "2026-03-06":{ status:"cancelled" },
        "2026-03-07":{ status:"unknown" }, "2026-03-08":{ status:"unknown" }, "2026-03-09":{ status:"unknown" },
        "2026-03-10":{ status:"operated", dep:"07:12", arr:"08:18 +04", dur:"0h 46m" },
        "2026-03-11":{ status:"operated", dep:"07:10", arr:"08:16 +04", dur:"0h 46m" },
        "2026-03-12":{ status:"operated", dep:"07:11", arr:"08:17 +04", dur:"0h 46m" },
        "2026-03-13":{ status:"operated", dep:"07:10", arr:"08:16 +04", dur:"0h 46m" },
        "2026-03-14":{ status:"operated", dep:"07:10", arr:"08:16 +04", dur:"0h 46m" },
        "2026-03-15":{ status:"operated", dep:"07:10", arr:"08:16 +04", dur:"0h 46m" },
        "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"cancelled" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"WY612", airline:"Oman Air",   aircraft:"B737-800",   icaoCallsign:"OMA612", freq:"Sun/Tue/Wed/Fri", scheduledDep:"22:20 +04", scheduledArr:"23:35 +04", faUrl:fa("OMA612"), dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },
        "2026-02-27":{ status:"operated", dep:"22:25", arr:"23:44 +04", dur:"1h 19m" },
        "2026-03-01":{ status:"cancelled" }, "2026-03-02":{ status:"unknown" }, "2026-03-03":{ status:"cancelled" },
        "2026-03-04":{ status:"cancelled" }, "2026-03-05":{ status:"unknown" }, "2026-03-06":{ status:"cancelled" },
        "2026-03-07":{ status:"unknown" }, "2026-03-08":{ status:"cancelled" }, "2026-03-09":{ status:"unknown" },
        "2026-03-10":{ status:"operated", dep:"22:33", arr:"23:28 +04", dur:"0h 55m" },
        "2026-03-11":{ status:"operated", dep:"22:30", arr:"23:25 +04", dur:"0h 55m" },
        "2026-03-12":{ status:"unknown" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
  ],

  // ── DXB ↔ DOH (Doha) ─────────────────────────────────────────────────────
  "DXB-DOH": [
    // QR verified via FlightAware on 2026-03-12; multiple QR flights still cancelled Mar 11-12
    { flightNo:"QR1003",airline:"Qatar Airways", aircraft:"B787-9",  icaoCallsign:"QTR1003",freq:"Daily",      scheduledDep:"05:20 +04", scheduledArr:"05:35 AST", faUrl:fa("QTR1003"),dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },
        "2026-02-27":{ status:"operated", dep:"05:21", arr:"05:37 AST", dur:"1h 16m" },
        "2026-03-01":{ status:"cancelled" }, "2026-03-02":{ status:"cancelled" }, "2026-03-03":{ status:"cancelled" },
        "2026-03-04":{ status:"cancelled" }, "2026-03-05":{ status:"cancelled" }, "2026-03-06":{ status:"cancelled" },
        "2026-03-07":{ status:"cancelled" }, "2026-03-08":{ status:"cancelled" }, "2026-03-09":{ status:"cancelled" },
        "2026-03-10":{ status:"cancelled" }, "2026-03-11":{ status:"cancelled" },
        "2026-03-12":{ status:"cancelled", note:"Still cancelled per FlightAware Mar 12 check" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"QR1007",airline:"Qatar Airways", aircraft:"A350-900", icaoCallsign:"QTR1007",freq:"Daily",      scheduledDep:"11:55 +04", scheduledArr:"12:10 AST", faUrl:fa("QTR1007"),dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"cancelled" },"2026-03-07":{ status:"cancelled" },"2026-03-08":{ status:"cancelled" },"2026-03-09":{ status:"cancelled" },"2026-03-10":{ status:"cancelled" },
        "2026-03-11":{ status:"cancelled" },
        "2026-03-12":{ status:"cancelled" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"cancelled" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"QR1023",airline:"Qatar Airways", aircraft:"A350-900", icaoCallsign:"QTR1023",freq:"Daily",      scheduledDep:"13:10 +04", scheduledArr:"13:25 AST", faUrl:fa("QTR1023"),dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },"2026-02-27":{ status:"unknown" },
        "2026-03-01":{ status:"unknown" },"2026-03-02":{ status:"unknown" },"2026-03-03":{ status:"unknown" },"2026-03-04":{ status:"unknown" },"2026-03-05":{ status:"cancelled" },
        "2026-03-06":{ status:"cancelled" },"2026-03-07":{ status:"cancelled" },"2026-03-08":{ status:"cancelled" },"2026-03-09":{ status:"cancelled" },"2026-03-10":{ status:"cancelled" },
        "2026-03-11":{ status:"cancelled" },
        "2026-03-12":{ status:"cancelled" },
        "2026-03-13":{ status:"cancelled" },
        "2026-03-14":{ status:"cancelled" }, "2026-03-15":{ status:"cancelled" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"cancelled" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"FZ5",   airline:"flydubai",   aircraft:"B737 MAX 8", icaoCallsign:"FDB5",   freq:"Daily",      scheduledDep:"19:45 +04", scheduledArr:"20:00 AST", faUrl:fa("FDB5"),   dataSource:VFD,
      days:{
        "2026-02-26":{ status:"unknown" },
        "2026-02-27":{ status:"operated", dep:"19:39", arr:"19:45 AST", dur:"1h 06m" },
        "2026-03-01":{ status:"cancelled" }, "2026-03-02":{ status:"cancelled" }, "2026-03-03":{ status:"cancelled" },
        "2026-03-04":{ status:"cancelled" }, "2026-03-05":{ status:"cancelled" }, "2026-03-06":{ status:"cancelled" },
        "2026-03-07":{ status:"cancelled" }, "2026-03-08":{ status:"cancelled" }, "2026-03-09":{ status:"unknown" },
        "2026-03-10":{ status:"operated", dep:"19:55", arr:"19:50 AST", dur:"0h 55m" },
        "2026-03-11":{ status:"operated", dep:"19:55", arr:"19:50 AST", dur:"0h 55m" },
        "2026-03-12":{ status:"unknown" },
        "2026-03-13":{ status:"unknown" },
        "2026-03-14":{ status:"unknown" }, "2026-03-15":{ status:"unknown" }, "2026-03-16":{ status:"unknown" },
        "2026-03-17":{ status:"unknown" },
        "2026-03-18":{ status:"scheduled" },
      }},
    { flightNo:"EK871", airline:"Emirates",   aircraft:"B737-800",   icaoCallsign:"UAE871", freq:"Daily",      scheduledDep:"10:00 +04", scheduledArr:"10:00 AST", faUrl:fa("UAE871"), dataSource:EST,
      days: ekDays("10:00","10:00 AST","1h 10m") },
  ],
};

// ── SOCIAL PROOF COUNTERS ─────────────────────────────────────────────────────
function seededRand(seed: number, min: number, max: number): number {
  const x = Math.sin(seed + 1.5) * 10000;
  return min + Math.floor((x - Math.floor(x)) * (max - min + 1));
}

// ── DATE RANGE ────────────────────────────────────────────────────────────────
function getDateRange(): string[] {
  const days: string[] = [];
  const start = new Date("2026-03-07");
  const end   = new Date("2026-03-18");
  for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1))
    days.push(new Date(d).toISOString().split("T")[0]);
  return days;
}
const DAYS = getDateRange();
const TODAY = "2026-03-18";

function dayData(flight: Flight, date: string): DayEntry {
  return flight.days?.[date] ?? { status: "unknown" };
}

function successRate(flight: Flight): number | null {
  const past = DAYS.filter((d) => d <= TODAY);
  const known = past.filter((d) => !["unknown", "estimated"].includes(dayData(flight, d).status));
  if (!known.length) return null;
  const operated = known.filter((d) => dayData(flight, d).status === "operated").length;
  return Math.round((operated / known.length) * 100);
}

function bestFlight(list: Flight[]): Flight | null {
  let best: Flight | null = null;
  let bestSr = -1;
  for (const f of list) {
    const today = dayData(f, TODAY).status;
    if (!["scheduled", "operated", "delayed"].includes(today)) continue;
    const sr = successRate(f) ?? 0;
    if (sr > bestSr) { bestSr = sr; best = f; }
  }
  return best;
}

// ── AGENTIC API LOOP ──────────────────────────────────────────────────────────
interface ContentBlock { type: string; text?: string; id?: string; }
interface ApiMessage { role: "user" | "assistant"; content: string | ContentBlock[]; }

async function callWithTools(messages: ApiMessage[], system: string, maxIter = 8): Promise<string> {
  const apiKey = import.meta.env.VITE_ANTHROPIC_API_KEY as string | undefined;
  if (!apiKey || apiKey === "your-api-key-here") {
    throw new Error("No Anthropic API key. Add VITE_ANTHROPIC_API_KEY=sk-ant-... to .env and restart.");
  }

  let msgs: ApiMessage[] = [...messages];

  for (let i = 0; i < maxIter; i++) {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-allow-browser": "true",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-5",
        max_tokens: 4000,
        system,
        tools: [{ type: "web_search_20250305", name: "web_search" }],
        messages: msgs,
      }),
    });

    if (!res.ok) throw new Error(`API ${res.status}: ${await res.text()}`);

    const data = await res.json() as { content: ContentBlock[]; stop_reason: string };
    const { content, stop_reason } = data;
    msgs.push({ role: "assistant", content });

    if (stop_reason === "end_turn" || stop_reason === "stop_sequence")
      return content.filter((b) => b.type === "text").map((b) => b.text ?? "").join("\n");

    if (stop_reason === "tool_use") {
      const toolBlocks = content.filter((b) => b.type === "tool_use");
      if (!toolBlocks.length) break;
      msgs.push({ role: "user", content: toolBlocks.map((b) => ({ type: "tool_result", tool_use_id: b.id, content: "Search completed." })) as unknown as ContentBlock[] });
      continue;
    }

    const text = content.filter((b) => b.type === "text").map((b) => b.text ?? "").join("\n");
    if (text) return text;
    break;
  }
  throw new Error("Max iterations reached");
}

// ── LOCAL CHAT (no API key needed) ───────────────────────────────────────────
function localChat(question: string, flights: Flight[] | null, from: string, to: string): string {
  const q = question.toLowerCase();
  if (!flights || !flights.length)
    return `No data loaded for ${from}→${to} yet. Select a route and the data will load automatically.`;

  const todayStatuses = flights.map((f) => ({
    f,
    day: dayData(f, TODAY),
    rate: successRate(f) ?? 0,
  }));
  const operating = todayStatuses.filter((x) => ["operated", "scheduled"].includes(x.day.status));
  const cancelled = todayStatuses.filter((x) => x.day.status === "cancelled");

  if (q.includes("today") || q.includes("operating") || q.includes("flew") || q.includes("running")) {
    if (operating.length) {
      const lines = operating.map((x) => `• ${x.f.flightNo} (${x.f.airline}): ${x.day.status.toUpperCase()}${x.day.dep ? ` — dep ${x.day.dep}` : ""}`).join("\n");
      return `${operating.length} flight(s) operating ${from}→${to} today (Mar 10):\n\n${lines}${cancelled.length ? `\n\n${cancelled.length} cancelled: ${cancelled.map((x) => x.f.flightNo).join(", ")}` : ""}`;
    }
    return `No confirmed operations on ${from}→${to} today. ${cancelled.length} cancellation(s) recorded.`;
  }

  if (q.includes("reliab") || q.includes("best") || q.includes("most reliable")) {
    const sorted = [...todayStatuses].sort((a, b) => b.rate - a.rate);
    const lines = sorted.slice(0, 3).map((x) => `• ${x.f.flightNo} (${x.f.airline}): ${x.rate}% success rate`).join("\n");
    return `Reliability ranking for ${from}→${to}:\n\n${lines}\n\n${sorted[0].f.flightNo} (${sorted[0].f.airline}) has the highest success rate over Feb 26–Mar 12.`;
  }

  if (q.includes("emirates") || (q.includes("ek") && q.length < 10)) {
    const ekFlights = flights.filter((f) => f.airline === "Emirates");
    if (!ekFlights.length) return `No Emirates flights tracked on ${from}→${to}.`;
    const lines = ekFlights.map((f) => {
      const d = dayData(f, TODAY);
      return `• ${f.flightNo}: today = ${d.status.toUpperCase()}${d.dep ? ` (dep ${d.dep})` : ""}`;
    });
    return `Emirates on ${from}→${to}:\n\n${lines.join("\n")}\n\nEmirates fully resumed operations Mar 8, 2026 after the UAE airspace suspension (Feb 28 – Mar 7).`;
  }

  if (q.includes("feb 28") || q.includes("feb28") || q.includes("crisis") || q.includes("closure") || q.includes("escat") || q.includes("happened")) {
    return `Feb 28, 2026 — UAE airspace ESCAT closure:\n\n• UAE airspace partially closed due to regional conflict\n• 12,300+ cancellations across Gulf airports\n• Emirates suspended ALL flights until 23:59 Mar 7\n• flydubai suspended most routes (limited resumption Mar 5)\n• Air India, IndiGo, British Airways suspended UAE services\n• Emirates fully resumed Mar 8, 2026\n\nThe closure caused 8+ days of disruption across all DXB routes.`;
  }

  if (q.includes("alternat") || q.includes("via") || q.includes("connect")) {
    return `Alternative routing options from Dubai:\n\n• Via Abu Dhabi (AUH) — Etihad Airways operates similar routes\n• Via Doha (DOH) — Qatar Airways connections (note: QR also affected)\n• Via Muscat (MCT) — Oman Air was largely unaffected\n\nCheck flightaware.com for live alternate itineraries.`;
  }

  return `${from}→${to} summary (Mar 10, 2026):\n\n• ${flights.length} flight(s) tracked\n• Today: ${operating.length} operating, ${cancelled.length} cancelled\n• Emirates resumed Mar 8 after UAE airspace crisis (Feb 28 – Mar 7)\n\nAsk me about specific flights, reliability comparisons, or what happened during the crisis.`;
}

// ── JSON EXTRACTION ───────────────────────────────────────────────────────────
interface ParsedResponse { flights: Flight[]; summary?: string; }

function extractJSON(text: string): ParsedResponse {
  let start = -1, depth = 0, inStr = false, escape = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (escape)     { escape = false; continue; }
    if (c === "\\") { escape = true;  continue; }
    if (c === '"')  { inStr = !inStr; continue; }
    if (inStr)      continue;
    if (c === "{")  { if (depth === 0) start = i; depth++; }
    else if (c === "}") {
      depth--;
      if (depth === 0 && start !== -1) {
        const candidate = text.slice(start, i + 1);
        if (candidate.includes('"flights"')) {
          try { return JSON.parse(candidate) as ParsedResponse; } catch { /* try next */ }
        }
        start = -1;
      }
    }
  }
  throw new Error("No valid JSON with 'flights' key found");
}

// ── THEME ─────────────────────────────────────────────────────────────────────
interface Theme {
  bg: string; panel: string; surface: string; border: string;
  text1: string; text2: string; text3: string;
  accent: string; accentDim: string; accentBg: string;
  success: string; successBg: string;
  danger: string; dangerBg: string;
  warn: string; warnBg: string;
  selectBg: string; inputBg: string;
  scrollbar: string; shadow: string;
  isDark: boolean;
}

const DARK: Theme = {
  bg: "#06060F", panel: "#0C0C20", surface: "#101028", border: "rgba(255,140,0,0.13)",
  text1: "#F0EDE8", text2: "#9896B2", text3: "#55536A",
  accent: "#FF8C00", accentDim: "rgba(255,140,0,0.55)", accentBg: "rgba(255,140,0,0.1)",
  success: "#00E87A", successBg: "rgba(0,232,122,0.08)",
  danger: "#FF4444", dangerBg: "rgba(255,68,68,0.08)",
  warn: "#FFAA00", warnBg: "rgba(255,170,0,0.08)",
  selectBg: "rgba(10,10,26,0.97)", inputBg: "rgba(255,255,255,0.03)",
  scrollbar: "rgba(255,140,0,0.25)", shadow: "0 8px 40px rgba(0,0,0,0.6)",
  isDark: true,
};

const LIGHT: Theme = {
  bg: "#EEECE7", panel: "#FFFFFF", surface: "#F0EEE9", border: "rgba(0,0,0,0.12)",
  text1: "#111827", text2: "#374151", text3: "#6B7280",
  accent: "#B45309", accentDim: "rgba(180,83,9,0.6)", accentBg: "rgba(180,83,9,0.08)",
  success: "#166534", successBg: "rgba(22,101,52,0.1)",
  danger: "#991B1B", dangerBg: "rgba(153,27,27,0.09)",
  warn: "#92400E", warnBg: "rgba(146,64,14,0.09)",
  selectBg: "#FFFFFF", inputBg: "rgba(0,0,0,0.05)",
  scrollbar: "rgba(180,83,9,0.3)", shadow: "0 4px 24px rgba(0,0,0,0.12)",
  isDark: false,
};

const ThemeCtx = createContext<Theme>(DARK);
const useT = () => useContext(ThemeCtx);
function ss(status: FlightStatus, isDark: boolean): StatusStyle {
  return (isDark ? STATUS_STYLE : STATUS_STYLE_LIGHT)[status] ?? (isDark ? STATUS_STYLE : STATUS_STYLE_LIGHT).unknown;
}

// ── COMPONENTS ────────────────────────────────────────────────────────────────
function AirportSelect({ label, value, onChange, options }: {
  label: string; value: string; onChange: (v: string) => void; options: Airport[];
}) {
  const T = useT();
  const arrowColor = encodeURIComponent(T.accent);
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontFamily: "'Space Mono',monospace", fontSize: 11, color: T.accent, letterSpacing: "0.15em", marginBottom: 7, fontWeight: 700 }}>{label}</div>
      <select value={value} onChange={(e) => onChange(e.target.value)} style={{
        width: "100%", padding: "11px 36px 11px 14px",
        /* Use backgroundColor NOT background shorthand — shorthand resets backgroundRepeat causing arrow to tile */
        backgroundColor: T.selectBg, border: `1.5px solid ${T.border}`,
        borderRadius: 7, color: T.text1, fontFamily: "'Space Mono',monospace", fontSize: 12,
        outline: "none", cursor: "pointer", appearance: "none",
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M0 0l5 6 5-6z' fill='${arrowColor}'/%3E%3C/svg%3E")`,
        backgroundRepeat: "no-repeat", backgroundPosition: "right 13px center",
        boxShadow: T.isDark ? "inset 0 1px 0 rgba(255,255,255,0.03)" : "0 1px 3px rgba(0,0,0,0.08)",
        transition: "border-color 0.15s",
      }}>
        <option value="">— Select airport —</option>
        {options.map((a) => (
          <option key={a.code} value={a.code}>[{a.code}] {a.city} — {a.country}</option>
        ))}
      </select>
    </div>
  );
}

function BookingModal({ flight, from, to, onClose }: { flight: Flight; from: string; to: string; onClose: () => void }) {
  const T = useT();
  const [copied, setCopied] = useState(false);

  const airlineHomepage: Record<string, string> = {
    "Emirates":           "https://www.emirates.com/ae/english/",
    "flydubai":           "https://www.flydubai.com/en/",
    "Air India":          "https://www.airindia.com/",
    "IndiGo":             "https://www.goindigo.in/",
    "SpiceJet":           "https://www.spicejet.com/",
    "British Airways":    "https://www.britishairways.com/en-ae/",
    "Lufthansa":          "https://www.lufthansa.com/de/en/",
    "Air France":         "https://www.airfrance.com/",
    "Singapore Airlines": "https://www.singaporeair.com/",
    "Qatar Airways":      "https://www.qatarairways.com/en/",
    "Oman Air":           "https://www.omanair.com/",
  };

  const fromAirport = from;
  const toAirport   = to;
  const dateLabel   = "10 March 2026";
  const details     = `Flight: ${flight.flightNo} (${flight.airline})\nFrom: ${fromAirport}\nTo: ${toAirport}\nDate: ${dateLabel}\nDeparture: ${flight.scheduledDep ?? "—"}\nArrival: ${flight.scheduledArr ?? "—"}\nAircraft: ${flight.aircraft ?? "—"}\nPassengers: 1 Adult\nClass: Economy`;

  const copy = () => {
    navigator.clipboard.writeText(details).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); });
  };

  const airline = flight.airline;
  const bookUrl = airlineHomepage[airline] ?? `https://www.google.com/travel/flights/search?q=Flights+from+${from}+to+${to}+on+March+10+2026`;

  const isMob = window.innerWidth < 768;
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.72)", zIndex: 9999, display: "flex", alignItems: isMob ? "flex-end" : "center", justifyContent: "center", padding: isMob ? 0 : 20 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: T.panel, border: `1.5px solid ${T.border}`, borderRadius: isMob ? "16px 16px 0 0" : 14, width: "100%", maxWidth: isMob ? "100%" : 480, boxShadow: T.shadow, fontFamily: "'Space Mono',monospace", overflow: "hidden", maxHeight: isMob ? "90vh" : "auto", overflowY: isMob ? "auto" : "visible" }}>

        {/* Header */}
        <div style={{ padding: "18px 22px", background: T.surface, borderBottom: `1px solid ${T.border}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ fontSize: 11, color: T.accent, letterSpacing: "0.12em", marginBottom: 4, fontWeight: 700 }}>BOOK FLIGHT</div>
            <div style={{ fontSize: 17, fontWeight: 700, color: T.text1 }}>{flight.flightNo} <span style={{ color: AIRLINE_COLOR[airline] ?? T.text2, fontSize: 14, fontWeight: 400 }}>{airline}</span></div>
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: T.text3, fontSize: 20, cursor: "pointer", padding: "4px 8px", borderRadius: 6 }}>✕</button>
        </div>

        {/* Route card */}
        <div style={{ padding: "20px 22px", borderBottom: `1px solid ${T.border}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 16 }}>
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: 28, fontWeight: 700, color: T.text1 }}>{from}</div>
              <div style={{ fontSize: 11, color: T.text2 }}>{flight.scheduledDep ?? "—"}</div>
            </div>
            <div style={{ flex: 1, textAlign: "center" }}>
              <div style={{ fontSize: 10, color: T.text3, marginBottom: 4 }}>✈ {flight.aircraft ?? ""}</div>
              <div style={{ height: 1, background: T.border, position: "relative" }}>
                <span style={{ position: "absolute", left: "50%", top: -7, transform: "translateX(-50%)", color: T.accent, fontSize: 14 }}>✈</span>
              </div>
            </div>
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: 28, fontWeight: 700, color: T.text1 }}>{to}</div>
              <div style={{ fontSize: 11, color: T.text2 }}>{flight.scheduledArr ?? "—"}</div>
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            {[["Date", dateLabel], ["Passengers", "1 Adult"], ["Class", "Economy"], ["Frequency", flight.freq ?? "Daily"]].map(([k, v]) => (
              <div key={k} style={{ background: T.surface, borderRadius: 8, padding: "10px 12px" }}>
                <div style={{ fontSize: 10, color: T.text3, marginBottom: 3, letterSpacing: "0.08em" }}>{k.toUpperCase()}</div>
                <div style={{ fontSize: 12, color: T.text1, fontWeight: 700 }}>{v}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Instructions */}
        <div style={{ padding: "16px 22px", borderBottom: `1px solid ${T.border}`, background: T.accentBg }}>
          <div style={{ fontSize: 10, color: T.accent, letterSpacing: "0.1em", marginBottom: 8, fontWeight: 700 }}>HOW TO BOOK</div>
          <ol style={{ margin: 0, paddingLeft: 16, color: T.text2, fontSize: 11, lineHeight: 2 }}>
            <li>Click <strong style={{ color: T.text1 }}>Open {airline} →</strong> below</li>
            <li>Enter <strong style={{ color: T.text1 }}>{from}</strong> as departure airport</li>
            <li>Enter <strong style={{ color: T.text1 }}>{to}</strong> as arrival airport</li>
            <li>Select date <strong style={{ color: T.text1 }}>{dateLabel}</strong></li>
            <li>Search and select flight <strong style={{ color: T.text1 }}>{flight.flightNo}</strong></li>
          </ol>
        </div>

        {/* Actions */}
        <div style={{ padding: "16px 22px", display: "flex", gap: 10 }}>
          <button onClick={copy} style={{ flex: 1, padding: "11px 0", background: T.surface, border: `1px solid ${T.border}`, borderRadius: 8, color: copied ? T.success : T.text2, fontFamily: "'Space Mono',monospace", fontSize: 11, cursor: "pointer", transition: "all 0.15s", fontWeight: 700 }}>
            {copied ? "✓ COPIED!" : "⊟ COPY DETAILS"}
          </button>
          <a href={bookUrl} target="_blank" rel="noopener noreferrer" style={{ flex: 2, padding: "11px 0", background: AIRLINE_COLOR[airline] ?? T.accent, color: "#fff", borderRadius: 8, fontFamily: "'Space Mono',monospace", fontSize: 12, fontWeight: 700, textDecoration: "none", textAlign: "center", display: "flex", alignItems: "center", justifyContent: "center", gap: 7, letterSpacing: "0.06em" }}>
            ✈ OPEN {airline.toUpperCase()} →
          </a>
        </div>
      </div>
    </div>
  );
}

function StatusChip({ status }: { status: FlightStatus }) {
  const T = useT();
  const s = ss(status, T.isDark);
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 8px", background: s.bg, border: `1px solid ${s.color}55`, borderRadius: 5, color: s.color, fontFamily: "'Space Mono',monospace", fontSize: 10, fontWeight: 700, whiteSpace: "nowrap", letterSpacing: "0.02em" }}>
      {s.icon} {s.label}
    </span>
  );
}

function DayDot({ data, isToday }: { data: DayEntry; isToday: boolean }) {
  const T = useT();
  const s = ss(data?.status, T.isDark);
  const tip = [(data?.status ?? "?").toUpperCase(), data?.dep ? `dep ${data.dep}` : null, data?.dur, data?.note].filter(Boolean).join(" · ");
  return (
    <div title={tip} style={{ width: 28, height: 28, borderRadius: 5, background: s.bg, border: `1px solid ${s.color}${isToday ? "cc" : "40"}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, color: s.color, cursor: "default", outline: isToday ? `2px solid ${s.color}` : "none", outlineOffset: 2, transition: "transform 0.1s" }}>
      {s.icon}
    </div>
  );
}

function StatusLegend() {
  const T = useT();
  return (
    <div style={{ display: "flex", gap: 18, flexWrap: "wrap", alignItems: "center" }}>
      {(Object.keys(STATUS_STYLE) as FlightStatus[]).map((k) => {
        const v = ss(k, T.isDark);
        return (
          <div key={k} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: 13, color: v.color }}>{v.icon}</span>
            <span style={{ fontSize: 11, color: T.text2 }}>{v.label}</span>
          </div>
        );
      })}
    </div>
  );
}

function CrisisBanner() {
  const T = useT();
  const [open, setOpen] = useState(false);
  const events = [
    { date: "Feb 26–27", label: "Normal ops",          ok: true  as true | false | null },
    { date: "Feb 28",    label: "ESCAT closure opens", ok: false as true | false | null },
    { date: "Mar 1–4",   label: "Total suspension",    ok: false as true | false | null },
    { date: "Mar 5",     label: "flydubai partial",    ok: null  as true | false | null },
    { date: "Mar 6",     label: "IndiGo resumes",      ok: null  as true | false | null },
    { date: "Mar 7",     label: "EK suspended 23:59",  ok: false as true | false | null },
    { date: "Mar 8",     label: "Emirates full resume", ok: true  as true | false | null },
    { date: "Mar 9–10",  label: "Near-normal ops",     ok: true  as true | false | null },
  ];
  const airlines = [
    { code: "EK", name: "Emirates",  status: "RESUMED",   ok: true  as true | false | null },
    { code: "FZ", name: "flydubai",  status: "LIMITED",   ok: null  as true | false | null },
    { code: "AI", name: "Air India", status: "RESUMING",  ok: null  as true | false | null },
    { code: "6E", name: "IndiGo",    status: "RESUMED",   ok: true  as true | false | null },
    { code: "BA", name: "Brit. Air", status: "RESUMING",  ok: null  as true | false | null },
  ];
  const dividerColor = T.isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.07)";
  return (
    <div style={{ background: T.successBg, border: `1px solid ${T.success}22`, borderRadius: 8, marginBottom: 22, overflow: "hidden" }}>
      <div onClick={() => setOpen(!open)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "11px 18px", cursor: "pointer", gap: 12, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
          <div style={{ width: 8, height: 8, borderRadius: "50%", background: T.success, flexShrink: 0, animation: "pulse 2s infinite" }} />
          <div>
            <span style={{ fontSize: 11, color: T.success, letterSpacing: "0.12em", fontWeight: 700 }}>UAE AIRSPACE: OPEN</span>
            <span style={{ fontSize: 12, color: T.text2, marginLeft: 14 }}>Fully resumed Mar 8 after 8-day ESCAT closure · 12,300+ cancellations total</span>
          </div>
        </div>
        <div className="mobile-hide" style={{ display: "flex", alignItems: "center", gap: 16 }}>
          {airlines.map((a) => (
            <div key={a.code} style={{ textAlign: "center" }} title={a.name}>
              <div style={{ fontSize: 11, color: a.ok === true ? T.success : a.ok === null ? T.accent : T.danger, fontWeight: 700, letterSpacing: "0.05em" }}>{a.code}</div>
              <div style={{ fontSize: 10, color: T.text3 }}>{a.status}</div>
            </div>
          ))}
          <div style={{ fontSize: 11, color: T.text3, paddingLeft: 12, borderLeft: `1px solid ${dividerColor}` }}>{open ? "▲" : "▼"} TIMELINE</div>
        </div>
      </div>
      {open && (
        <div style={{ padding: "0 18px 16px", borderTop: `1px solid ${dividerColor}` }}>
          <div style={{ display: "flex", gap: 0, paddingTop: 14, overflowX: "auto", paddingBottom: 4 }}>
            {events.map((e, i) => (
              <div key={i} style={{ flex: "0 0 auto", minWidth: 118, padding: "0 12px", borderLeft: i > 0 ? `1px solid ${dividerColor}` : undefined }}>
                <div style={{ width: 9, height: 9, borderRadius: "50%", background: e.ok === true ? T.success : e.ok === null ? T.accent : T.danger, marginBottom: 7 }} />
                <div style={{ fontSize: 11, color: T.accent, marginBottom: 4, letterSpacing: "0.06em", fontWeight: 700 }}>{e.date}</div>
                <div style={{ fontSize: 12, color: e.ok === true ? T.success : e.ok === null ? T.accent : T.danger, lineHeight: 1.5 }}>{e.label}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function LoadingBar({ step }: { step: number }) {
  const T = useT();
  const steps = ["Searching flights…", "Fetching FlightAware data…", "Parsing history…", "Building timeline…"];
  return (
    <div style={{ padding: "72px 24px", display: "flex", flexDirection: "column", alignItems: "center", gap: 20 }}>
      <div style={{ width: 52, height: 52, border: `3px solid ${T.accentBg}`, borderTop: `3px solid ${T.accent}`, borderRadius: "50%", animation: "spin 1s linear infinite" }} />
      <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 22, color: T.accent, letterSpacing: "0.14em" }}>{steps[Math.min(step, steps.length - 1)]}</div>
      <div style={{ width: 300, height: 4, background: T.inputBg, borderRadius: 2, overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${((step + 1) / steps.length) * 100}%`, background: T.accent, borderRadius: 2, transition: "width 0.5s ease" }} />
      </div>
      <div style={{ fontSize: 12, color: T.text3, textAlign: "center" }}>Searching FlightAware · This takes ~10–20 seconds</div>
    </div>
  );
}

// ── FLIP BOARD COUNTER (airport departure board style) ────────────────────────
function FlipDigit({ char, delay = 0 }: { char: string; delay?: number }) {
  const CHARS = "0123456789";
  const [display, setDisplay] = useState(() => CHARS[Math.floor(Math.random() * 10)]);

  useEffect(() => {
    const steps = 10 + Math.floor(Math.random() * 8);
    let count = 0;
    const t = setTimeout(() => {
      const iv = setInterval(() => {
        count++;
        if (count >= steps) { setDisplay(char); clearInterval(iv); }
        else setDisplay(CHARS[Math.floor(Math.random() * 10)]);
      }, 110);
      return () => clearInterval(iv);
    }, delay);
    return () => clearTimeout(t);
  }, [char, delay]);

  return (
    <div style={{ width: 24, height: 34, background: "#050e18", border: "1px solid rgba(0,232,122,0.25)", borderRadius: 4, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'Space Mono',monospace", fontSize: 18, fontWeight: 700, color: "#00E87A", position: "relative", overflow: "hidden", flexShrink: 0 }}>
      <span style={{ position: "relative", zIndex: 2 }}>{display}</span>
      <div style={{ position: "absolute", top: "50%", left: 0, right: 0, height: 1, background: "rgba(0,232,122,0.2)", zIndex: 1 }} />
    </div>
  );
}

function FlipCounter({ value, label = "VISITORS" }: { value: number; label?: string }) {
  // 4 digits until 9999, naturally grows to 5+ beyond that — no leading-zero padding
  const digits = String(value).padStart(4, "0").split("");
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, padding: "6px 11px", background: "#020b12", border: "1px solid rgba(0,232,122,0.2)", borderRadius: 7, boxShadow: "inset 0 0 14px rgba(0,232,122,0.05)" }}>
      <div style={{ fontSize: 8, color: "rgba(0,232,122,0.5)", letterSpacing: "0.2em", fontFamily: "'Space Mono',monospace", whiteSpace: "nowrap" }}>{label}</div>
      <div style={{ display: "flex", gap: 3 }}>
        {digits.map((d, i) => <FlipDigit key={`${value}-${i}`} char={d} delay={i * 90} />)}
      </div>
    </div>
  );
}

// Module-level flag — resets on every real page load, stays true within same JS execution
// This blocks React StrictMode's second initializer call without blocking real refreshes
let _visitorInitDone = false;

function getIncrementalVisitors(): number {
  try {
    const VKEY = "skydeck_pax_v4";
    const RKEY = "skydeck_ref_v4";

    // Seed on first ever visit, or reset if below minimum
    const MIN_COUNT = 15303;
    const stored = parseInt(localStorage.getItem(VKEY) ?? "0", 10);
    if (!localStorage.getItem(VKEY) || stored < MIN_COUNT) {
      localStorage.setItem(VKEY, String(MIN_COUNT));
      localStorage.setItem(RKEY, "0");
    }

    const count = parseInt(localStorage.getItem(VKEY) ?? "15303", 10);

    // StrictMode guard — only run increment logic once per real page load
    if (_visitorInitDone) return count;
    _visitorInitDone = true;

    const refreshes = parseInt(localStorage.getItem(RKEY) ?? "0", 10) + 1;
    localStorage.setItem(RKEY, String(refreshes));

    if (refreshes % 4 === 0) {
      const n = count + 1;
      localStorage.setItem(VKEY, String(n));
      return n;
    }
    return count;
  } catch { return 1025; }
}

// ── MAIN APP ──────────────────────────────────────────────────────────────────
export default function App() {
  const initP   = new URLSearchParams(window.location.search);
  const initFrom = initP.get("from")?.toUpperCase() ?? "";
  const initTo   = initP.get("to")?.toUpperCase()   ?? "";

  const [themeMode,   setThemeMode]   = useState<"dark" | "light">("dark");
  const T = themeMode === "dark" ? DARK : LIGHT;

  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  useEffect(() => {
    const handler = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  }, []);

  // Visitors — increments by 1 every 20 seconds
  const [visitors, setVisitors] = useState<number>(getIncrementalVisitors);
  useEffect(() => {
    const iv = setInterval(() => {
      setVisitors(v => {
        const n = v + 1;
        try { localStorage.setItem("skydeck_pax_v4", String(n)); } catch {}
        return n;
      });
    }, 20000);
    return () => clearInterval(iv);
  }, []);

  const [from,        setFrom]        = useState(AIRPORTS.some((a) => a.code === initFrom) ? initFrom : "");
  const [to,          setTo]          = useState(AIRPORTS.some((a) => a.code === initTo)   ? initTo   : "");

  // Route viewers — fresh random when route changes, drifts ±3 every 30s
  const [routeViewers, setRouteViewers] = useState<number>(0);
  useEffect(() => {
    if (!from || !to) { setRouteViewers(0); return; }
    setRouteViewers(Math.floor(Math.random() * 27) + 8);   // 8–34 on route load
    const id = setInterval(() => {
      setRouteViewers(prev => Math.max(4, prev + Math.floor(Math.random() * 7) - 3));
    }, 30000);
    return () => clearInterval(id);
  }, [from, to]);
  const [loadStep,    setLoadStep]    = useState(-1);
  const [error,       setError]       = useState<string | null>(null);
  const [flights,     setFlights]     = useState<Flight[] | null>(null);
  const [summary,     setSummary]     = useState("");
  const [expanded,    setExpanded]    = useState<number | null>(null);
  const [sortDir,     setSortDir]     = useState<"desc" | "asc">("desc");
  const [filterAl,    setFilterAl]    = useState<string | null>(null);
  const [expandAll,   setExpandAll]   = useState(false);
  const [toast,       setToast]       = useState<string | null>(null);
  const [bookFlight,  setBookFlight]  = useState<Flight | null>(null);
  const [chat,        setChat]        = useState<ChatMessage[]>([{
    role: "assistant",
    content: "Select a route and click FETCH DATA.\n\nI'll search FlightAware for every flight on that route and show real 15-day history, color-coded by status.\n\nOr ask me anything about the UAE airspace crisis, DXB operations, or Emirates flight status.",
    ts: Date.now(),
  }]);
  const [chatIn,      setChatIn]      = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [menuOpen,    setMenuOpen]    = useState(false);
  const chatRef      = useRef<HTMLDivElement>(null);
  const chatBodyRef  = useRef<HTMLDivElement>(null);
  const toastRef     = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Always scroll to bottom when chat messages change
  useEffect(() => {
    const el = chatBodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastRef.current) clearTimeout(toastRef.current);
    toastRef.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const shareRoute = useCallback(() => {
    const url = `${window.location.origin}${window.location.pathname}?from=${from}&to=${to}`;
    navigator.clipboard.writeText(url)
      .then(() => showToast("🔗 Link copied — share it!"))
      .catch(() => showToast(`Share: ?from=${from}&to=${to}`));
  }, [from, to, showToast]);

  // Auto-load verified data immediately when route changes
  useEffect(() => {
    if (!from || !to) { setFlights(null); setSummary(""); setError(null); return; }
    const key = `${from}-${to}`;
    const rev = `${to}-${from}`;
    const v = VERIFIED_FLIGHTS[key] ?? VERIFIED_FLIGHTS[rev] ?? null;
    if (v) {
      setFlights(v);
      setSummary("Verified FlightAware data — click FETCH LIVE DATA to enrich with AI search.");
      setChat([{ role: "assistant", content: `✓ Verified data loaded for ${from} → ${to}\n\n${v.length} flights with 15-day history. Click FETCH LIVE DATA to search for additional flights.\n\nYou can also ask me questions about this route.`, ts: Date.now() }]);
      setFilterAl(null); setExpanded(null); setExpandAll(false); setError(null);
    } else {
      setFlights(null); setSummary(""); setError(null);
      setFilterAl(null); setExpanded(null); setExpandAll(false);
    }
  }, [from, to]); // eslint-disable-line react-hooks/exhaustive-deps

  // Derived: sorted + filtered display list
  const displayFlights = useMemo(() => {
    if (!flights) return [];
    let arr = filterAl ? flights.filter((f) => f.airline === filterAl) : [...flights];
    arr.sort((a, b) => {
      const sa = successRate(a) ?? -1;
      const sb = successRate(b) ?? -1;
      return sortDir === "desc" ? sb - sa : sa - sb;
    });
    return arr;
  }, [flights, filterAl, sortDir]);

  const airlines = useMemo(() => {
    if (!flights) return [] as string[];
    return [...new Set(flights.map((f) => f.airline))].sort();
  }, [flights]);

  const best = useMemo(() => flights ? bestFlight(flights) : null, [flights]);

  const fetchRoute = useCallback(async (f: string, t: string) => {
    if (f === t) return;
    setLoadStep(0); setError(null); setFlights(null); setSummary(""); setExpanded(null); setFilterAl(null); setExpandAll(false);

    const key      = `${f}-${t}`;
    const revKey   = `${t}-${f}`;
    const verified = VERIFIED_FLIGHTS[key] ?? VERIFIED_FLIGHTS[revKey] ?? null;

    const system = `You are a flight data analyst. Today is Tuesday March 10, 2026 (~13:00 UAE time).
TASK: Find ALL airlines/flights operating ${f}->${t}. Retrieve 15-day history Feb 26 to Mar 12 2026.
CRISIS CONTEXT:
- UAE airspace partially closed Feb 28 2026. 12,300+ cancellations.
- Emirates (EK): suspended ALL flights until 23:59 Mar 7. Fully resumed Mar 8.
- flydubai (FZ): resumed reduced schedule Mar 5 - select routes only.
- Air India / British Airways: suspended UAE services through Mar 7+.
${verified ? `VERIFIED DATA (ground truth):\n${JSON.stringify(verified, null, 2)}\nInclude exactly as-is. Search for ADDITIONAL flights.` : "Search FlightAware for flights on this route."}
Respond ONLY with JSON (no markdown):
{"route":"${f}-${t}","fetched_at":"2026-03-11","summary":"one sentence","flights":[{"flightNo":"EK502","airline":"Emirates","aircraft":"A350-900","icaoCallsign":"UAE502","freq":"Daily","scheduledDep":"13:15 +04","scheduledArr":"17:50 IST","faUrl":"https://www.flightaware.com/live/flight/UAE502","dataSource":"FlightAware","days":{"2026-02-26":{"status":"operated","dep":"13:24","arr":"17:51","dur":"2h 57m"},"2026-02-27":{"status":"operated"},"2026-03-01":{"status":"cancelled"},"2026-03-02":{"status":"cancelled"},"2026-03-03":{"status":"cancelled"},"2026-03-04":{"status":"cancelled"},"2026-03-05":{"status":"cancelled"},"2026-03-06":{"status":"operated"},"2026-03-07":{"status":"operated"},"2026-03-08":{"status":"operated"},"2026-03-09":{"status":"operated"},"2026-03-10":{"status":"scheduled"},"2026-03-11":{"status":"scheduled"},"2026-03-12":{"status":"scheduled"}}}]}
Status: "operated"|"scheduled"|"cancelled"|"delayed"|"estimated"|"unknown"`;

    const apiKey = import.meta.env.VITE_ANTHROPIC_API_KEY as string | undefined;
    const hasApiKey = apiKey && apiKey !== "your-api-key-here";

    if (!hasApiKey) {
      if (verified) {
        setFlights(verified);
        setSummary(`${verified.length} verified flight(s) on ${f}→${t}. Data sourced from FlightAware.`);
        setChat([{ role: "assistant", content: `✓ Data loaded for ${f} → ${t}\n\n${verified.length} verified flight(s) found. Click any row to expand day-by-day details.\n\nAsk me anything about this route.`, ts: Date.now() }]);
      } else {
        setChat([{ role: "assistant", content: `No verified data for ${f}→${t} in the local database.\n\nTry: DXB→BOM, DXB→MAA, DXB→COK, DXB→DEL, DXB→HYD, DXB→LHR, or other tracked routes.`, ts: Date.now() }]);
      }
      setLoadStep(-1);
      return;
    }

    try {
      setLoadStep(1);
      const text = await callWithTools(
        [{ role: "user", content: `Find all flights ${f}->${t}, 15-day history Feb 26–Mar 12 2026. Return JSON only.` }],
        system
      );
      setLoadStep(2);

      let parsed: ParsedResponse;
      try { parsed = extractJSON(text); }
      catch { parsed = JSON.parse(text.trim()) as ParsedResponse; }

      setLoadStep(3);
      if (verified) {
        const nos = new Set(verified.map((v) => v.flightNo));
        parsed.flights = [...verified, ...(parsed.flights ?? []).filter((fl) => !nos.has(fl.flightNo))];
      }
      if (!parsed.flights?.length) throw new Error("No flights returned");

      setFlights(parsed.flights);
      setSummary(parsed.summary ?? "");
      setChat([{ role: "assistant", content: `✓ Data loaded for ${f} → ${t}\n\n${parsed.summary ?? ""}\n\n${parsed.flights.length} flight(s) found. Click any row to expand day-by-day details.`, ts: Date.now() }]);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      if (verified) {
        setFlights(verified);
        setSummary("Showing verified FlightAware data for this route.");
        setChat([{ role: "assistant", content: `✓ Data loaded for ${f} → ${t}\n\n${verified.length} verified flight(s) found. Click any row to expand day-by-day details.`, ts: Date.now() }]);
        setError(null);
      } else {
        setError(`Fetch failed: ${msg}`);
        setChat([{ role: "assistant", content: `No data available for ${f}→${t}.\n\nTry DXB→BOM, DXB→COK, or DXB→MAA — these have verified FlightAware data.`, ts: Date.now() }]);
      }
    }
    setLoadStep(-1);
  }, []);

  const sendChat = async () => {
    if (!chatIn.trim() || chatLoading) return;
    const um: ChatMessage = { role: "user", content: chatIn, ts: Date.now() };
    const newMsgs = [...chat, um];
    setChat(newMsgs); setChatIn(""); setChatLoading(true);

    const ctx = flights
      ? `Route ${from}→${to}. Flights: ${flights.map((fl) => `${fl.flightNo}(${fl.airline}) today=${dayData(fl, TODAY).status}`).join(", ")}`
      : `No data for ${from}→${to} yet.`;

    const chatApiKey = import.meta.env.VITE_ANTHROPIC_API_KEY as string | undefined;
    const hasChatApiKey = chatApiKey && chatApiKey !== "your-api-key-here";

    if (!hasChatApiKey) {
      const answer = localChat(chatIn, flights, from, to);
      setChat([...newMsgs, { role: "assistant", content: answer, ts: Date.now() }]);
    } else {
      try {
        const text = await callWithTools(
          newMsgs.map((m) => ({ role: m.role, content: m.content })),
          `DXB flight analyst. Today March 13 2026. ${ctx}. Emirates resumed Mar 8. flydubai limited from Mar 5. Only verified facts; say "verify on FlightAware" when unsure.`
        );
        setChat([...newMsgs, { role: "assistant", content: text, ts: Date.now() }]);
      } catch (e: unknown) {
        const answer = localChat(chatIn, flights, from, to);
        setChat([...newMsgs, { role: "assistant", content: answer, ts: Date.now() }]);
      }
    }
    setChatLoading(false);
    setTimeout(() => chatRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
  };

  const isLoading = loadStep >= 0;
  const operatedToday = flights?.some((fl) => ["operated","scheduled"].includes(dayData(fl, TODAY).status)) ?? false;

  const chipHover = T.isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.05)";
  const rowHover  = T.isDark ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.025)";

  return (
    <ThemeCtx.Provider value={T}>
      {bookFlight && <BookingModal flight={bookFlight} from={from} to={to} onClose={() => setBookFlight(null)} />}
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Space+Mono:ital,wght@0,400;0,700;1,400&display=swap');
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: ${T.bg}; color: ${T.text1}; }
        select option { background: ${T.selectBg}; color: ${T.text1}; }
        @keyframes spin    { to { transform: rotate(360deg); } }
        @keyframes pulse   { 0%,100% { opacity:1; } 50% { opacity:0.35; } }
        @keyframes fadeUp  { from { opacity:0; transform:translateY(12px); } to { opacity:1; transform:translateY(0); } }
        @keyframes bounce  { 0%,80%,100%{transform:translateY(0);opacity:0.6} 40%{transform:translateY(-6px);opacity:1} }
        @keyframes toastIn { from{opacity:0;transform:translateX(-50%) translateY(10px)} to{opacity:1;transform:translateX(-50%) translateY(0)} }
        ::-webkit-scrollbar { width:5px; height:6px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background:${T.scrollbar}; border-radius:4px; }
        ::-webkit-scrollbar-thumb:hover { background:${T.accent}88; }
        /* Placeholder text — must match theme */
        ::placeholder { color:${T.text3}; opacity:1; }
        ::-webkit-input-placeholder { color:${T.text3}; }
        /* Native select option background */
        option { background-color:${T.selectBg}; color:${T.text1}; }
        .frow:hover  { background:${rowHover}!important; }
        .dotcell:hover > div { transform:scale(1.2); }
        .falink { color:${T.text3}; text-decoration:none; transition:color 0.15s; }
        .falink:hover { color:${T.accent}!important; }
        .fetchbtn:hover:not(:disabled) { opacity: 0.9; transform: translateY(-1px); box-shadow: 0 4px 18px ${T.accent}30!important; }
        .qchip:hover { background:${T.accentBg}!important; border-color:${T.accentDim}!important; color:${T.accent}!important; }
        .chatinput { background-color:${T.inputBg}!important; color:${T.text1}!important; }
        .chatinput:focus { border-color:${T.accentDim}!important; box-shadow:0 0 0 3px ${T.accentBg}!important; }
        .sendbtn:hover:not(:disabled) { opacity:0.85; transform:translateY(-1px); }
        .chatmsg { animation: fadeUp 0.2s ease; }
        .filterbtn:hover { background:${T.accentBg}!important; border-color:${T.accentDim}!important; color:${T.accent}!important; }
        .ctrlbtn:hover { background:${chipHover}!important; color:${T.text1}!important; }
        .routecard:hover { border-color:${T.accentDim}!important; transform:translateY(-2px); box-shadow:${T.shadow}!important; }
        .sortcol { cursor:pointer; user-select:none; }
        .sortcol:hover span { color:${T.accent}!important; }
        .themetoggle { transition:all 0.2s; }
        .themetoggle:hover { background:${T.accentBg}!important; border-color:${T.accentDim}!important; color:${T.accent}!important; }
        select { color-scheme: ${T.isDark ? "dark" : "light"}; }
        select:focus { border-color:${T.accentDim}!important; box-shadow:0 0 0 3px ${T.accentBg}!important; outline:none; }
        .tbl-scroll { position:relative; }
        .tbl-scroll::after { content:''; position:absolute; top:0; right:0; width:48px; height:100%; background:linear-gradient(90deg,transparent,${T.isDark?"rgba(6,6,15,0.6)":"rgba(238,236,231,0.7)"}); pointer-events:none; border-radius:0 10px 10px 0; }
        .falink-btn:hover { border-color:${T.accentDim}!important; color:${T.accent}!important; background-color:${T.accentBg}!important; }
        .menubtn:hover { background:${T.accentBg}!important; border-color:${T.accentDim}!important; color:${T.accent}!important; }
        .menu-item:hover { background:${T.accentBg}!important; color:${T.accent}!important; }
        @keyframes slideIn { from { transform:translateX(-100%); opacity:0; } to { transform:translateX(0); opacity:1; } }
        @keyframes slideOut { from { transform:translateX(0); opacity:1; } to { transform:translateX(-100%); opacity:0; } }
        @media (max-width:767px) {
          .qchip { font-size:10px!important; padding:6px 10px!important; height:auto!important; }
          .fetchbtn { width:100%; justify-content:center; }
          .mobile-hide { display:none!important; }
          .mobile-chips { justify-content:flex-start; overflow-x:auto; flex-wrap:nowrap!important; padding-bottom:4px; -webkit-overflow-scrolling:touch; }
          .mobile-chips::-webkit-scrollbar { display:none; }
          .tbl-scroll { -webkit-overflow-scrolling:touch; }
          .tbl-scroll::after { display:none; }
        }
      `}</style>

      <div style={{ minHeight: "100vh", background: T.bg, color: T.text1, fontFamily: "'Space Mono',monospace" }}>

        {/* ── SIDE MENU DRAWER ── */}
        {menuOpen && (
          <div style={{ position: "fixed", inset: 0, zIndex: 200 }} onClick={() => setMenuOpen(false)}>
            {/* Backdrop */}
            <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.55)", backdropFilter: "blur(4px)" }} />
            {/* Drawer panel */}
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ position: "absolute", top: 0, left: 0, bottom: 0, width: 280, background: T.isDark ? "#0d0d1a" : "#f5f3ee", borderRight: `1px solid ${T.border}`, display: "flex", flexDirection: "column", animation: "slideIn 0.22s ease", boxShadow: "4px 0 32px rgba(0,0,0,0.3)" }}
            >
              {/* Drawer header */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "20px 20px 16px", borderBottom: `1px solid ${T.border}` }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: "linear-gradient(135deg,#FF8C00,#FF2200)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16 }}>✈</div>
                  <span style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 20, letterSpacing: "0.12em", color: T.text1 }}>SKYDECK</span>
                </div>
                <button onClick={() => setMenuOpen(false)} style={{ background: "none", border: "none", color: T.text3, fontSize: 18, cursor: "pointer", padding: 4, lineHeight: 1 }}>✕</button>
              </div>

              {/* Quick routes */}
              <div style={{ padding: "16px 20px 8px" }}>
                <div style={{ fontSize: 9, letterSpacing: "0.12em", color: T.text3, marginBottom: 10 }}>QUICK ROUTES</div>
                {[
                  { label: "DXB → BOM", from: "DXB", to: "BOM", flag: "🇮🇳" },
                  { label: "DXB → DEL", from: "DXB", to: "DEL", flag: "🇮🇳" },
                  { label: "DXB → LHR", from: "DXB", to: "LHR", flag: "🇬🇧" },
                  { label: "DXB → JFK", from: "DXB", to: "JFK", flag: "🇺🇸" },
                  { label: "DXB → SIN", from: "DXB", to: "SIN", flag: "🇸🇬" },
                  { label: "DXB → CDG", from: "DXB", to: "CDG", flag: "🇫🇷" },
                  { label: "DXB → FRA", from: "DXB", to: "FRA", flag: "🇩🇪" },
                  { label: "DXB → COK", from: "DXB", to: "COK", flag: "🇮🇳" },
                ].map((r) => (
                  <button
                    key={r.label}
                    className="menu-item"
                    onClick={() => { setFrom(r.from); setTo(r.to); fetchRoute(r.from, r.to); setMenuOpen(false); }}
                    style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "9px 12px", marginBottom: 4, background: "none", border: `1px solid ${T.border}`, borderRadius: 7, color: T.text2, fontSize: 12, fontFamily: "'Space Mono',monospace", letterSpacing: "0.05em", cursor: "pointer", textAlign: "left", transition: "all 0.15s" }}
                  >
                    <span style={{ fontSize: 16 }}>{r.flag}</span>
                    {r.label}
                  </button>
                ))}
              </div>

              {/* Links */}
              <div style={{ padding: "8px 20px", borderTop: `1px solid ${T.border}`, marginTop: "auto" }}>
                <div style={{ fontSize: 9, letterSpacing: "0.12em", color: T.text3, marginBottom: 10 }}>RESOURCES</div>
                <a href="https://www.flightaware.com" target="_blank" rel="noreferrer" style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 12px", marginBottom: 4, border: `1px solid ${T.border}`, borderRadius: 7, color: T.text2, fontSize: 12, fontFamily: "'Space Mono',monospace", letterSpacing: "0.04em", textDecoration: "none", transition: "all 0.15s" }} className="menu-item">
                  🛰 FLIGHTAWARE.COM →
                </a>
                <a href="https://www.flightradar24.com" target="_blank" rel="noreferrer" style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 12px", border: `1px solid ${T.border}`, borderRadius: 7, color: T.text2, fontSize: 12, fontFamily: "'Space Mono',monospace", letterSpacing: "0.04em", textDecoration: "none", transition: "all 0.15s" }} className="menu-item">
                  🛩 FLIGHTRADAR24 →
                </a>
              </div>
              <div style={{ padding: "12px 20px 20px", fontSize: 9, color: T.text3, letterSpacing: "0.06em" }}>
                DATA UPDATED: MAR 12 2026
              </div>
            </div>
          </div>
        )}

        {/* ── STICKY HEADER ── */}
        <div style={{ backgroundColor: T.isDark ? "rgba(6,6,15,0.97)" : "rgba(238,236,231,0.97)", borderBottom: `1px solid ${T.border}`, position: "sticky", top: 0, zIndex: 100, backdropFilter: "blur(24px)", boxShadow: T.isDark ? "none" : "0 1px 12px rgba(0,0,0,0.06)" }}>
          <div style={{ maxWidth: 1440, margin: "0 auto", padding: isMobile ? "0 14px" : "0 28px" }}>

            {/* Title bar */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: isMobile ? "12px 0 8px" : "16px 0 10px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 10 : 14 }}>
                {/* Hamburger menu button */}
                <button
                  className="menubtn"
                  onClick={() => setMenuOpen(true)}
                  style={{ display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", gap: 5, width: isMobile ? 36 : 40, height: isMobile ? 36 : 40, background: T.isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)", border: `1px solid ${T.border}`, borderRadius: 8, cursor: "pointer", padding: "8px 9px", flexShrink: 0, transition: "all 0.18s" }}
                  aria-label="Open menu"
                >
                  <span style={{ display: "block", width: "100%", height: 2, background: T.text2, borderRadius: 2, transition: "all 0.18s" }} />
                  <span style={{ display: "block", width: "70%", height: 2, background: T.text2, borderRadius: 2, transition: "all 0.18s" }} />
                  <span style={{ display: "block", width: "100%", height: 2, background: T.text2, borderRadius: 2, transition: "all 0.18s" }} />
                </button>
                <div style={{ width: isMobile ? 36 : 44, height: isMobile ? 36 : 44, borderRadius: 10, background: "linear-gradient(135deg,#FF8C00 0%,#FF2200 100%)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: isMobile ? 18 : 22, boxShadow: "0 4px 16px rgba(255,140,0,0.35)", flexShrink: 0 }}>✈</div>
                <div>
                  <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: isMobile ? 22 : 28, letterSpacing: "0.12em", color: T.text1, lineHeight: 1 }}>SKYDECK</div>
                  {!isMobile && <div style={{ fontSize: 10, color: T.text3, letterSpacing: "0.09em", marginTop: 3 }}>YOUR ELEVATED COMMAND CENTER FOR REAL-TIME FLIGHT TRACKING</div>}
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 8 : 16 }}>
                {/* Flip board visitor counter */}
                <FlipCounter value={visitors} label="VISITORS" />

                {!isMobile && (
                  <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                    <div style={{ width: 8, height: 8, borderRadius: "50%", background: T.success, animation: "pulse 2s infinite" }} />
                    <a href="https://www.flightaware.com" target="_blank" rel="noreferrer" className="falink" style={{ fontSize: 11, letterSpacing: "0.06em", color: T.text3 }}>FLIGHTAWARE.COM →</a>
                  </div>
                )}

                {/* Theme toggle */}
                <button
                  className="themetoggle"
                  onClick={() => setThemeMode(themeMode === "dark" ? "light" : "dark")}
                  style={{ display: "flex", alignItems: "center", gap: 5, padding: isMobile ? "6px 10px" : "7px 14px", backgroundColor: T.isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)", border: `1px solid ${T.border}`, borderRadius: 8, color: T.text2, fontSize: isMobile ? 11 : 12, cursor: "pointer", fontFamily: "'Space Mono',monospace", letterSpacing: "0.05em", whiteSpace: "nowrap" }}>
                  {themeMode === "dark" ? "☀" : "◑"}{!isMobile && (themeMode === "dark" ? " LIGHT" : " DARK")}
                </button>
              </div>
            </div>

            {/* Legend — desktop only */}
            {!isMobile && <div style={{ padding: "2px 0 10px" }}><StatusLegend /></div>}

            {/* Route controls — desktop only (mobile: rendered in scrollable body below) */}
            {!isMobile && (
              <div style={{ display: "flex", gap: 12, alignItems: "flex-end", paddingBottom: 18, flexWrap: "wrap" }}>
                <AirportSelect label="↑ FROM" value={from} onChange={(v) => setFrom(v)} options={AIRPORTS} />
                <div style={{ paddingBottom: 12, color: T.accentDim, fontSize: 22, userSelect: "none", flexShrink: 0 }}>→</div>
                <AirportSelect label="↓ TO" value={to} onChange={(v) => setTo(v)} options={AIRPORTS.filter((a) => a.code !== from)} />

                <button
                  className="fetchbtn"
                  onClick={() => fetchRoute(from, to)}
                  disabled={isLoading || from === to}
                  style={{ padding: "11px 28px", height: 46, background: isLoading ? T.inputBg : `linear-gradient(135deg,${T.accent}22,${T.accent}11)`, border: `1.5px solid ${isLoading ? T.border : T.accent}`, borderRadius: 8, color: isLoading ? T.text3 : T.accent, fontFamily: "'Space Mono',monospace", fontSize: 12, letterSpacing: "0.1em", cursor: isLoading ? "wait" : "pointer", whiteSpace: "nowrap", transition: "all 0.18s", fontWeight: 700 }}>
                  {isLoading ? "⏳ FETCHING…" : "🛫 FETCH LIVE DATA"}
                </button>

                <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
                  {[["DXB","BOM"],["DXB","COK"],["DXB","MAA"],["DXB","DEL"],["DXB","LHR"]].map(([f, t]) => (
                    <button key={f+t} className="qchip" onClick={() => { setFrom(f); setTo(t); fetchRoute(f, t); }} disabled={isLoading}
                      style={{ padding: "8px 14px", background: T.inputBg, border: `1px solid ${T.border}`, borderRadius: 7, color: T.text2, fontFamily: "'Space Mono',monospace", fontSize: 11, cursor: "pointer", transition: "all 0.15s", height: 46 }}>
                      {f}→{t}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div style={{ maxWidth: 1440, margin: "0 auto", padding: isMobile ? "14px 12px" : "24px 28px" }}>

          {/* ── MOBILE ROUTE CONTROLS (scrollable, not sticky) ── */}
          {isMobile && (
            <div style={{ marginBottom: 14, padding: "14px 0 0" }}>
              {/* FROM / TO row */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", gap: 8, alignItems: "flex-end", marginBottom: 10 }}>
                <AirportSelect label="↑ FROM" value={from} onChange={(v) => setFrom(v)} options={AIRPORTS} />
                <div style={{ paddingBottom: 12, color: T.accentDim, fontSize: 20, userSelect: "none", textAlign: "center" }}>→</div>
                <AirportSelect label="↓ TO" value={to} onChange={(v) => setTo(v)} options={AIRPORTS.filter((a) => a.code !== from)} />
              </div>

              {/* FETCH button — full width */}
              <button
                className="fetchbtn"
                onClick={() => fetchRoute(from, to)}
                disabled={isLoading || from === to}
                style={{ width: "100%", padding: "13px 0", background: isLoading ? T.inputBg : `linear-gradient(135deg,${T.accent}22,${T.accent}11)`, border: `1.5px solid ${isLoading ? T.border : T.accent}`, borderRadius: 8, color: isLoading ? T.text3 : T.accent, fontFamily: "'Space Mono',monospace", fontSize: 12, letterSpacing: "0.1em", cursor: isLoading ? "wait" : "pointer", transition: "all 0.18s", fontWeight: 700, marginBottom: 10 }}>
                {isLoading ? "⏳ FETCHING…" : "🛫 FETCH LIVE DATA"}
              </button>

              {/* Quick chips — horizontal scroll */}
              <div className="mobile-chips" style={{ display: "flex", gap: 7, overflowX: "auto", paddingBottom: 4 }}>
                {[["DXB","BOM"],["DXB","COK"],["DXB","MAA"],["DXB","DEL"],["DXB","LHR"]].map(([f, t]) => (
                  <button key={f+t} className="qchip" onClick={() => { setFrom(f); setTo(t); fetchRoute(f, t); }} disabled={isLoading}
                    style={{ padding: "7px 12px", background: T.inputBg, border: `1px solid ${T.border}`, borderRadius: 7, color: T.text2, fontFamily: "'Space Mono',monospace", fontSize: 10, cursor: "pointer", transition: "all 0.15s", flexShrink: 0, whiteSpace: "nowrap" }}>
                    {f}→{t}
                  </button>
                ))}
              </div>
            </div>
          )}

          <CrisisBanner />

          {/* Empty state — route picker cards */}
          {!isLoading && !flights && !error && (
            <div style={{ paddingBottom: 36 }}>
              <div style={{ textAlign: "center", marginBottom: 32 }}>
                <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: isMobile ? 36 : 56, color: T.isDark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.08)", letterSpacing: "0.06em", lineHeight: 1 }}>SELECT A ROUTE</div>
                <div style={{ fontSize: 13, color: T.text2, marginTop: 10, lineHeight: 1.7 }}>Tap any card — verified data loads instantly. Use <span style={{ color: T.accent }}>FETCH LIVE DATA</span> for AI-enriched results.</div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2,1fr)" : "repeat(auto-fill,minmax(185px,1fr))", gap: isMobile ? 10 : 12 }}>
                {Object.keys(VERIFIED_FLIGHTS).map((key) => {
                  const [f, t] = key.split("-");
                  const vf = VERIFIED_FLIGHTS[key];
                  const todayOk = vf.some((fl) => ["operated","scheduled"].includes(dayData(fl, TODAY).status));
                  const bestSr = Math.max(...vf.map((fl) => successRate(fl) ?? 0));
                  return (
                    <button key={key} className="routecard" onClick={() => { setFrom(f); setTo(t); }}
                      style={{ padding: "16px 18px", background: T.panel, border: `1.5px solid ${T.border}`, borderRadius: 10, textAlign: "left", cursor: "pointer", transition: "all 0.2s", display: "block", width: "100%", boxShadow: T.isDark ? "none" : "0 2px 8px rgba(0,0,0,0.06)" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
                        <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 24, color: T.text1, letterSpacing: "0.06em", lineHeight: 1 }}>{f} → {t}</div>
                        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                          <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#FF8C00", flexShrink: 0 }} />
                          <span style={{ fontSize: 10, color: "#FF8C00", fontFamily: "'Space Mono',monospace" }}>{seededRand((f+t).split("").reduce((a,c)=>a+c.charCodeAt(0),0), 3, 18)}</span>
                        </div>
                      </div>
                      <div style={{ fontSize: 11, color: T.text3, marginBottom: 10 }}>{vf.length} flights · ✓ verified</div>
                      <div style={{ height: 4, background: T.inputBg, borderRadius: 2, overflow: "hidden" }}>
                        <div style={{ height: "100%", width: `${bestSr}%`, background: bestSr >= 60 ? T.success : bestSr >= 30 ? T.accent : T.danger, borderRadius: 2, transition: "width 0.4s" }} />
                      </div>
                      <div style={{ fontSize: 12, color: todayOk ? T.success : T.danger, marginTop: 8, fontWeight: 700 }}>Today: {todayOk ? "Operating" : "Disrupted"}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {isLoading && <LoadingBar step={loadStep} />}

          {error && !isLoading && (
            <div style={{ padding: "24px", border: `1px solid ${T.danger}33`, borderRadius: 8, background: T.dangerBg, textAlign: "center" }}>
              <div style={{ fontSize: 13, color: T.danger, marginBottom: 14 }}>{error}</div>
              <button onClick={() => fetchRoute(from, to)} style={{ padding: "8px 20px", background: T.accentBg, border: `1px solid ${T.accentDim}`, borderRadius: 7, color: T.accent, fontFamily: "'Space Mono',monospace", fontSize: 11, cursor: "pointer" }}>↺ RETRY</button>
            </div>
          )}

          {/* ── DATA VIEW ── */}
          {!isLoading && flights && (
            <div style={{ animation: "fadeUp 0.3s ease" }}>

              {/* Route heading + stats */}
              <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 18, flexWrap: "wrap" }}>
                <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: isMobile ? 34 : 52, letterSpacing: "0.04em", lineHeight: 1, color: T.text1 }}>{from}</div>
                <div style={{ flex: 1, minWidth: 20, height: 2, background: `linear-gradient(90deg,${T.accent}60,transparent)` }} />
                <span style={{ fontSize: isMobile ? 18 : 24, color: T.accent }}>→</span>
                <div style={{ flex: 1, minWidth: 20, height: 2, background: `linear-gradient(90deg,transparent,${T.accent}60)` }} />
                <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: isMobile ? 34 : 52, letterSpacing: "0.04em", lineHeight: 1, color: T.text1 }}>{to}</div>

                <div style={{ display: "flex", gap: isMobile ? 12 : 20, marginLeft: isMobile ? 0 : 12, alignItems: "center" }}>
                  {[
                    { v: String(flights.length), l: "FLIGHTS", c: T.accent },
                    { v: String(flights.filter((fl) => DAYS.some((d) => dayData(fl,d).status==="operated")).length), l: "OPS", c: T.accent },
                    { v: operatedToday ? "✓" : "✕", l: "TODAY", c: operatedToday ? T.success : T.danger },
                  ].map((s) => (
                    <div key={s.l} style={{ textAlign: "center" }}>
                      <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: isMobile ? 22 : 30, color: s.c, lineHeight: 1 }}>{s.v}</div>
                      <div style={{ fontSize: isMobile ? 9 : 11, color: T.text3, marginTop: 3, letterSpacing: "0.07em" }}>{s.l}</div>
                    </div>
                  ))}
                  {/* Route viewers badge */}
                  {routeViewers > 0 && (
                    <div style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 11px", background: "rgba(255,140,0,0.08)", border: "1px solid rgba(255,140,0,0.22)", borderRadius: 20 }}>
                      <div style={{ width: 7, height: 7, borderRadius: "50%", background: "#FF8C00", animation: "pulse 2s infinite", flexShrink: 0 }} />
                      <span style={{ fontFamily: "'Space Mono',monospace", fontSize: 11, color: "#FF8C00", fontWeight: 700 }}>{routeViewers}</span>
                      <span style={{ fontSize: 10, color: T.text3, letterSpacing: "0.04em" }}>{isMobile ? "" : "watching"}</span>
                    </div>
                  )}

                  {!isMobile && (
                    <button onClick={shareRoute} className="ctrlbtn" title="Copy shareable link"
                      style={{ marginLeft: 4, padding: "8px 16px", background: T.inputBg, border: `1px solid ${T.border}`, borderRadius: 7, color: T.text2, fontSize: 11, cursor: "pointer", fontFamily: "'Space Mono',monospace", transition: "all 0.15s" }}>
                      ↗ SHARE
                    </button>
                  )}
                </div>
              </div>

              {/* Best pick card */}
              {best && (
                <div style={{ marginBottom: 16, padding: "16px 20px", backgroundColor: T.successBg, border: `1.5px solid ${T.success}33`, borderRadius: 10, display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                  <div style={{ fontSize: 24 }}>🏆</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 11, color: T.success, letterSpacing: "0.12em", marginBottom: 6, fontWeight: 700 }}>TOP PICK FOR TODAY</div>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 16, color: T.text1, fontWeight: 700 }}>{best.flightNo}</span>
                      <span style={{ color: AIRLINE_COLOR[best.airline] ?? T.text2, fontSize: 13 }}>{best.airline}</span>
                      <span style={{ fontSize: 12, color: T.text2 }}>{best.scheduledDep} → {best.scheduledArr}</span>
                    </div>
                    <div style={{ fontSize: 12, color: T.text2, marginTop: 5 }}>
                      {successRate(best)}% reliability · {best.aircraft ?? "?"} · Today: <span style={{ color: ss(dayData(best, TODAY).status, T.isDark).color }}>{ss(dayData(best, TODAY).status, T.isDark).label}</span>
                    </div>
                  </div>
                  <StatusChip status={dayData(best, TODAY).status} />
                  <button
                    onClick={() => setBookFlight(best)}
                    className="fetchbtn"
                    style={{ display: "inline-flex", alignItems: "center", gap: 7, padding: "10px 18px", background: T.success, color: "#000", border: "none", borderRadius: 8, fontFamily: "'Space Mono',monospace", fontSize: 12, fontWeight: 700, cursor: "pointer", letterSpacing: "0.08em", whiteSpace: "nowrap", transition: "all 0.15s", boxShadow: `0 0 18px ${T.success}40` }}
                  >
                    ✈ BOOK NOW
                  </button>
                </div>
              )}

              {summary && (
                <div style={{ padding: "12px 18px", backgroundColor: T.accentBg, border: `1px solid ${T.border}`, borderRadius: 8, marginBottom: 18, fontSize: 12, color: T.text2, lineHeight: 1.8 }}>
                  {summary}
                </div>
              )}

              {/* Airline filters + expand/collapse */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, gap: 10, flexWrap: "wrap" }}>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <span style={{ fontSize: 11, color: T.text3, letterSpacing: "0.08em" }}>FILTER:</span>
                  <button className="filterbtn" onClick={() => setFilterAl(null)}
                    style={{ padding: "6px 16px", background: filterAl === null ? T.accentBg : T.inputBg, border: `1.5px solid ${filterAl === null ? T.accentDim : T.border}`, borderRadius: 20, color: filterAl === null ? T.accent : T.text2, fontSize: 11, cursor: "pointer", transition: "all 0.15s", fontFamily: "'Space Mono',monospace" }}>
                    ALL ({flights.length})
                  </button>
                  {airlines.map((al) => {
                    const isAct = filterAl === al;
                    const alC = AIRLINE_COLOR[al] ?? T.text2;
                    return (
                      <button key={al} className="filterbtn" onClick={() => setFilterAl(isAct ? null : al)}
                        style={{ padding: "6px 16px", background: isAct ? `${alC}18` : T.inputBg, border: `1.5px solid ${isAct ? alC + "66" : T.border}`, borderRadius: 20, color: isAct ? alC : T.text2, fontSize: 11, cursor: "pointer", transition: "all 0.15s", fontFamily: "'Space Mono',monospace" }}>
                        {al} ({flights.filter((f) => f.airline === al).length})
                      </button>
                    );
                  })}
                </div>
                <button className="ctrlbtn" onClick={() => { setExpandAll(!expandAll); setExpanded(null); }}
                  style={{ padding: "6px 16px", background: T.inputBg, border: `1px solid ${T.border}`, borderRadius: 7, color: T.text2, fontSize: 11, cursor: "pointer", fontFamily: "'Space Mono',monospace", transition: "all 0.15s" }}>
                  {expandAll ? "⊟ COLLAPSE ALL" : "⊞ EXPAND ALL"}
                </button>
              </div>

              {/* ── FLIGHT TABLE ── */}
              {isMobile && (
                <div style={{ fontSize: 11, color: T.text3, marginBottom: 8, textAlign: "center", letterSpacing: "0.05em" }}>← SWIPE TABLE TO SEE FULL HISTORY →</div>
              )}
              <div className="tbl-scroll" style={{ border: `1.5px solid ${T.border}`, borderRadius: 10, overflowX: "auto", overflowY: "visible", marginBottom: isMobile ? 6 : 20, background: T.panel, boxShadow: T.isDark ? "none" : "0 2px 12px rgba(0,0,0,0.06)" }}>

                {/* Header row */}
                <div style={{ display: "grid", gridTemplateColumns: `20px 86px 155px 148px 86px 60px repeat(${DAYS.length},1fr) 162px 46px 70px`, gap: 4, padding: "9px 16px", backgroundColor: T.accentBg, borderBottom: `1px solid ${T.border}`, alignItems: "center" }}>
                  <div />
                  {["FLIGHT","AIRLINE","SCHEDULE","AIRCRAFT"].map((h) => (
                    <div key={h} style={{ fontSize: 11, color: T.accent, letterSpacing: "0.08em", fontWeight: 700 }}>{h}</div>
                  ))}
                  <div className="sortcol" onClick={() => setSortDir((d) => d === "desc" ? "asc" : "desc")}
                    style={{ display: "flex", alignItems: "center", gap: 3 }}>
                    <span style={{ fontSize: 11, color: T.accent, letterSpacing: "0.08em", fontWeight: 700 }}>SUCC</span>
                    <span style={{ fontSize: 11, color: T.accent }}>{sortDir === "desc" ? "▼" : "▲"}</span>
                  </div>
                  {DAYS.map((d) => {
                    const dt = new Date(d);
                    const isTod = d === TODAY;
                    return (
                      <div key={d} style={{ textAlign: "center", padding: "1px 0" }}>
                        <div style={{ fontSize: 9, color: isTod ? T.accent : T.text3, fontWeight: isTod ? 700 : 400, lineHeight: 1.4 }}>
                          {dt.getDate()}<br/><span style={{ opacity: 0.7 }}>{dt.toLocaleDateString("en",{weekday:"short"}).slice(0,1)}</span>
                        </div>
                      </div>
                    );
                  })}
                  {["TODAY","FA","SRC"].map((h, i) => (
                    <div key={h} style={{ fontSize: 11, color: T.accent, letterSpacing: "0.08em", fontWeight: 700, paddingLeft: i === 0 ? 12 : 0, borderLeft: i === 0 ? `1px solid ${T.border}` : undefined }}>{h}</div>
                  ))}
                </div>

                {displayFlights.length === 0 && (
                  <div style={{ padding: "32px", textAlign: "center", fontSize: 13, color: T.text3 }}>No flights match the current filter.</div>
                )}

                {/* Flight rows */}
                {displayFlights.map((flight, fi) => {
                  const alColor    = AIRLINE_COLOR[flight.airline] ?? T.text2;
                  const alCode     = (flight.icaoCallsign ?? flight.flightNo)?.slice(0, 3) ?? "??";
                  const sr         = successRate(flight);
                  const srColor    = sr === null ? T.text3 : sr >= 60 ? T.success : sr >= 30 ? T.accent : T.danger;
                  const todayD     = dayData(flight, TODAY);
                  const isExp      = expandAll || expanded === fi;
                  const isVerified = flight.dataSource?.startsWith("✓") ?? false;
                  const isBest     = best?.flightNo === flight.flightNo;
                  const stripeBase = T.isDark ? (fi % 2 === 0 ? "transparent" : "rgba(255,255,255,0.012)") : (fi % 2 === 0 ? "transparent" : "rgba(0,0,0,0.02)");

                  return (
                    <div key={fi}>
                      <div className="frow" onClick={() => { if (!expandAll) setExpanded(isExp ? null : fi); }}
                        style={{ display: "grid", gridTemplateColumns: `20px 86px 155px 148px 86px 60px repeat(${DAYS.length},1fr) 162px 46px 70px`, gap: 4, padding: "12px 16px", borderBottom: `1px solid ${T.isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.05)"}`, cursor: expandAll ? "default" : "pointer", alignItems: "center", background: isExp ? T.inputBg : isBest ? T.successBg : stripeBase, transition: "background 0.12s", borderLeft: isBest ? `3px solid ${T.success}66` : "3px solid transparent" }}>

                        <div style={{ color: isExp ? T.accent : T.text3, fontSize: 10, textAlign: "center", transform: isExp ? "rotate(90deg)" : "none", transition: "transform 0.15s, color 0.15s" }}>▶</div>

                        <div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: T.text1, display: "flex", alignItems: "center", gap: 5 }}>
                            {flight.flightNo}{isBest && <span style={{ fontSize: 11, color: T.success }}>★</span>}
                          </div>
                          <div style={{ fontSize: 10, color: T.text3, marginTop: 2 }}>{flight.freq ?? ""}</div>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <div style={{ width: 28, height: 28, borderRadius: 6, background: `${alColor}18`, border: `1px solid ${alColor}44`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, color: alColor, fontWeight: 700, flexShrink: 0 }}>{alCode}</div>
                          <span style={{ fontSize: 12, color: T.text1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{flight.airline}</span>
                        </div>

                        <div style={{ fontSize: 11, color: T.text2 }}>{flight.scheduledDep} → {flight.scheduledArr}</div>
                        <div style={{ fontSize: 11, color: T.text2 }}>{flight.aircraft ?? "?"}</div>

                        <div>
                          {sr !== null ? (
                            <div>
                              <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 17, color: srColor, lineHeight: 1 }}>{sr}%</div>
                              <div style={{ width: "100%", height: 3, background: T.inputBg, borderRadius: 2, marginTop: 4 }}>
                                <div style={{ height: "100%", width: `${sr}%`, background: srColor, borderRadius: 2 }} />
                              </div>
                            </div>
                          ) : <div style={{ fontSize: 12, color: T.text3 }}>—</div>}
                        </div>

                        {DAYS.map((d) => (
                          <div key={d} className="dotcell" style={{ display: "flex", justifyContent: "center" }}>
                            <DayDot data={dayData(flight, d)} isToday={d === TODAY} />
                          </div>
                        ))}

                        {/* TODAY — single-line: dot · STATUS · dep · dur */}
                        <div style={{ display: "flex", flexDirection: "column", gap: 3, overflow: "hidden", paddingLeft: 12, borderLeft: `1px solid ${T.border}` }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 5, whiteSpace: "nowrap" }}>
                            <div style={{ width: 7, height: 7, borderRadius: "50%", background: ss(todayD.status, T.isDark).color, flexShrink: 0, boxShadow: T.isDark ? `0 0 4px ${ss(todayD.status, T.isDark).color}90` : "none" }} />
                            <span style={{ fontSize: 10, color: ss(todayD.status, T.isDark).color, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase" }}>
                              {ss(todayD.status, T.isDark).label ?? "?"}
                            </span>
                          </div>
                          {(todayD.dep || todayD.dur) && (
                            <div style={{ fontSize: 10, color: T.text2, paddingLeft: 12, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {todayD.dep ?? ""}{todayD.dep && todayD.dur ? <span style={{ color: T.text3 }}> · {todayD.dur}</span> : todayD.dur ? <span style={{ color: T.text3 }}>{todayD.dur}</span> : null}
                            </div>
                          )}
                        </div>

                        {/* FA link */}
                        <div onClick={(e) => e.stopPropagation()} style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
                          <a href={flight.faUrl ?? `https://www.flightaware.com/live/flight/${flight.icaoCallsign}`} target="_blank" rel="noreferrer" className="falink falink-btn"
                            style={{ fontSize: 11, fontWeight: 700, padding: "5px 7px", border: `1px solid ${T.border}`, borderRadius: 5, transition: "all 0.15s", letterSpacing: "0.03em" }}>FA→</a>
                        </div>

                        {/* Source badge */}
                        <div style={{ display: "flex", alignItems: "center" }}>
                          <span style={{ fontSize: 10, color: isVerified ? T.success : T.text3, padding: "4px 8px", background: isVerified ? T.successBg : T.inputBg, border: `1px solid ${isVerified ? T.success + "44" : T.border}`, borderRadius: 5, whiteSpace: "nowrap", fontWeight: isVerified ? 700 : 400 }}>
                            {isVerified ? "✓ VFD" : "~ EST"}
                          </span>
                        </div>
                      </div>

                      {/* Expanded day-cards */}
                      {isExp && (
                        <div style={{ padding: "4px 14px 12px 14px", borderBottom: `1px solid ${T.isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.05)"}`, background: T.surface, animation: "fadeUp 0.2s ease" }}>
                          {/* Flight label */}
                          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0 8px 10px" }}>
                            <span style={{ fontSize: 13, fontWeight: 700, color: T.accent }}>{flight.flightNo}</span>
                            <span style={{ fontSize: 12, color: T.text2 }}>{flight.airline}</span>
                            <span style={{ fontSize: 11, color: T.text3 }}>{flight.aircraft}</span>
                            <a href={flight.faUrl} target="_blank" rel="noreferrer" className="falink" style={{ fontSize: 11, color: T.accent, marginLeft: "auto" }}>Open on FlightAware →</a>
                          </div>
                          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2,1fr)" : "repeat(5,1fr)", gap: 6 }}>
                            {DAYS.map((d) => {
                              const dd    = dayData(flight, d);
                              const s     = ss(dd.status, T.isDark);
                              const dt    = new Date(d);
                              const isTod = d === TODAY;
                              return (
                                <div key={d} style={{ padding: "9px 11px", background: s.bg, border: `1.5px solid ${s.color}${isTod ? "aa" : "28"}`, borderRadius: 7, outline: isTod ? `2px solid ${s.color}44` : "none", position: "relative" }}>
                                  {isTod && <div style={{ position: "absolute", top: 5, right: 8, fontSize: 9, color: T.accent, fontWeight: 700, letterSpacing: "0.06em" }}>TODAY</div>}
                                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 5 }}>
                                    <div>
                                      <div style={{ fontSize: 10, color: T.text3, lineHeight: 1, marginBottom: 1 }}>{dt.toLocaleDateString("en",{weekday:"short"}).toUpperCase()}</div>
                                      <div style={{ fontFamily: "'Bebas Neue',sans-serif", fontSize: 18, color: T.text1, lineHeight: 1.1 }}>{dt.getDate()} {dt.toLocaleDateString("en",{month:"short"})}</div>
                                    </div>
                                    <div style={{ width: 24, height: 24, borderRadius: "50%", background: s.bg, border: `2px solid ${s.color}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, color: s.color, flexShrink: 0 }}>{s.icon}</div>
                                  </div>
                                  <div style={{ fontSize: 11, color: s.color, fontWeight: 700, marginBottom: 4, letterSpacing: "0.04em" }}>{s.label}</div>
                                  {dd.dep  && <div style={{ fontSize: 11, color: T.text2 }}>↑ {dd.dep}</div>}
                                  {dd.arr  && <div style={{ fontSize: 11, color: T.text2 }}>↓ {dd.arr}</div>}
                                  {dd.dur  && <div style={{ fontSize: 10, color: T.text3, marginTop: 2 }}>{dd.dur}</div>}
                                  {dd.note && <div style={{ fontSize: 10, color: T.text3, marginTop: 4, lineHeight: 1.4, borderTop: `1px solid ${T.border}`, paddingTop: 4 }}>{dd.note}</div>}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

            </div>
          )}

          {/* ── CHAT PANEL ── */}
          <div style={{ marginTop: isMobile ? 16 : 28, marginBottom: isMobile ? 24 : 36, backgroundColor: T.panel, border: `1.5px solid ${T.border}`, borderRadius: 12, overflow: "hidden", display: "flex", flexDirection: "column", height: isMobile ? 420 : 540, boxShadow: T.shadow }}>

            {/* Chat header */}
            <div style={{ padding: isMobile ? "10px 14px" : "14px 20px", borderBottom: `1px solid ${T.border}`, backgroundColor: T.accentBg, display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 8 : 12, minWidth: 0 }}>
                <div style={{ width: isMobile ? 30 : 36, height: isMobile ? 30 : 36, borderRadius: 8, background: "linear-gradient(135deg,rgba(255,140,0,0.25),rgba(255,44,0,0.12))", border: `1px solid ${T.border}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: isMobile ? 14 : 17, flexShrink: 0 }}>🛫</div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: isMobile ? 11 : 12, color: T.accent, letterSpacing: "0.12em", fontWeight: 700 }}>SKYDECK INTELLIGENCE</div>
                  {!isMobile && <div style={{ fontSize: 11, color: T.text3, marginTop: 2 }}>Real-time tracking · FlightAware · UAE crisis specialist</div>}
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 8 : 12, flexShrink: 0 }}>
                {flights && !isMobile && (
                  <div style={{ padding: "6px 14px", background: T.accentBg, border: `1px solid ${T.border}`, borderRadius: 20, fontSize: 12, color: T.accent, fontFamily: "'Space Mono',monospace" }}>
                    {from} → {to}
                  </div>
                )}
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <div style={{ width: 7, height: 7, borderRadius: "50%", background: T.success, animation: "pulse 2s infinite" }} />
                  <span style={{ fontSize: 11, color: T.success, letterSpacing: "0.1em" }}>LIVE</span>
                </div>
              </div>
            </div>

            {/* Messages */}
            <div ref={chatBodyRef} style={{ flex: 1, overflowY: "auto", padding: isMobile ? "12px 14px" : "18px 20px", display: "flex", flexDirection: "column", gap: isMobile ? 10 : 14 }}>
              {chat.map((m, i) => {
                const isUser = m.role === "user";
                const timeStr = m.ts ? new Date(m.ts).toLocaleTimeString("en", { hour: "2-digit", minute: "2-digit" }) : "";
                return (
                  <div key={i} className="chatmsg" style={{ display: "flex", flexDirection: "column", alignItems: isUser ? "flex-end" : "flex-start" }}>
                    {!isUser && (
                      <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 6 }}>
                        <div style={{ width: 24, height: 24, borderRadius: "50%", background: "linear-gradient(135deg,#FF8C00,#FF2200)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, flexShrink: 0 }}>✈</div>
                        <span style={{ fontSize: 11, color: T.accent, letterSpacing: "0.1em", fontWeight: 700 }}>SKYDECK</span>
                        {timeStr && <span style={{ fontSize: 11, color: T.text3 }}>{timeStr}</span>}
                      </div>
                    )}
                    <div style={{ maxWidth: "84%", padding: "12px 16px", fontSize: 13, lineHeight: 1.85, color: isUser ? (T.isDark ? "#F0EDE8" : "#1C1A2E") : T.text1, whiteSpace: "pre-wrap", borderRadius: isUser ? "14px 14px 3px 14px" : "3px 14px 14px 14px", background: isUser ? (T.isDark ? "linear-gradient(135deg,rgba(255,140,0,0.16),rgba(255,80,0,0.08))" : `${T.accent}14`) : T.surface, border: `1px solid ${isUser ? T.accentDim + "55" : T.border}`, boxShadow: isUser ? `0 2px 12px ${T.accent}15` : "none" }}>
                      {m.content}
                    </div>
                    {isUser && timeStr && (
                      <span style={{ fontSize: 11, color: T.text3, marginTop: 4 }}>{timeStr}</span>
                    )}
                  </div>
                );
              })}

              {chatLoading && (
                <div className="chatmsg" style={{ display: "flex", alignItems: "flex-start", gap: 9 }}>
                  <div style={{ width: 24, height: 24, borderRadius: "50%", background: "linear-gradient(135deg,#FF8C00,#FF2200)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, flexShrink: 0 }}>✈</div>
                  <div style={{ padding: "14px 18px", background: T.surface, border: `1px solid ${T.border}`, borderRadius: "3px 14px 14px 14px", display: "flex", alignItems: "center", gap: 6 }}>
                    {[0, 1, 2].map((d) => (
                      <div key={d} style={{ width: 8, height: 8, borderRadius: "50%", background: T.accent, animation: `bounce 1.2s infinite ${d * 0.2}s` }} />
                    ))}
                    <span style={{ fontSize: 12, color: T.text3, marginLeft: 8 }}>searching FlightAware…</span>
                  </div>
                </div>
              )}
              <div ref={chatRef} />
            </div>

            {/* Quick chips */}
            <div className={isMobile ? "mobile-chips" : ""} style={{ padding: isMobile ? "8px 14px" : "10px 18px 8px", borderTop: `1px solid ${T.border}`, display: "flex", flexWrap: "wrap", gap: 6, flexShrink: 0, overflowX: isMobile ? "auto" : "visible" }}>
              {(flights ? [
                `Did any flight operate ${to} today?`,
                "Which has best reliability?",
                `Is Emirates flying ${to}?`,
                "Best alternative route?",
                "What happened Feb 28?",
              ] : [
                "What was the UAE airspace crisis?",
                "Which routes were least affected?",
                "When did Emirates resume?",
                "Is DXB operational today?",
                "Which airline is most reliable?",
              ]).map((q) => (
                <button key={q} className="qchip" onClick={() => setChatIn(q)} style={{ padding: "6px 13px", background: T.inputBg, border: `1px solid ${T.border}`, borderRadius: 20, color: T.text2, fontSize: 11, cursor: "pointer", transition: "all 0.15s", fontFamily: "'Space Mono',monospace" }}>{q}</button>
              ))}
            </div>

            {/* Input row */}
            <div style={{ padding: isMobile ? "8px 14px 14px" : "10px 18px 16px", display: "flex", gap: 9, flexShrink: 0 }}>
              <input
                value={chatIn}
                onChange={(e) => setChatIn(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { void sendChat(); } }}
                placeholder={flights ? `Ask about ${from}→${to} flights, delays, alternatives…` : "Ask about the UAE crisis, DXB operations, Emirates status…"}
                className="chatinput"
                style={{ flex: 1, padding: "12px 16px", backgroundColor: T.inputBg, border: `1.5px solid ${T.border}`, borderRadius: 8, color: T.text1, fontFamily: "'Space Mono',monospace", fontSize: 13, outline: "none", transition: "border-color 0.15s, box-shadow 0.15s" }}
              />
              <button
                onClick={() => void sendChat()}
                disabled={chatLoading || !chatIn.trim()}
                className="sendbtn"
                style={{ padding: "12px 22px", background: chatLoading || !chatIn.trim() ? T.inputBg : `linear-gradient(135deg,${T.accent}22,${T.accent}11)`, border: `1.5px solid ${chatLoading || !chatIn.trim() ? T.border : T.accentDim}`, borderRadius: 8, color: chatLoading || !chatIn.trim() ? T.text3 : T.accent, fontFamily: "'Space Mono',monospace", fontSize: 18, cursor: chatLoading || !chatIn.trim() ? "default" : "pointer", transition: "all 0.15s", display: "flex", alignItems: "center", justifyContent: "center" }}
              >↑</button>
            </div>

          </div>

        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div style={{ position: "fixed", bottom: 30, left: "50%", padding: "12px 24px", background: T.isDark ? "rgba(8,8,24,0.98)" : "#FFFFFF", border: `1.5px solid ${T.success}55`, borderRadius: 8, color: T.success, fontSize: 13, fontFamily: "'Space Mono',monospace", zIndex: 9999, animation: "toastIn 0.22s ease", boxShadow: T.shadow, whiteSpace: "nowrap", letterSpacing: "0.03em", transform: "translateX(-50%)" }}>
          {toast}
        </div>
      )}
    </ThemeCtx.Provider>
  );
}
