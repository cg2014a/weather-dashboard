const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");

function element() {
  const classes = new Set();
  return {
    children: [],
    classList: {
      add(name) { classes.add(name); },
      toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); },
      contains(name) { return classes.has(name); }
    },
    style: { setProperty() {} },
    setAttribute() {},
    addEventListener() {},
    append(...children) { this.children.push(...children); },
    appendChild(child) { this.children.push(child); },
    prepend(child) { this.children.unshift(child); },
    replaceChildren(...children) { this.children = children; }
  };
}

function loadApp() {
  const document = {
    addEventListener() {},
    createElement: element,
    createElementNS: element
  };
  const context = { console, document, localStorage: { getItem: () => null }, URL, URLSearchParams };
  vm.createContext(context);
  vm.runInContext(`${source}\nthis.testApi = { WeatherService, renderHourly, elements, setExtended(value) { hourlyExtended = value; } };`, context);
  return context.testApi;
}

test("hourly mapping keeps 24 forecast hours", () => {
  const { WeatherService } = loadApp();
  const periods = Array.from({ length: 30 }, (_, index) => ({
    startTime: new Date(Date.now() + index * 3600000).toISOString(),
    shortForecast: "Clear",
    isDaytime: true,
    temperature: 70 + index,
    probabilityOfPrecipitation: { value: index }
  }));
  const hours = new WeatherService().mapHourly(periods);
  assert.equal(hours.length, 24);
  assert.equal(hours[23].temp, 93);
});

test("Hourly dock mode renders 24 hours while the default card renders 8", () => {
  const { renderHourly, elements, setExtended } = loadApp();
  elements.hourlyForecast = element();
  elements.hourlyRangeLabel = element();
  const hours = Array.from({ length: 24 }, (_, index) => ({
    icon: "weather-sunny.svg", temp: 70 + index, precip: `${index}%`, wind: "5 mph"
  }));

  renderHourly(hours);
  assert.equal(elements.hourlyForecast.children[0].children.filter((child) => child.className?.includes("hourly-column")).length, 8);
  assert.equal(elements.hourlyRangeLabel.textContent, "Next 8 hours");

  setExtended(true);
  renderHourly(hours);
  assert.equal(elements.hourlyForecast.children[0].children.filter((child) => child.className?.includes("hourly-column")).length, 24);
  assert.equal(elements.hourlyRangeLabel.textContent, "Next 24 hours");
  assert.equal(elements.hourlyForecast.classList.contains("is-extended"), true);
});

test("backup hourly periods use each hour's forecast temperature", () => {
  const { WeatherService } = loadApp();
  const periods = new WeatherService().hourlyPeriodsFromSupplemental({
    hourlyTemperatures: Array.from({ length: 24 }, (_, index) => 50 + index),
    hourlyWeatherCodes: Array.from({ length: 24 }, () => 3),
    hourlyIsDay: Array.from({ length: 24 }, () => false),
    hourlyPrecipChances: Array.from({ length: 24 }, () => 10)
  });
  const period = periods[13];
  assert.equal(periods.length, 24);
  assert.equal(period.temperature, 63);
  assert.equal(period.isDaytime, false);
  assert.equal(period.shortForecast, "Cloudy");
});
