import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SKY_SETTINGS,
  getSpotlightSuggestions,
  parseSkyTimeArg,
  parseUrlInput,
  resolveSpotlightInput,
  type SkySettings,
  tryCalc,
} from "../src/spotlightEngine.ts";

describe("tryCalc (MV3-CSP-safe math evaluator)", () => {
  it("evaluates basic arithmetic and precedence", () => {
    assert.equal(tryCalc("2 + 3 * 4"), "14");
    assert.equal(tryCalc("(2 + 3) * 4"), "20");
    assert.equal(tryCalc("10 % 3"), "1");
    assert.equal(tryCalc("2^10"), "1024");
    assert.equal(tryCalc("2^3^2"), "512");
    assert.equal(tryCalc("-2^2"), "-4");
    assert.equal(tryCalc("(-2)^2"), "4");
    assert.equal(tryCalc("2^-1"), "0.5");
  });

  it("handles float rounding, small numbers, and implicit multiplication", () => {
    assert.equal(tryCalc("0.1 + 0.2"), "0.3");
    assert.equal(tryCalc("1 / 10000000"), "0.0000001");
    assert.equal(tryCalc("2(3+4)"), "14");
    assert.equal(tryCalc("sqrt(144)"), "12");
    assert.equal(tryCalc("min(10, 4) + max(2, 5)"), "9");
  });

  it("ignores non-calculations and division by zero", () => {
    assert.equal(tryCalc("1 / 0"), null);
    assert.equal(tryCalc("42"), null);
    assert.equal(tryCalc("1.5"), null);
    assert.equal(tryCalc("e"), null);
    assert.equal(tryCalc("pi"), null);
    assert.equal(tryCalc("hello world"), null);
    assert.equal(tryCalc("1e5"), null);
  });
});

describe("parseUrlInput", () => {
  it("detects explicit URLs, localhost, IPv4, and real domains", () => {
    assert.equal(parseUrlInput("https://github.com/user"), "https://github.com/user");
    assert.equal(parseUrlInput("github.com"), "https://github.com");
    assert.equal(parseUrlInput("docs.python.org/3/"), "https://docs.python.org/3/");
    assert.equal(parseUrlInput("localhost:3000"), "http://localhost:3000");
    assert.equal(parseUrlInput("127.0.0.1:8080/api"), "http://127.0.0.1:8080/api");
  });

  it("rejects numbers, version strings, and filenames", () => {
    assert.equal(parseUrlInput("1.5"), null);
    assert.equal(parseUrlInput("3.14"), null);
    assert.equal(parseUrlInput("v1.0"), null);
    assert.equal(parseUrlInput("package.json"), null);
    assert.equal(parseUrlInput("app.tsx"), null);
    assert.equal(parseUrlInput("index.html"), null);
    assert.equal(parseUrlInput("hello world"), null);
  });
});

describe("parseSkyTimeArg", () => {
  it("parses decimal, 24h, and 12h times", () => {
    assert.equal(parseSkyTimeArg("19.5"), 19.5);
    assert.equal(parseSkyTimeArg("0"), 0);
    assert.equal(parseSkyTimeArg("19:30"), 19.5);
    assert.equal(parseSkyTimeArg("7pm"), 19);
    assert.equal(parseSkyTimeArg("12am"), 0);
    assert.equal(parseSkyTimeArg("12pm"), 12);
    assert.equal(parseSkyTimeArg("6:30am"), 6.5);
  });

  it("rejects invalid times and words", () => {
    assert.equal(parseSkyTimeArg("24"), null);
    assert.equal(parseSkyTimeArg("13pm"), null);
    assert.equal(parseSkyTimeArg("management"), null);
  });
});

describe("resolveSpotlightInput", () => {
  const base = DEFAULT_SKY_SETTINGS;
  const fixedDate = new Date(2026, 10, 30, 19, 20, 0);

  it("routes search and AI commands properly", () => {
    assert.deepEqual(resolveSpotlightInput("g cats", base), {
      type: "open-url",
      url: "https://www.google.com/search?q=cats",
    });
    assert.deepEqual(resolveSpotlightInput("g:cats", base), {
      type: "open-url",
      url: "https://www.google.com/search?q=cats",
    });
    assert.deepEqual(resolveSpotlightInput("yt lofi beats", base), {
      type: "open-url",
      url: "https://www.youtube.com/results?search_query=lofi%20beats",
    });
    assert.deepEqual(resolveSpotlightInput("/yt", base), {
      type: "open-url",
      url: "https://www.youtube.com",
    });
    assert.deepEqual(resolveSpotlightInput("gpt explain rust", base), {
      type: "open-url",
      url: "https://chatgpt.com/?q=explain%20rust",
    });
    assert.deepEqual(resolveSpotlightInput("claude summarize", base), {
      type: "open-url",
      url: "https://claude.ai/new?q=summarize",
    });
    assert.deepEqual(resolveSpotlightInput("rd webdev", base), {
      type: "open-url",
      url: "https://www.reddit.com/r/webdev",
    });
    assert.deepEqual(resolveSpotlightInput("rd r/typescript", base), {
      type: "open-url",
      url: "https://www.reddit.com/r/typescript",
    });
    assert.deepEqual(resolveSpotlightInput("rd best keyboards", base), {
      type: "open-url",
      url: "https://www.reddit.com/search/?q=best%20keyboards",
    });
    assert.deepEqual(resolveSpotlightInput("gh vite", base), {
      type: "open-url",
      url: "https://github.com/search?q=vite",
    });
    assert.deepEqual(resolveSpotlightInput("wiki solar system", base), {
      type: "open-url",
      url: "https://en.wikipedia.org/w/index.php?search=solar%20system",
    });
    assert.deepEqual(resolveSpotlightInput("tw openai", base), {
      type: "open-url",
      url: "https://x.com/search?q=openai",
    });
    assert.deepEqual(resolveSpotlightInput("maps tokyo", base), {
      type: "open-url",
      url: "https://www.google.com/maps/search/?api=1&query=tokyo",
    });
    assert.deepEqual(resolveSpotlightInput("npm react", base), {
      type: "open-url",
      url: "https://www.npmjs.com/search?q=react",
    });
  });

  it("handles quick launch commands without hijacking multi-word searches", () => {
    assert.deepEqual(resolveSpotlightInput("gmail", base), {
      type: "open-url",
      url: "https://mail.google.com",
    });
    assert.deepEqual(resolveSpotlightInput("mail invoice", base), {
      type: "open-url",
      url: "https://mail.google.com/mail/u/0/#search/invoice",
    });
    assert.deepEqual(resolveSpotlightInput("cal", base), {
      type: "open-url",
      url: "https://calendar.google.com",
    });
    assert.deepEqual(resolveSpotlightInput("keep", base), {
      type: "open-url",
      url: "https://keep.google.com",
    });
    assert.deepEqual(resolveSpotlightInput("keep calm", base), {
      type: "open-url",
      url: "https://www.google.com/search?q=keep%20calm",
    });
    assert.deepEqual(resolveSpotlightInput("music jazz", base), {
      type: "open-url",
      url: "https://music.youtube.com/search?q=jazz",
    });
  });

  it("executes Sky CLI commands and ambient actions", () => {
    const cloudsOff = resolveSpotlightInput("clouds off", base);
    assert.equal(cloudsOff?.type, "update-settings");
    if (cloudsOff?.type === "update-settings") {
      assert.equal(cloudsOff.next.clouds, false);
    }

    const toggleClock = resolveSpotlightInput("clock", base);
    assert.equal(toggleClock?.type, "update-settings");
    if (toggleClock?.type === "update-settings") {
      assert.equal(toggleClock.next.showClock, false);
    }

    const lively = resolveSpotlightInput("intensity lively", base);
    assert.equal(lively?.type, "update-settings");
    if (lively?.type === "update-settings") {
      assert.equal(lively.next.intensity, 3);
    }

    const timePreview = resolveSpotlightInput("time 7pm", base);
    assert.equal(timePreview?.type, "update-settings");
    if (timePreview?.type === "update-settings") {
      assert.equal(timePreview.next.customHour, 19);
    }

    const timeReset = resolveSpotlightInput("time reset", base);
    assert.equal(timeReset?.type, "update-settings");
    if (timeReset?.type === "update-settings") {
      assert.equal(timeReset.next.customHour, null);
    }

    const nowTime = resolveSpotlightInput("time", base, fixedDate);
    assert.equal(nowTime?.type, "toast");

    assert.deepEqual(resolveSpotlightInput("time management", base), {
      type: "open-url",
      url: "https://www.google.com/search?q=time%20management",
    });

    assert.deepEqual(resolveSpotlightInput("meteor", base), {
      type: "dispatch-event",
      eventName: "archive:meteors",
      toastMessage: "Meteor shower unlocked.",
    });

    assert.deepEqual(resolveSpotlightInput("?", base), {
      type: "toggle-help",
    });
  });

  it("handles custom aliases cleanly including %s with or without query", () => {
    const withAliases: SkySettings = {
      ...base,
      aliases: [
        { key: "so", url: "https://stackoverflow.com/search?q=%s" },
        { key: "hn", url: "https://news.ycombinator.com" },
      ],
    };
    assert.deepEqual(resolveSpotlightInput("so react hooks", withAliases), {
      type: "open-url",
      url: "https://stackoverflow.com/search?q=react%20hooks",
    });
    assert.deepEqual(resolveSpotlightInput("so", withAliases), {
      type: "open-url",
      url: "https://stackoverflow.com",
    });
    assert.deepEqual(resolveSpotlightInput("hn", withAliases), {
      type: "open-url",
      url: "https://news.ycombinator.com",
    });
  });
});

describe("getSpotlightSuggestions", () => {
  it("suggests prefix matches, argument hints, and search previews", () => {
    assert.equal(getSpotlightSuggestions("", DEFAULT_SKY_SETTINGS).length, 0);
    assert.equal(getSpotlightSuggestions("/", DEFAULT_SKY_SETTINGS).length, 6);

    const cl = getSpotlightSuggestions("cl", DEFAULT_SKY_SETTINGS);
    assert.ok(cl.some((s) => s.executeValue === "clouds"));
    assert.ok(cl.some((s) => s.executeValue === "clock"));
    assert.ok(cl.some((s) => s.executeValue === "claude"));
    assert.ok(cl.some((s) => s.executeValue === "clear"));

    const intArgs = getSpotlightSuggestions("intensity ", DEFAULT_SKY_SETTINGS);
    assert.equal(intArgs.length, 3);

    const ytSug = getSpotlightSuggestions("yt lofi", DEFAULT_SKY_SETTINGS);
    assert.equal(ytSug[0]?.label, 'Search YouTube: "lofi"');
  });
});
