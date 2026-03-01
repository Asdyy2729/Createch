import Plotly from 'plotly.js-dist-min';

// --- Core Math & Constants ---
const DATUM_TEMP = -10; // T0
const TARGET_STRENGTH = 15; // MPa for demolding
// Empirical formula constants for Strength = a + b * ln(Maturity)
// Adjust these so that typical maturity yields ~15 MPa around 12-14 hours 
const MATURITY_A = -25;
const MATURITY_B = 6.5; 

// Initial Mock Environment
let ambientTemp = 22; 
let ambientHumidity = 45;

// Optimization Toggles
let isSteamCuring = false;
let isAccelerators = false;

// 3 Molds setup
const molds = [
  { id: 'MOLD-A101', mixId: 'MIX-35M', strength: 0, maturity: 0, temp: 24, startTime: Date.now(), alertTriggered: false, history: { x: [], y: [] } },
  { id: 'MOLD-B202', mixId: 'MIX-35M', strength: 0, maturity: 0, temp: 22, startTime: Date.now() - 3600000 * 2, alertTriggered: false, history: { x: [], y: [] } }, // started 2 hrs ago
  { id: 'MOLD-C303', mixId: 'MIX-40M', strength: 0, maturity: 0, temp: 25, startTime: Date.now() - 3600000 * 5, alertTriggered: false, history: { x: [], y: [] } }  // started 5 hrs ago
];

// --- Utility Functions ---

// Nurse-Saul Maturity calculation for one time step (dt in hours)
function calculateMaturityDelta(avgTemp, dt) {
  return (avgTemp - DATUM_TEMP) * dt;
}

// Convert Maturity to Compressive Strength (MPa)
function maturityToStrength(maturity) {
  if (maturity <= 0) return 0;
  // Strength = A + B * ln(Maturity)
  const strength = MATURITY_A + MATURITY_B * Math.log(maturity);
  return Math.max(0, strength);
}

// Format time remaining
function formatTimeRemaining(hoursLeft) {
  if (hoursLeft <= 0) return 'Ready to Release';
  const h = Math.floor(hoursLeft);
  const m = Math.floor((hoursLeft - h) * 60);
  return `${h}h ${m}m`;
}

// Add system alert
function addAlert(message, type = 'success') {
  const alertList = document.getElementById('alertList');
  // Remove empty placeholder
  const empty = alertList.querySelector('.empty');
  if (empty) empty.remove();
  
  const li = document.createElement('li');
  li.className = `alert-item ${type}`;
  li.innerHTML = `<strong>${new Date().toLocaleTimeString()}</strong> - ${message}`;
  alertList.prepend(li);
}

// --- DOM Setup ---
const kpiGrid = document.getElementById('kpiGrid');
const ambientTempEl = document.getElementById('ambientTemp');
const steamToggle = document.getElementById('steamCuringToggle');
const accellToggle = document.getElementById('acceleratorsToggle');
const simCycleTimeEl = document.getElementById('simCycleTime');
const simCostEl = document.getElementById('simCost');

// Event Listeners for Toggles
steamToggle.addEventListener('change', (e) => {
  isSteamCuring = e.target.checked;
  updateImpacts();
  addAlert(`Steam curing ${isSteamCuring ? 'enabled' : 'disabled'}`, 'warning');
});

accellToggle.addEventListener('change', (e) => {
  isAccelerators = e.target.checked;
  updateImpacts();
  addAlert(`Chemical accelerators ${isAccelerators ? 'enabled' : 'disabled'}`, 'warning');
});

document.getElementById('btnRefresh').addEventListener('click', () => {
    // Reset the simulation
    molds.forEach(m => {
        m.maturity = 0;
        m.strength = 0;
        m.alertTriggered = false;
        m.history = { x: [], y: [] };
        m.startTime = Date.now();
    });
    simTimeHours = 0;
    addAlert('Simulation completely reset to T=0', 'warning');
    initChart();
    renderKPIs();
});

// Update impacts text based on toggles
function updateImpacts() {
  let baseCycle = 16.0;
  let cost = 0.00;
  
  if (isSteamCuring) {
    baseCycle *= 0.6; // 40% reduction
    cost += 45.00;
  }
  if (isAccelerators) {
    baseCycle *= 0.8; // 20% reduction
    cost += 15.00; // Say approx 100kg cement * 0.15
  }
  
  simCycleTimeEl.innerText = `${baseCycle.toFixed(1)}h`;
  simCostEl.innerText = `+$${cost.toFixed(2)}`;
}

// Render Initial KPI Cards
function renderKPIs() {
  kpiGrid.innerHTML = '';
  molds.forEach((mold, i) => {
    const card = document.createElement('div');
    card.className = 'kpi-card glass-panel';
    card.id = `kpi-${i}`;
    
    card.innerHTML = `
      <div class="kpi-header">
        <span class="mold-id">${mold.id}</span>
        <span class="status-badge curing" id="badge-${i}">Curing</span>
      </div>
      <div class="strength-value">
        <span id="strength-${i}">0.0</span><span>MPa</span>
      </div>
      <div class="time-remaining">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
        <span id="time-${i}">Calculating...</span>
      </div>
      <div class="progress-track">
        <div class="progress-fill" id="progress-${i}"></div>
      </div>
    `;
    kpiGrid.appendChild(card);
  });
}

// --- Simulation Engine ---

// We will simulate real time by advancing hours quickly. 
// 1 real second = 30 virtual minutes (0.5 hrs)
let simTimeHours = 0; 

function simulateStep() {
  const dt = 0.5; // step size in hours
  simTimeHours += dt;
  
  // Fluctuate weather
  ambientTemp = 20 + 5 * Math.sin(simTimeHours / 4); // Daily cycle
  ambientHumidity = 50 + 10 * Math.cos(simTimeHours / 4);
  ambientTempEl.innerText = `${ambientTemp.toFixed(1)}°C`;
  document.getElementById('ambientHumidity').innerText = `${ambientHumidity.toFixed(0)}%`;

  molds.forEach((mold, i) => {
    // Concrete temp tends towards ambient, but hydration is exothermic
    // Optimization engine tweaks
    let tempBoost = 0;
    let hydrationHeat = 0;
    
    if (mold.strength < TARGET_STRENGTH) {
      hydrationHeat = 3 * Math.exp(-Math.pow((simTimeHours - 8)/4, 2)); // Peak heat around 8 hrs
    }
    
    if (isSteamCuring) tempBoost += 20; // Steam adds 20C
    if (isAccelerators) tempBoost += 5; // Accel adds early heat
    
    // Smooth transition of concrete temp
    let targetTemp = ambientTemp + tempBoost + hydrationHeat;
    mold.temp += (targetTemp - mold.temp) * 0.2; // Thermal inertia

    // Calculate Maturity and Strength
    const dM = calculateMaturityDelta(mold.temp, dt);
    mold.maturity += Math.max(0, dM);
    mold.strength = maturityToStrength(mold.maturity);
    
    // Record history
    mold.history.x.push(simTimeHours);
    mold.history.y.push(mold.strength);

    // Update DOM
    const strengthEl = document.getElementById(`strength-${i}`);
    const timeEl = document.getElementById(`time-${i}`);
    const progressEl = document.getElementById(`progress-${i}`);
    const badgeEl = document.getElementById(`badge-${i}`);

    if (strengthEl) {
      strengthEl.innerText = mold.strength.toFixed(1);
      
      let pct = Math.min((mold.strength / TARGET_STRENGTH) * 100, 100);
      progressEl.style.width = `${pct}%`;
      
      if (mold.strength >= TARGET_STRENGTH) {
        progressEl.classList.add('done');
        badgeEl.className = 'status-badge ready';
        badgeEl.innerText = 'Ready';
        timeEl.innerText = 'Target reached. Ready to Demold.';
        
        if (!mold.alertTriggered) {
          mold.alertTriggered = true;
          addAlert(`MOLD ${mold.id} reached Target ${TARGET_STRENGTH} MPa. Ready to demold.`, 'success');
        }
      } else {
        progressEl.classList.remove('done');
        badgeEl.className = 'status-badge curing';
        badgeEl.innerText = 'Curing';
        
        // Predict Time to Release
        // A rough projection assuming current temp stays constant
        const projectionMaturityNeeded = Math.exp((TARGET_STRENGTH - MATURITY_A) / MATURITY_B);
        const maturityLeft = projectionMaturityNeeded - mold.maturity;
        const maturityRate = calculateMaturityDelta(mold.temp, 1); // rate per hour
        if (maturityRate > 0) {
            const hrsLeft = maturityLeft / maturityRate;
            timeEl.innerText = formatTimeRemaining(hrsLeft);
        } else {
            timeEl.innerText = 'Temp too low';
        }
      }
    }
  });

  updateChart();
}


// --- Plotly Charting ---

const chartLayout = {
  paper_bgcolor: 'rgba(0,0,0,0)',
  plot_bgcolor: 'rgba(0,0,0,0)',
  font: { family: 'Inter', color: '#94a3b8' },
  margin: { t: 20, r: 20, b: 40, l: 40 },
  xaxis: { 
    title: 'Time (Hours)', 
    gridcolor: 'rgba(255,255,255,0.05)',
    zerolinecolor: 'rgba(255,255,255,0.1)'
  },
  yaxis: { 
    title: 'Strength (MPa)', 
    gridcolor: 'rgba(255,255,255,0.05)',
    zerolinecolor: 'rgba(255,255,255,0.1)',
    range: [0, 25]
  },
  shapes: [
    {
      type: 'line',
      x0: 0,
      y0: TARGET_STRENGTH,
      x1: 24, // Assuming 24hr max window shown initially
      y1: TARGET_STRENGTH,
      line: {
        color: '#10b981',
        width: 2,
        dash: 'dashdot'
      }
    }
  ],
  showlegend: true,
  legend: { orientation: "h", y: 1.1 }
};

const config = { responsive: true, displayModeBar: false };

function initChart() {
  const traces = molds.map((m, i) => {
    const colors = ['#38bdf8', '#a855f7', '#f43f5e'];
    return {
      x: m.history.x,
      y: m.history.y,
      mode: 'lines',
      name: m.id,
      line: { color: colors[i], width: 3, shape: 'spline' }
    };
  });
  
  Plotly.newPlot('chartCanvas', traces, chartLayout, config);
}

function updateChart() {
  // Update line length for target strength dynamically
  const maxTime = Math.max(12, simTimeHours + 2);
  const layoutUpdate = {
    'shapes[0].x1': maxTime,
    'xaxis.range': [0, maxTime]
  };
  
  const update = {
    x: molds.map(m => m.history.x),
    y: molds.map(m => m.history.y)
  };
  
  Plotly.update('chartCanvas', update, layoutUpdate);
}

// --- Initialization ---

renderKPIs();
initChart();
updateImpacts();
addAlert('System Initialized. Monitoring active.', 'success');

// Run Simulation Engine Loop
setInterval(() => {
    // Only run if not all are ready
    if(molds.some(m => !m.alertTriggered)) {
        simulateStep();
    }
}, 1000); // 1 real sec = 30 vir mins
