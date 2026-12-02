const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require(process.env.GV_PLAYWRIGHT_MODULE || 'playwright-core');

const viewport = { width: 1920, height: 1080 };
const base = `https://127.0.0.1:${process.env.GAUGEVISION_DEMO_CAPTURE_PORT || 18443}`;
const camera = 'demo-mtp160-steam';

async function post(context, route, data) {
  const response = await context.request.post(base + route, {
    data,
    headers: { Origin: base },
  });
  if (!response.ok()) throw new Error(`${route}: HTTP ${response.status()} ${await response.text()}`);
  return response.json();
}

async function startInput(page, frameDir, token) {
  const files = (await fs.readdir(frameDir)).filter((file) => file.endsWith('.jpg')).sort();
  const frames = await Promise.all(files.map(async (file) =>
    (await fs.readFile(path.join(frameDir, file))).toString('base64')));
  await page.evaluate(({ frames, camera, token }) => {
    const bytes = frames.map((text) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0)));
    const input = {
      ws: new WebSocket(`wss://${location.host}/ws/phone/${camera}?token=${encodeURIComponent(token)}`),
      frames: 0,
      accepted: 0,
      valid: 0,
      latest: null,
    };
    globalThis.demoInput = input;
    input.ws.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data);
      if (message.type === 'hello') {
        input.ws.send(JSON.stringify({ type: 'client_state', state: 'camera_active' }));
        input.interval = setInterval(() => {
          if (input.ws.readyState !== WebSocket.OPEN) return;
          const index = Math.min(input.frames, bytes.length - 1);
          input.ws.send(bytes[index]);
          input.frames++;
        }, 330);
      }
      if (message.type === 'ack') {
        if (message.ok) input.accepted++;
        if (message.reading?.valid) {
          input.valid++;
          input.latest = message.reading.value;
        }
      }
    });
    input.ws.addEventListener('close', () => clearInterval(input.interval));
  }, { frames, camera, token });
}

async function activate(page, name) {
  await page.locator(`[data-view="${name}"]`).click();
  await page.locator(`#view-${name}`).waitFor({ state: 'visible' });
}

async function capture(page, output, file, target) {
  const where = path.join(output, file);
  const options = { path: where, animations: 'disabled', caret: 'hide' };
  await page.mouse.move(2, 2);
  if (target) {
    await page.locator(target).screenshot(options);
  } else {
    await page.screenshot(options);
  }
  console.log(file);
}

async function main() {
  const [frameDir, output] = process.argv.slice(2);
  if (!frameDir || !output || !process.env.GAUGEVISION_ADMIN_PASS) {
    throw new Error('Usage: node capture.cjs FRAME_DIRECTORY OUTPUT_DIRECTORY; set GAUGEVISION_ADMIN_PASS');
  }
  await fs.mkdir(output, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({
      viewport,
      colorScheme: 'dark',
      ignoreHTTPSErrors: true,
      locale: 'ru-RU',
      timezoneId: 'Europe/Moscow',
    });
    const username = process.env.GAUGEVISION_ADMIN_USER || 'demo-capture';
    await post(context, '/api/auth/login', { username, password: process.env.GAUGEVISION_ADMIN_PASS });
    const page = await context.newPage();
    page.on('pageerror', (error) => console.error(`UI: ${error.message}`));
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => document.querySelectorAll('#view-monitor .tile').length === 36);
    const pairing = await post(context, '/api/phone/session', { cam_id: camera, regenerate: true });
    await post(context, '/api/demo/runs/start', { label: 'Стенд 4.0 — синтетический МТП-160' });
    await startInput(page, frameDir, pairing.token);
    await page.waitForFunction(() => globalThis.demoInput?.valid >= 2, null, { timeout: 25000 });
    await page.locator('#btnJumpLive').click();
    await page.locator('#frame[data-empty="false"]').waitFor({ state: 'visible' });
    await page.locator('[data-imode="fullscreen"]').click();
    await page.waitForFunction(() => {
      const frame = document.querySelector('#frame');
      const overlay = document.querySelector('#overlay');
      return frame.naturalWidth > 100 && overlay.childElementCount > 0;
    });
    await capture(page, output, '02-recognition.png');

    await page.locator('#btnDetailBack').click();
    await page.waitForFunction(() => document.querySelector('#detailPane').hidden);
    await capture(page, output, '01-monitoring.png');

    await activate(page, 'architecture');
    await page.waitForFunction(() => document.querySelector('#topoEdge .topo-state').textContent.includes('CPU'));
    await capture(page, output, '05-architecture.png');

    await activate(page, 'dispatch');
    await page.waitForFunction(() => document.querySelectorAll('#dispMatrixBody tr').length > 20);
    await capture(page, output, '06-dispatch.png');

    await page.locator('#optSolverBadge .tag').waitFor({ state: 'attached' });
    // The dispatch tab can launch concurrent initial solves on event refresh.
    // Wait for those initial requests to settle before selecting a budget.
    await page.waitForTimeout(1000);
    const decision = page.waitForResponse((response) =>
      response.url().endsWith('/api/optimizer/solve') &&
      response.request().method() === 'POST' &&
      response.request().postDataJSON().budget_rub === 800000);
    await page.locator('[data-opt-budget="800000"]').click();
    const solutionResponse = await decision;
    if (!solutionResponse.ok()) throw new Error(`Optimizer HTTP ${solutionResponse.status()}`);
    const solution = await solutionResponse.json();
    if (solution.status !== 'optimal' || !solution.selected?.length) {
      throw new Error(`Demo optimizer did not find a populated optimal solution: ${solution.status}`);
    }
    const expectedCount = `${solution.summary.selected_count} из ${solution.summary.candidates_total}`;
    await page.waitForFunction((count) =>
      document.querySelector('#optSolverBadge').textContent.includes('OPTIMAL') &&
      document.querySelector('#optKpiCount').textContent === count, expectedCount);
    await capture(page, output, '04-optimization.png', '#optimizerSection');
    if ((await page.locator('#optKpiCount').textContent()) !== expectedCount) {
      throw new Error('Optimizer UI changed while capturing the selected budget');
    }

    await page.waitForFunction(() => globalThis.demoInput?.frames >= 52, null, { timeout: 45000 });
    await activate(page, 'history');
    await page.locator('#histCamSelect').selectOption(camera);
    await page.waitForFunction(() => document.querySelector('#histRowsCount').textContent.match(/[1-9]\d*/));
    await capture(page, output, '03-history.png');
    await activate(page, 'events');
    await page.waitForFunction(() => Number(document.querySelector('#tabCntEvents').textContent) > 0);
    await capture(page, output, '07-events.png');

    const verification = await page.evaluate(() => {
      const { accepted, valid, latest } = globalThis.demoInput;
      return { accepted_frames: accepted, valid_acks: valid, last_cv_reading_mpa: latest };
    });
    const evidence = {
      candidate: '63063dee739aff880374ff384a55d7cb4c99080c',
      profile: 'demo / CPU / Legacy CV',
      ...verification,
      optimizer_status: solution.status,
      optimizer_budget_rub: solution.budget_rub,
      optimizer_positions: solution.selected.length,
      optimizer_capex_rub: solution.summary.total_capex_rub,
      screenshot_viewport: viewport,
    };
    await fs.writeFile(path.join(output, 'capture-evidence.json'), JSON.stringify(evidence, null, 2) + '\n');
    console.log(JSON.stringify(evidence));
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});