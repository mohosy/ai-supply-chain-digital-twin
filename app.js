const warehousesInput = document.getElementById("warehouses");
const demandInput = document.getElementById("demand");
const noiseInput = document.getElementById("noise");
const disruptionInput = document.getElementById("disruption");
const aggressionInput = document.getElementById("aggression");
const pauseBtn = document.getElementById("pause");
const shockBtn = document.getElementById("shock");
const resetBtn = document.getElementById("reset");
const metricsEl = document.getElementById("metrics");
const warehouseTable = document.getElementById("warehouseTable");

const networkCanvas = document.getElementById("network");
const networkCtx = networkCanvas.getContext("2d");
const kpiCanvas = document.getElementById("kpi");
const kpiCtx = kpiCanvas.getContext("2d");

let running = true;
let day = 0;
let shock = 0;
let warehouses = [];

let serviceHistory = [];
let costHistory = [];

let totalDemand = 0;
let fulfilled = 0;
let stockouts = 0;
let totalCost = 0;

function updateLabels() {
  document.getElementById("warehousesValue").textContent = warehousesInput.value;
  document.getElementById("demandValue").textContent = demandInput.value;
  document.getElementById("noiseValue").textContent = Number(noiseInput.value).toFixed(2);
  document.getElementById("disruptionValue").textContent = Number(disruptionInput.value).toFixed(2);
  document.getElementById("aggressionValue").textContent = Number(aggressionInput.value).toFixed(2);
}

function resize(canvas, ctx) {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.floor(rect.width * dpr);
  canvas.height = Math.floor(rect.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function rand(min, max) {
  return Math.random() * (max - min) + min;
}

function resetState() {
  const n = Number(warehousesInput.value);
  warehouses = Array.from({ length: n }, (_, i) => ({
    id: i,
    x: 0,
    y: 0,
    inventory: rand(600, 1400),
    pipeline: [],
    lead: rand(2, 8),
    forecast: 0,
    demandToday: 0,
    fulfilledToday: 0,
    stockoutToday: 0,
    disruption: 0,
    reorderPoint: rand(500, 900)
  }));

  day = 0;
  shock = 0;
  serviceHistory = [];
  costHistory = [];
  totalDemand = 0;
  fulfilled = 0;
  stockouts = 0;
  totalCost = 0;

  layoutNetwork();
}

function layoutNetwork() {
  const w = networkCanvas.clientWidth || 1000;
  const h = networkCanvas.clientHeight || 400;
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) * 0.34;

  warehouses.forEach((wh, i) => {
    const angle = (i / warehouses.length) * Math.PI * 2 - Math.PI / 2;
    wh.x = cx + Math.cos(angle) * r;
    wh.y = cy + Math.sin(angle) * r;
  });
}

function demandForWarehouse(wh) {
  const base = Number(demandInput.value) / warehouses.length;
  const seasonal = 0.7 + 0.3 * Math.sin(day * 0.15 + wh.id * 0.8);
  const trend = 1 + day * 0.001;
  const noise = (Math.random() * 2 - 1) * Number(noiseInput.value);
  const disruptionLift = wh.disruption > 0 ? 1.5 : 1;
  const shockLift = 1 + shock * 0.25;

  return Math.max(8, base * seasonal * trend * (1 + noise) * disruptionLift * shockLift);
}

function stepDay() {
  day += 1;
  shock *= 0.92;

  let dayDemand = 0;
  let dayFulfilled = 0;
  let dayStockout = 0;
  let dayCost = 0;

  warehouses.forEach((wh) => {
    wh.pipeline = wh.pipeline.filter((shipment) => {
      shipment.days -= 1;
      if (shipment.days <= 0) {
        wh.inventory += shipment.qty;
        return false;
      }
      return true;
    });

    if (Math.random() < Number(disruptionInput.value)) {
      wh.disruption = rand(0.3, 1.2);
      wh.lead = Math.min(15, wh.lead + rand(1, 4));
    } else {
      wh.disruption = Math.max(0, wh.disruption - 0.12);
      wh.lead = Math.max(2, wh.lead - 0.2);
    }

    const d = demandForWarehouse(wh);
    wh.demandToday = d;
    dayDemand += d;

    const served = Math.min(wh.inventory, d);
    const lost = d - served;

    wh.inventory -= served;
    wh.fulfilledToday = served;
    wh.stockoutToday = lost;

    dayFulfilled += served;
    dayStockout += lost;

    wh.forecast = wh.forecast * 0.62 + d * 0.38;
    const aggression = Number(aggressionInput.value);
    const target = wh.forecast * (4 + aggression * 6) + wh.disruption * 220;

    if (wh.inventory < wh.reorderPoint) {
      const qty = Math.max(0, target - wh.inventory);
      if (qty > 0) {
        wh.pipeline.push({ qty, days: Math.round(wh.lead + rand(0, 2)) });
        dayCost += qty * (2.1 + wh.disruption * 0.9);
      }
    }

    dayCost += wh.inventory * 0.05;
    dayCost += lost * 7.2;
  });

  totalDemand += dayDemand;
  fulfilled += dayFulfilled;
  stockouts += dayStockout;
  totalCost += dayCost;

  const service = dayDemand ? (dayFulfilled / dayDemand) * 100 : 100;
  serviceHistory.push(service);
  costHistory.push(dayCost);
  if (serviceHistory.length > 260) serviceHistory.shift();
  if (costHistory.length > 260) costHistory.shift();
}

function drawNetwork() {
  resize(networkCanvas, networkCtx);
  const w = networkCanvas.clientWidth;
  const h = networkCanvas.clientHeight;

  networkCtx.fillStyle = "#09121b";
  networkCtx.fillRect(0, 0, w, h);

  networkCtx.strokeStyle = "#203752";
  networkCtx.lineWidth = 1;
  for (let i = 0; i < warehouses.length; i += 1) {
    for (let j = i + 1; j < warehouses.length; j += 1) {
      networkCtx.beginPath();
      networkCtx.moveTo(warehouses[i].x, warehouses[i].y);
      networkCtx.lineTo(warehouses[j].x, warehouses[j].y);
      networkCtx.stroke();
    }
  }

  warehouses.forEach((wh) => {
    const invRatio = Math.min(1, wh.inventory / 1500);
    const red = Math.floor(255 * (1 - invRatio));
    const green = Math.floor(220 * invRatio);

    networkCtx.fillStyle = `rgb(${red},${green},170)`;
    networkCtx.beginPath();
    networkCtx.arc(wh.x, wh.y, 18 + wh.pipeline.length * 2, 0, Math.PI * 2);
    networkCtx.fill();

    networkCtx.fillStyle = "#0f1724";
    networkCtx.font = "12px Manrope, sans-serif";
    networkCtx.textAlign = "center";
    networkCtx.fillText(`W${wh.id + 1}`, wh.x, wh.y + 4);

    networkCtx.fillStyle = "#d7e6f8";
    networkCtx.font = "11px Manrope, sans-serif";
    networkCtx.fillText(`inv:${wh.inventory.toFixed(0)}`, wh.x, wh.y + 32);
    networkCtx.fillText(`pipe:${wh.pipeline.length}`, wh.x, wh.y + 45);
  });

  networkCtx.textAlign = "left";
}

function drawKpi() {
  resize(kpiCanvas, kpiCtx);
  const w = kpiCanvas.clientWidth;
  const h = kpiCanvas.clientHeight;
  const pad = { t: 18, r: 16, b: 24, l: 44 };

  kpiCtx.fillStyle = "#09121b";
  kpiCtx.fillRect(0, 0, w, h);

  if (!serviceHistory.length) return;

  function x(i) {
    return pad.l + (i / Math.max(1, serviceHistory.length - 1)) * (w - pad.l - pad.r);
  }

  function yService(v) {
    return h - pad.b - (v / 100) * (h - pad.t - pad.b);
  }

  function yCost(v) {
    return h - pad.b - (v / 7000) * (h - pad.t - pad.b);
  }

  kpiCtx.strokeStyle = "#1f3751";
  for (let i = 0; i <= 4; i += 1) {
    const yy = pad.t + (i / 4) * (h - pad.t - pad.b);
    kpiCtx.beginPath();
    kpiCtx.moveTo(pad.l, yy);
    kpiCtx.lineTo(w - pad.r, yy);
    kpiCtx.stroke();
  }

  kpiCtx.beginPath();
  serviceHistory.forEach((v, i) => {
    const xx = x(i);
    const yy = yService(v);
    if (i === 0) kpiCtx.moveTo(xx, yy);
    else kpiCtx.lineTo(xx, yy);
  });
  kpiCtx.strokeStyle = "#84f0c6";
  kpiCtx.lineWidth = 2;
  kpiCtx.stroke();

  kpiCtx.beginPath();
  costHistory.forEach((v, i) => {
    const xx = x(i);
    const yy = yCost(v);
    if (i === 0) kpiCtx.moveTo(xx, yy);
    else kpiCtx.lineTo(xx, yy);
  });
  kpiCtx.strokeStyle = "#ffb17a";
  kpiCtx.lineWidth = 1.7;
  kpiCtx.stroke();

  kpiCtx.fillStyle = "#d7e6f8";
  kpiCtx.font = "11px Manrope, sans-serif";
  kpiCtx.fillText("Service % (green) / Daily cost (orange)", 8, 14);
}

function renderTable() {
  let html = "<thead><tr><th>Warehouse</th><th>Inventory</th><th>Demand</th><th>Fulfilled</th><th>Stockout</th><th>Lead (days)</th><th>Pipeline</th></tr></thead><tbody>";
  warehouses.forEach((wh) => {
    html += `<tr><td>W${wh.id + 1}</td><td>${wh.inventory.toFixed(0)}</td><td>${wh.demandToday.toFixed(1)}</td><td>${wh.fulfilledToday.toFixed(1)}</td><td>${wh.stockoutToday.toFixed(1)}</td><td>${wh.lead.toFixed(1)}</td><td>${wh.pipeline.length}</td></tr>`;
  });
  html += "</tbody>";
  warehouseTable.innerHTML = html;
}

function updateMetrics() {
  const service = totalDemand ? (fulfilled / totalDemand) * 100 : 100;
  const stockoutRate = totalDemand ? (stockouts / totalDemand) * 100 : 0;

  metricsEl.innerHTML = [
    `<strong>Day:</strong> ${day}`,
    `<strong>Total Demand:</strong> ${totalDemand.toFixed(0)}`,
    `<strong>Service Level:</strong> ${service.toFixed(2)}%`,
    `<strong>Stockout Rate:</strong> ${stockoutRate.toFixed(2)}%`,
    `<strong>Accumulated Cost:</strong> $${totalCost.toFixed(0)}`,
    `<strong>Shock Intensity:</strong> ${shock.toFixed(2)}`
  ].join("<br>");
}

let acc = 0;
let last = performance.now();
function frame(ts) {
  const dt = Math.min(0.05, (ts - last) / 1000);
  last = ts;

  if (running) {
    acc += dt * 7;
    while (acc >= 1) {
      stepDay();
      acc -= 1;
    }
    shock *= 0.9;
  }

  drawNetwork();
  drawKpi();
  renderTable();
  updateMetrics();

  requestAnimationFrame(frame);
}

[warehousesInput, demandInput, noiseInput, disruptionInput, aggressionInput].forEach((el) => {
  el.addEventListener("input", updateLabels);
});

warehousesInput.addEventListener("change", resetState);

pauseBtn.addEventListener("click", () => {
  running = !running;
  pauseBtn.textContent = running ? "Pause" : "Resume";
});

shockBtn.addEventListener("click", () => {
  shock += 2;
  warehouses.forEach((wh) => {
    wh.disruption = Math.max(wh.disruption, 0.8);
    wh.lead += 2;
  });
});

resetBtn.addEventListener("click", resetState);
window.addEventListener("resize", () => {
  layoutNetwork();
  drawNetwork();
  drawKpi();
});

updateLabels();
resetState();
requestAnimationFrame((ts) => {
  last = ts;
  requestAnimationFrame(frame);
});
