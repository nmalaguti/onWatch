// Shared setup for the dashboard tests: it runs the dashboard's legacy script and
// hands back the globals those tests drive.
//
// happy-dom supplies document, window, localStorage, sessionStorage, navigator
// and getComputedStyle (see vitest.config.mjs), so the page is built from real
// elements; only the network and the Chart.js instance the page would own are
// faked.
import { vi } from 'vitest';

// legacy.js runs at load and has no exports: it publishes the state and the
// functions its tests use on the global object (the Object.assign block in
// legacy.js), which exist once this import resolves.
await import('../legacy.js');

export const { fetchCurrent, State, chartStaleMark, fetchHistory, markHistoryFailureStale } = globalThis;

// State is one object for the life of the file, so a test that writes to it would
// leave the next one order-dependent: snapshot it as the script loaded it and put
// that back after each test.
const initialState = structuredClone(State);

export function resetDashboard() {
  for (const key of Object.keys(State)) delete State[key];
  Object.assign(State, structuredClone(initialState));
  document.body.innerHTML = '';
  localStorage.clear();
  sessionStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
}

export { quietWarnings, stubFetch } from './helpers.js';

// stubCurrentAPI hands the page's /api/current whatever payload answer() sets,
// so a test can walk fetchCurrent through a sequence of API answers.
// fetchCurrent draws in a requestAnimationFrame, which happy-dom runs as a
// macrotask, so answer() also waits for one frame of its own: the draw has
// landed when it returns. These tests fake only Date, never the frame.
export function stubCurrentAPI() {
  let payload = null;
  const mock = vi.fn(async () => ({ ok: true, status: 200, json: async () => payload }));
  vi.stubGlobal('fetch', mock);
  return {
    mock,
    async answer(next) {
      payload = next;
      await fetchCurrent();
      await new Promise((resolve) => requestAnimationFrame(resolve));
    },
  };
}

// addElement puts an element the dashboard looks up by id into the page: which
// provider tab it thinks it is on comes from the quota grid (getCurrentProvider),
// and initChart needs the chart canvas.
export function addElement(id, tag = 'div') {
  const el = document.createElement(tag);
  el.id = id;
  document.body.append(el);
  return el;
}

// chartStaleMark attaches the stale dot to the chart's controls.
export function chartControls() {
  const section = document.createElement('div');
  section.className = 'chart-section';
  const controls = document.createElement('div');
  controls.className = 'chart-controls';
  section.append(controls);
  document.body.append(section);
}

// existingChart is the chart already on screen, holding one drawn line. Tests
// install it as State.chart and read what a render wrote into it, and its destroy
// spy says whether the page replaced it.
export function existingChart({ label = 'Subscription', y = 12 } = {}) {
  return {
    data: { datasets: [{ label, data: [{ x: new Date(), y }] }] },
    options: { scales: { x: {}, y: {} } },
    getDatasetMeta: vi.fn(() => ({})),
    update: vi.fn(),
    destroy: vi.fn(),
  };
}

// stubChart stands in for Chart.js, which is not loaded here. Every instance
// records the config it was built from, so a test can see what was drawn.
export function stubChart() {
  const instances = [];
  class FakeChart {
    constructor(canvas, config) {
      this.canvas = canvas;
      this.data = config?.data || { datasets: [] };
      this.options = config?.options || { scales: { x: {}, y: {} } };
      this.getDatasetMeta = vi.fn(() => ({}));
      this.update = vi.fn();
      this.destroy = vi.fn();
      instances.push(this);
    }

    static register() {}
  }
  vi.stubGlobal('Chart', FakeChart);
  return instances;
}
