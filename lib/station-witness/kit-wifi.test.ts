/** A station PC's Wi-Fi as its kit reports it. Run: `npm test`. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { UNKNOWN_KIT_WIFI, WIFI_BAD_DROPS_DAY, WIFI_WEAK_SIGNAL, kitWifiSortOf, parseKitWifi } from "./kit-wifi";

const GOOD_SIGNAL = 88;
const STORE_20_DROPS = 25;
const link = (over: Record<string, unknown> = {}) => ({
  wifi: { wifi: true, wired: false, signal: GOOD_SIGNAL, band: "2.4", drops1h: 0, drops24h: 0, powerSave: true, hardened: false, adapter: "Realtek 8852BE", ...over },
});

describe("kit wifi", () => {
  it("no facts, or a kit that sends no wifi: unknown", () => {
    assert.deepEqual(parseKitWifi(null), UNKNOWN_KIT_WIFI);
    assert.deepEqual(parseKitWifi({ v: 1 }), UNKNOWN_KIT_WIFI);
    assert.deepEqual(parseKitWifi({ wifi: "yes" }), UNKNOWN_KIT_WIFI);
  });

  it("a steady link with a good signal is plain wifi", () => {
    const wifi = parseKitWifi(link());
    assert.equal(wifi.state, "wifi");
    assert.equal(wifi.signal, GOOD_SIGNAL);
    assert.equal(wifi.band, "2.4");
    assert.equal(wifi.powerSave, true);
  });

  it("drops in the last hour or many in the day: dropping, whatever the signal", () => {
    assert.equal(parseKitWifi(link({ drops1h: 1 })).state, "dropping");
    assert.equal(parseKitWifi(link({ drops24h: WIFI_BAD_DROPS_DAY })).state, "dropping");
    assert.equal(parseKitWifi(link({ drops24h: WIFI_BAD_DROPS_DAY - 1 })).state, "wifi");
  });

  it("a weak signal with no drops: weak; an unreadable signal is not weak", () => {
    assert.equal(parseKitWifi(link({ signal: WIFI_WEAK_SIGNAL - 1 })).state, "weak");
    assert.equal(parseKitWifi(link({ signal: null })).state, "wifi");
  });

  it("on a cable: wired, even with a wireless adapter up", () => {
    assert.equal(parseKitWifi(link({ wired: true, drops24h: STORE_20_DROPS })).state, "wired");
    assert.equal(parseKitWifi({ wifi: { wifi: false, wired: true } }).state, "wired");
    assert.equal(parseKitWifi({ wifi: { wifi: false, wired: false } }).state, "unknown");
  });

  it("sorting: dropping first and the most drops first, unknown last", () => {
    const sorted = [parseKitWifi(null), parseKitWifi(link()), parseKitWifi(link({ drops24h: STORE_20_DROPS })), parseKitWifi(link({ drops24h: WIFI_BAD_DROPS_DAY }))]
      .sort((a, b) => kitWifiSortOf(b) - kitWifiSortOf(a))
      .map((w) => [w.state, w.drops24h]);
    assert.deepEqual(sorted, [["dropping", STORE_20_DROPS], ["dropping", WIFI_BAD_DROPS_DAY], ["wifi", 0], ["unknown", null]]);
  });
});
