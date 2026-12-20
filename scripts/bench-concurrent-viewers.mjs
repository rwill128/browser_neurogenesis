// Run with Start Neurogenesis.command serving a local development build.
// Give each world a fresh context and separate recovery storage. Both pages
// stay visible under headless Chrome. The displayed counter is sampled at
// the same wall times in both copies, never by focusing a background tab.
import { createRequire } from "node:module";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const { chromium } = createRequire(
  new URL("../sim-server/package.json", import.meta.url),
)("playwright-core");
const [
  save,
  tick,
  port = "8000",
  duration = "6500",
  speed = "4",
  order = "2,1,1,2,2,1",
] = process.argv.slice(2);
if (
  !save ||
  !Number.isSafeInteger(+tick) ||
  +tick < 0 ||
  !Number.isSafeInteger(+duration) ||
  +duration < 1000 ||
  ![1, 2, 4].includes(+speed) ||
  !/^[12](,[12])*$/.test(order) ||
  !/^[0-9]+$/.test(port)
)
  throw Error("Use WORLD.ngz TICK [port [milliseconds [speed [order]]]]");
const browser = await chromium.launch({ channel: "chrome" });
const pages = [],
  errors = [];
try {
  for (let i = 0; i < 2; i++) {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    pages.push(p);
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(60000);
    await p.goto(
      "http://127.0.0.1:" +
        port +
        "/observatory/?habitat=archipelago&seed=8053&size=4",
    );
    await p.waitForFunction(
      () => document.querySelector("#engine").dataset.state === "running",
    );
    await p.locator("#play").click();
  }
  console.log(
    JSON.stringify({ version: browser.version(), save, tick, speed, order }),
  );
  let solo = 0;
  for (const [i, n] of ["2", ...order.split(",")].entries()) {
    const group = +n === 2 ? pages : [pages[solo++ % 2]];
    await Promise.all(
      group.map(async (p) => {
        await p.locator("#loadFile").setInputFiles(resolve(save));
        await p.waitForFunction(
          (t) =>
            +document.getElementById("clock").dataset.tick === t &&
            document.querySelector("#engine").dataset.state === "paused",
          +tick,
        );
        const b = p
          .locator("#speed")
          .getByRole("button", { name: speed + "×", exact: true });
        await b.click();
        assert.equal(await b.getAttribute("aria-pressed"), "true");
      }),
    );
    const start = Date.now() + 175;
    const run = async (p) =>
      p.evaluate(
        async ({ start, ms, initial }) => {
          const el = (id) => document.getElementById(id);
          const read = () => +el("clock").dataset.tick;
          const now = () => performance.timeOrigin + performance.now();
          const frame = () => new Promise(requestAnimationFrame);
          const wait = async (t) => {
            while (now() < t) await frame();
            if (document.hidden) throw Error("Viewer is hidden.");
            return { tick: read(), time: now() };
          };
          const opening = await wait(start);
          if (opening.tick !== initial) throw Error("Wrong starting tick");
          el("play").click();
          const a = await wait(start + 2000);
          const b = await wait(start + 2000 + ms);
          const backend = el("engine").textContent.split(" · ")[0];
          el("play").click();
          while (el("engine").dataset.state !== "paused") await frame();
          return {
            opening,
            a,
            b,
            rate: (1000 * (b.tick - a.tick)) / (b.time - a.time),
            backend,
          };
        },
        { start, ms: +duration, initial: +tick },
      );
    const samples = await Promise.all(group.map(run));
    assert(samples.every((x) => x.backend === "WebGPU" && x.rate > 0));
    console.log(JSON.stringify({ i, n: +n, warm: i === 0, samples }));
    assert.deepEqual(errors, []);
  }
} finally {
  await browser.close();
}
