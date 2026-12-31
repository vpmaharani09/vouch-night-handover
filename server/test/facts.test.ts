import { describe, expect, it } from "vitest";
import { ungroundedFacts } from "../src/facts.js";
import { event, prose } from "./helpers.js";

const deposit = event("a", "2026-05-27 00:15", "Card declined for SGD 100 deposit. Leaving 05:30 on 30 May.", {
  room: "309",
  guest: "Jaydeep Suthkumar",
});
const other = event("b", "2026-05-27 01:15", "Checked in.", { room: "205", guest: "Daniel Chen" });
const safe = prose("p", "2026-05-28", "208 房的客人凌晨3点说保险箱打不开了，5月29日退房");

const check = (text: string, cited = [deposit], translations: string[] = []) =>
  ungroundedFacts(text, { cited, translations, everyone: [deposit, other, safe], hotelName: "Harbour Inn" });

describe("ungroundedFacts accepts what the cited entries say", () => {
  it.each([
    ["the room, guest and amount", "Room 309: Jaydeep Suthkumar has not paid the SGD 100 deposit."],
    ["another time format", "He leaves at 5:30am."],
    ["a date in another order", "Checkout is May 30."],
    ["the time the entry was logged", "Logged at 00:15 on 27 May."],
    ["the evening its night began", "The card was declined on the night of 26 May."],
    ["the weekday of a cited date", "He leaves on Saturday."],
    ["the hotel's own name", "The guest is at Harbour Inn."],
  ])("%s", (_name, text) => {
    expect(check(text)).toEqual([]);
  });

  it("reads digits, times and dates out of non-English text", () => {
    expect(check("Room 208 reported it at 3am and leaves on 29 May.", [safe])).toEqual([]);
  });

  it("takes small number words from the translation", () => {
    const entry = prose("q", "2026-05-28", "收了两晚");
    expect(check("Charged two nights.", [entry], ["Charged two nights."])).toEqual([]);
  });
});

describe("ungroundedFacts rejects what they do not say", () => {
  it.each([
    ["a room from another entry", "Room 205 has not paid.", "205"],
    ["an amount used as a room", "Room 100 has not paid.", "100"],
    ["another amount", "He owes SGD 150.", "SGD 150"],
    ["another currency", "He owes USD 100.", "USD 100"],
    ["another time", "He leaves at 06:30.", "06:30"],
    ["another date", "He leaves on 31 May.", "05-31"],
    ["another weekday", "He leaves on Monday.", "monday"],
    ["a guest from another entry", "Daniel has not paid.", "Daniel"],
    ["a name nobody mentioned", "The guest Marcus has not paid.", "Marcus"],
    ["an invented count", "He was asked three times.", "3"],
  ])("%s", (_name, text, fact) => {
    expect(check(text)).toContain(fact);
  });
});
