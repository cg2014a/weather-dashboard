const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
const savedDeviceLocation = {
  label: "Current Location", query: "Current Location", lat: "38.9000", lon: "-94.8400", isDeviceLocation: true
};

function loadLocationApp({ savedLocation = savedDeviceLocation, permissionState = "prompt", permissionsAvailable = true } = {}) {
  const storage = new Map();
  if (savedLocation) storage.set("skystation-location", JSON.stringify(savedLocation));
  const calls = { geolocation: 0, permission: 0 };
  const navigator = {
    geolocation: {
      getCurrentPosition(success) {
        calls.geolocation++;
        success({ coords: { latitude: 39.1, longitude: -94.9 } });
      }
    }
  };
  if (permissionsAvailable) {
    navigator.permissions = {
      async query() {
        calls.permission++;
        return { state: permissionState };
      }
    };
  }
  const context = {
    console,
    document: { addEventListener() {} },
    navigator,
    localStorage: {
      getItem(key) { return storage.get(key) ?? null; },
      setItem(key, value) { storage.set(key, value); }
    },
    URL,
    URLSearchParams
  };
  vm.createContext(context);
  vm.runInContext(`${source}\nthis.testApi = { locationForDashboard, getDeviceLocation };`, context);
  return { ...context.testApi, calls };
}

test("saved device location does not trigger another prompt when permission is not granted", async () => {
  const app = loadLocationApp();
  const location = await app.locationForDashboard();
  assert.equal(location.label, "Last known location");
  assert.equal(location.lat, savedDeviceLocation.lat);
  assert.equal(app.calls.geolocation, 0);
});

test("saved device location refreshes when permission is already granted", async () => {
  const app = loadLocationApp({ permissionState: "granted" });
  const location = await app.locationForDashboard();
  assert.equal(location.label, "Current Location");
  assert.equal(location.lat, "39.1000");
  assert.equal(app.calls.geolocation, 1);
  await app.locationForDashboard();
  assert.equal(app.calls.geolocation, 1);
});

test("manual location request still works when automatic permission checks are unavailable", async () => {
  const app = loadLocationApp({ permissionsAvailable: false });
  assert.equal((await app.locationForDashboard()).label, "Last known location");
  assert.equal(app.calls.geolocation, 0);
  const location = await app.getDeviceLocation({ userInitiated: true });
  assert.equal(location.lat, "39.1000");
  assert.equal(app.calls.geolocation, 1);
});

test("first launch still asks for location once", async () => {
  const app = loadLocationApp({ savedLocation: null });
  assert.equal((await app.locationForDashboard()).lat, "39.1000");
  assert.equal(app.calls.geolocation, 1);
  await app.locationForDashboard();
  assert.equal(app.calls.geolocation, 1);
});
